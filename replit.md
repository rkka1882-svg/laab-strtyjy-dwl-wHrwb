# حرب الدول

لعبة استراتيجية عربية للجوال تتيح قيادة دولة على خريطة العالم، وإدارة الاقتصاد والجيش، وخوض حروب تتأثر بالتضاريس.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/war-game-mobile run dev` — run the Expo mobile app
- `pnpm --filter @workspace/war-game-mobile run typecheck` — verify the mobile app
- `pnpm --filter @workspace/war-game-mobile run test` — run the simulation engine tests (node:test + tsx)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/war-game-mobile/app/` — Expo Router screens and app shell
- `artifacts/war-game-mobile/components/WorldMap.tsx` — interactive world map
- `artifacts/war-game-mobile/constants/game.ts` — country list and map colour helpers (terrain comes from the engine)
- `artifacts/war-game-mobile/engine/` — pure TypeScript world simulation (no React): economy, combat, arms market, diplomacy, research, AI, clock
- `artifacts/war-game-mobile/engine/data/` — 2020 baseline data: GDP/population/defence budgets, arsenals, unit roster, alliances, relations, research programmes
- `artifacts/war-game-mobile/components/campaign/` — single-player campaign UI (map, forces, market, world, chronicle tabs)
- `artifacts/war-game-mobile/hooks/useCampaign.ts` — campaign state, AsyncStorage save, real-time clock and chunked catch-up
- `artifacts/war-game-mobile/components/StartExperience.tsx` — entry screen and online match modes
- `artifacts/war-game-mobile/data/world-map.json` — Natural Earth country geometry
- `artifacts/war-game-mobile/constants/colors.ts` — mobile visual tokens

## Architecture decisions

- The first mobile build is offline-first and saves the campaign with AsyncStorage.
- Country boundaries come from Natural Earth 1:50m data and are pre-projected into SVG paths.
- Terrain contributes a defense modifier to battle resolution.
- The single-player world is a serialisable `World` object advanced by pure engine functions; every player action clones it and returns `{ world, ok, message }`. A seeded RNG lives in the world, so a save replays deterministically.
- One tick is one in-game week starting 1 Jan 2020; in real-time mode a tick passes every 15 real minutes, and on reopening the app up to 96 missed ticks (one real day) are simulated.
- Money is stored in millions of USD. GDP sits on territories; a nation's GDP is the sum of what it owns (occupied land yields 60%).
- Victory: a nation reaches 60% of world power, where power share = ½ GDP share + ½ military-power share.
- Battles: air-superiority phase (fighters vs fighters + SAMs, stealth evades air defence), then land/air ground power with per-category terrain and river modifiers; allies of the defender send air (and border land) support. Winning wears down a territory's `control` (0–100); it changes hands only at 0.
- Country prices (points): US 150, China 100, great powers 50, then 25/10 tiers, rest free — `engine/data/prices.ts`. Random entry assigns the strongest unreserved nation the offered points cover, else a random free one. The server copy `artifacts/api-server/src/data/country-prices.json` is generated from the engine and a test checks they match.
- Points wallet is local to the device for now (`hooks/useWallet.ts`, starts at 100, +50 per victory, rewarded once per campaign/match id). Buying points and server-side balances wait for accounts and payments.
- General mobilization (forced conscription) is available once a year in wartime: ~0.8% of the population joins the infantry, growth −5% for 26 weeks; losing AI nations use it too.
- Battles are logged in `world.battles`; the map overlay draws advance arrows, blasts, pulsing contested territories with control %, and dashed front lines, with a front zoom.
- Arms deals escrow the buyer's money; the seller answers on the next tick (AI) or within 4 weeks (player), and a refusal refunds in full.

## Product

- Choose a state from the world map and begin a campaign.
- Switch between political and terrain map layers.
- Attack with a hand-picked force (any mix of commandos, infantry, mortars, tanks, drones, fighters, bombers); borders, allied basing rights or air/commando-only overseas operations decide what can reach.
- Manage the defence budget, domestic production lines, research (incl. joint programmes such as KAAN with Turkey), licences and the arms market.
- Alliances, intelligence-sharing pacts, diplomatic missions, peace offers; AI nations trade, research, ally and go to war on their own.
- Campaign progress and event history persist on the device.

## User preferences

- The primary product is a mobile app.
- Borders should be accurate, and terrain should affect warfare.

## Gotchas

- `registerCountries(COUNTRIES)` must run before engine calls that need names/neighbours; `hooks/useCampaign.ts` does it at import time and tests call `createWorld`, which registers too.
- Engine code must not import `@/` aliases or React so it stays runnable under Node for tests.
- `nationGdp`/`nationPopulation` are cached per world object; call `invalidateAggregates(world)` after mutating territory GDP, population or ownership.
- The campaign save key is `war-game-world-v2`; bump `World.version` and the key if the shape changes incompatibly.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
