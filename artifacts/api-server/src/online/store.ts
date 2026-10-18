import { logger } from "../lib/logger";

/**
 * Key → JSON document storage for online play. Postgres when DATABASE_URL is set, so every
 * server instance (the deployment autoscales) and every restart sees the same lobbies and
 * matches; an in-process map otherwise, for local runs without a database.
 *
 * `update` runs its callback while holding the key: return a new value to write it, `null` to
 * delete the key, or `undefined` to leave it untouched.
 */
export type Stored<T> = { value: T; version: number };
type Updater<T, R> = (current: Stored<T> | null) => Promise<{ next?: T | null; result: R }> | { next?: T | null; result: R };

export interface Store {
  read<T>(key: string): Promise<Stored<T> | null>;
  update<T, R>(key: string, fn: Updater<T, R>): Promise<R>;
}

/** Parsed documents by key, so a poll that finds the same version skips the JSON parse. */
const parsed = new Map<string, { version: number; value: unknown }>();

function decode<T>(key: string, version: number, text: string | null): Stored<T> {
  const cached = parsed.get(key);
  if (cached && cached.version === version) return { value: cached.value as T, version };
  const value = JSON.parse(text!) as T;
  parsed.set(key, { version, value });
  return { value, version };
}

function memoryStore(): Store {
  const rows = new Map<string, { text: string; version: number }>();
  const locks = new Map<string, Promise<unknown>>();
  return {
    async read<T>(key: string) {
      const row = rows.get(key);
      return row ? decode<T>(key, row.version, row.text) : null;
    },
    async update<T, R>(key: string, fn: Updater<T, R>) {
      const previous = locks.get(key) ?? Promise.resolve();
      const run = previous.catch(() => undefined).then(async () => {
        const row = rows.get(key);
        // Hand the callback its own copy: it may mutate it and still decide not to write.
        const current = row ? { value: JSON.parse(row.text) as T, version: row.version } : null;
        const { next, result } = await fn(current);
        if (next === null) {
          rows.delete(key);
          parsed.delete(key);
        } else if (next !== undefined) {
          const version = (row?.version ?? 0) + 1;
          rows.set(key, { text: JSON.stringify(next), version });
          parsed.set(key, { version, value: JSON.parse(JSON.stringify(next)) });
        }
        return result;
      });
      locks.set(key, run);
      try {
        return await run;
      } finally {
        if (locks.get(key) === run) locks.delete(key);
      }
    },
  };
}

async function postgresStore(): Promise<Store> {
  const { pool } = await import("@workspace/db");
  // The table is also in the Drizzle schema; creating it here keeps a fresh database working.
  await pool.query(`CREATE TABLE IF NOT EXISTS online_state (
    key text PRIMARY KEY,
    value text NOT NULL,
    version integer NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  setInterval(() => {
    // Finished or abandoned documents older than two days.
    pool.query(`DELETE FROM online_state WHERE updated_at < now() - interval '2 days'`).catch((error: unknown) => {
      logger.warn({ error }, "Could not prune old online state");
    });
  }, 60 * 60 * 1000).unref();

  async function fetchRow<T>(
    query: (text: string, values: unknown[]) => Promise<{ rows: { version: number; value?: string }[] }>,
    key: string,
    lock: boolean,
  ): Promise<Stored<T> | null> {
    const head = await query(`SELECT version FROM online_state WHERE key = $1${lock ? " FOR UPDATE" : ""}`, [key]);
    if (!head.rows.length) return null;
    const version = head.rows[0].version;
    if (parsed.get(key)?.version === version) return decode<T>(key, version, null);
    const body = await query(`SELECT version, value FROM online_state WHERE key = $1`, [key]);
    if (!body.rows.length) return null;
    return decode<T>(key, body.rows[0].version, body.rows[0].value ?? null);
  }

  return {
    async read<T>(key: string) {
      return fetchRow<T>((text, values) => pool.query(text, values), key, false);
    },
    async update<T, R>(key: string, fn: Updater<T, R>) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Make sure a row exists to lock, so two instances creating the same key take turns.
        await client.query(
          `INSERT INTO online_state (key, value, version) VALUES ($1, 'null', 0) ON CONFLICT (key) DO NOTHING`,
          [key],
        );
        const row = await fetchRow<T | null>((text, values) => client.query(text, values), key, true);
        const current = row && row.value !== null ? { value: structuredClone(row.value) as T, version: row.version } : null;
        const { next, result } = await fn(current);
        if (next === null || (next === undefined && !current)) {
          await client.query(`DELETE FROM online_state WHERE key = $1`, [key]);
          parsed.delete(key);
        } else if (next !== undefined) {
          const text = JSON.stringify(next);
          const saved = await client.query<{ version: number }>(
            `UPDATE online_state SET value = $2, version = version + 1, updated_at = now() WHERE key = $1 RETURNING version`,
            [key, text],
          );
          parsed.set(key, { version: saved.rows[0].version, value: JSON.parse(text) });
        }
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
  };
}

let storePromise: Promise<Store> | null = null;

export function getStore(): Promise<Store> {
  storePromise ??= process.env.DATABASE_URL
    ? postgresStore().catch((error: unknown) => {
        logger.error({ error }, "Online state database unavailable; falling back to memory");
        return memoryStore();
      })
    : Promise.resolve().then(() => {
        logger.warn("DATABASE_URL is not set; online matches live in memory on this instance only");
        return memoryStore();
      });
  return storePromise;
}
