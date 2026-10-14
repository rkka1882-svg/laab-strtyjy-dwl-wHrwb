# حرب الدول

لعبة استراتيجية عربية للجوال تتيح قيادة دولة على خريطة العالم، وإدارة الاقتصاد والجيش، وخوض حروب تتأثر بالتضاريس.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/war-game-mobile run dev` — run the Expo mobile app
- `pnpm --filter @workspace/war-game-mobile run typecheck` — verify the mobile app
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
- `artifacts/war-game-mobile/constants/game.ts` — terrain and battle rules
- `artifacts/war-game-mobile/data/world-map.json` — Natural Earth country geometry
- `artifacts/war-game-mobile/constants/colors.ts` — mobile visual tokens

## Architecture decisions

- The first mobile build is offline-first and saves the campaign with AsyncStorage.
- Country boundaries come from Natural Earth 1:50m data and are pre-projected into SVG paths.
- Terrain contributes a defense modifier to battle resolution.

## Product

- Choose a state from the world map and begin a campaign.
- Switch between political and terrain map layers.
- Attack adjacent states, recruit armies, research technology, sign treaties, and advance turns.
- Campaign progress and event history persist on the device.

## User preferences

- The primary product is a mobile app.
- Borders should be accurate, and terrain should affect warfare.

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
