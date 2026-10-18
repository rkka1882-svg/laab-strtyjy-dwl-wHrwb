import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Online play state (match worlds, the countdown lobby, the 1 v 1 queue, private rooms),
 * one JSON document per key. Kept in the database so every server instance, and a restarted
 * one, sees the same matches. `version` bumps on every write.
 */
export const onlineStateTable = pgTable("online_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type OnlineState = typeof onlineStateTable.$inferSelect;
