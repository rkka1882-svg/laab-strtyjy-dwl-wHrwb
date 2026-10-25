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
- `artifacts/war-game-mobile/components/game/` — landscape game screen: full-screen pan/zoom map (`GameMap`, tap hit-testing in `geometry.ts`), HUD, country panel, economy panel
- `artifacts/war-game-mobile/components/campaign/` — panels reused inside the game (forces, market, diplomacy, log, deploy/battle sheets, battle overlay)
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
- Country prices (points): US 150, China 100, great powers 50, then 25/10 tiers, rest free — `engine/data/prices.ts`. Random entry assigns the strongest unreserved nation the offered points cover, else a random free one. The API server imports the engine directly, so there is no copy to keep in sync.
- Points wallet is local to the device for now (`hooks/useWallet.ts`, starts at 100, +50 per victory, rewarded once per campaign/match id). Buying points and server-side balances wait for accounts and payments.
- General mobilization (forced conscription) is available once a year in wartime: ~0.8% of the population joins the infantry, growth −5% for 26 weeks; losing AI nations use it too.
- Battles are logged in `world.battles`; the map overlay draws advance arrows, blasts, pulsing contested territories with control %, and dashed front lines, with a front zoom.
- The app runs in landscape. The map pans/pinches with a transform during the gesture and commits to the SVG viewBox on release so borders stay crisp; taps are hit-tested against country polygons.
- In-app speed: paused / normal (3 s per week) / fast (1.2 s) / very fast (0.45 s) / real time (15 min); each week is scheduled after the previous one is simulated, so a slow phone stretches weeks instead of freezing. Offline catch-up still runs at 15 min per week unless paused.
- Two-front pressure: an attacker whose own land is under assault (by a third party fully, by its victim at half weight, homeland ×1.5) loses attack and advance speed (`homePressure`, condition `pressure`). Counteroffensive: gains from a launch territory first push back the enemy hold that came from the targeted land (`clearLaunchBase`), so opposing fronts never pass each other.
- Economy assets live on territories (airport, port/waterway, oil extraction, finite reserves) so conquest transfers them; oil price moves weekly. Any weapon can be built after paying a one-off production-line fee.
- Map coordinates use Natural Earth 1 (scale 185.037, translate [500, 293.118]); `engine/projection.ts` projects lon/lat so oil fields, gas, gold and mineral sites (`engine/data/resources.ts`) sit exactly inside their countries (a test checks every site).
- Attacks take a plan: a launch territory (own or allied border, else air/sea landing) and a strategy (balanced, blitz, siege, air-first, flank) that changes firepower, losses, advance speed and terrain exposure. Territories record `contestedBy`/`frontFrom`; the map shades the occupied part in the attacker's colour from that side, with a front line, unit markers and plane/blast animations for fresh battles.
- A nation may run up to 3 operations at once (`MAX_CONCURRENT_OPERATIONS` in engine/operations.ts). Units committed to an active front are reserved: `validateForce` checks a new force against inventory minus other fronts' commitments, the weekly battle of an ongoing operation validates against the other fronts only, and the AI's `strikeForce` builds from the free remainder.
- Treasury never goes below zero (clamped in `economyTick`, battle costs, refunds, end of `weekSteps` and `migrateWorld`). Each war (up to 3) takes 15% off weekly defence income (`weeklyWarCost`, shown as تكاليف الحرب in the economy panel); a week that cannot cover upkeep pays what it can and leaves the army unmaintained, and after 12 such weeks costly equipment is mothballed.
- Capitulation (`capitulate` in engine/diplomacy.ts): the AI no longer surrenders on its own (it fights until eliminated); on surrender 50% of the loser's treasury goes to the winner as spoils, the loser cedes every territory the winner holds ≥25% of (`cedeOccupiedLand` in engine/combat.ts; smaller footholds stay settled zones), pending repair claims between the two are written off, and the war ends at once. An army attacking from a territory also defends that border against the enemy's counterattack (`defenders`). The player can surrender the same way from the wars card (`surrender`, two-tap confirm).
- AI peace follows the balance of power: it accepts below 60% of enemy power or from a 26-week stalemate, and offers the player peace sooner when losing (18%/week from week 3). A top-8 vs top-8 war is a حرب كبرى event that lifts oil +2 (capped at 150), and eliminating a nation drops the victor's relations with every other alive nation by 12.
- Map performance: gestures run on the UI thread (reanimated); countries are memoised with non-scaling strokes so only recoloured countries re-render; occupation shapes are cached by depth and each zone is a memoised `OccupiedZone`, so a week redraws only fronts that moved. Battle animations play once per weekly battle, only for the player's own battles (max 2, ~8 fps), and skirmish sparks only on the player's fronts.
- Housekeeping (`pruneHistory` in engine/housekeeping.ts, every week and on load): finished deals, operations, paid repair claims and ended support drop 6 weeks after they close, battle reports after 12 weeks and chronicle entries after 26. Pending/shipping deals, active operations and owed claims are never pruned.
- Online play runs the same engine as the game against the computer. The API server (`artifacts/api-server/src/online/`) bundles `war-game-mobile/engine` and holds one `World` per match; `world.humans` lists the human-led nations (the AI skips them, see `isHuman`), and `world.playerId` is set per viewer in each response. Every player order is a named command in `engine/commands.ts`: the client runs it locally for instant feedback (`hooks/useOnlineCampaign.ts`) and posts `{command, args}`; the server runs the same command for the sender's nation. A week passes every 6 s, advanced lazily when a request arrives (at most 10 weeks of catch-up).
- Online modes: 1 v 1 queue; private 1 v 1 room (6-digit code, friend joins with it); battle royale lobby (up to 100 players, starts 3 minutes after the first joiner with whoever is there, or at 100). A 45/60 s nation draft follows; unchosen nations are assigned. A player unseen for 2 minutes is run by the AI until they return; leaving the match, surrendering to another human or losing the nation eliminates them. Between humans, peace, truce and alliance offers wait in the recipient's inbox (`Proposal.kind`) instead of being decided by the AI.
- Online matches end on a clock (45 min for 1 v 1 and private rooms, 60 min for the royale): then the commander with the largest world-power share wins. In the royale, human nations far below the median human army are scaled up (army and treasury together, at most 6×).
- Accounts (`online/accounts.ts`): points, wins/losses and a 1 v 1 Elo rating live on the server under the device's secret player id; the mobile wallet (`hooks/useWallet.ts`) caches the balance and replays offline spends/rewards. Online nation prices are charged and match rewards (+50) paid by the server; only queue 1 v 1 games are rated. Other players only ever see a hashed `publicId`.
- In-match chat (quick phrases sent as keys, short text, optional private recipient) is stored per match (`chat:<id>`), rate-limited, and shown as one HUD icon plus a 5-second bubble. Eliminated players stay as spectators (only Diplomacy and Log). Attacks on a player who is out of the app send an Expo push (needs a native build with `expo-notifications`; silently off on web/Expo Go). While waiting in a queue a player may play the computer; `app/index.tsx` keeps the queue alive and shows a small chip under the HUD.
- Online state lives in Postgres table `online_state` (key → JSON text + version, row-locked updates) so autoscaled instances share matches; without `DATABASE_URL` it falls back to memory. Match responses are gzip-compressed and omit the world when the client already has the version (`since`).
- Arms deals escrow the buyer's money; the seller answers on the next tick (AI) or within 4 weeks (player), and a refusal refunds in full.
- Arms orders are capped only by the buyer's treasury: on acceptance a year of the seller's exports ships at once and the rest in weekly shipments (a quarter year each, `offer.remaining`); a war between them or the seller's fall refunds the undelivered part.
- Production pace (`nation.pace`, `setProductionPace`): a line runs ×1, ×2 (+50% per unit) or ×4 (+150%); batches pay the premium weekly on delivery (falling back to normal pace when the treasury cannot), weekly lines pay it in the unit price and may run up to capacity × pace.
- General Staff (`engine/corps.ts`): each nation's land, air and sea branches carry experience (0–100) and morale (0–100). Battles season the troops and move morale (advances up, defeats and heavy losses down, captures ±); new units dilute experience toward 10, fallen veterans take theirs with them, long wars / mobilization / unpaid upkeep sap morale, and below 25 the army deserts. `unitEdge` folds experience, morale and the national doctrine (balanced, armoured shock, defence in depth, air dominance, blue-water navy, people's war) into every unit's strength in `evaluate` and attrition (×0.75–×1.4). Player orders: `drillBranch` (+8 xp up to 60, every 8 weeks), `rallyTroops` (+10 morale, every 13 weeks), `setDoctrine` (−10 xp, locked 26 weeks). `militaryPower` stays inventory-based.
- Ships carry real figures (`crew`, `lift` troops, `vehicles` tanks/guns, `wing` fighters) and the 2020 carrier fleets are real (10 Nimitz + 1 Ford + 9 Wasp for the US, Liaoning/Shandong as Kuznetsov-class, Vikramaditya, Charles de Gaulle, Cavour, Izumo…; `carriersSeeded` migrates older saves once). Overseas attacks may land infantry, mortars, tanks and guns on a coast up to the lift of the ships sent with them, at a beachhead factor of 0.5–1 × sea control; fighters beyond the carriers' deck space fight at 55% far from home.
- Ally backlash (`engine/backlash.ts`): declaring war on a nation that one of your allies/friends is allied with (or on 50+ terms with) drops that friend's relations with you (−30 ally, −15 friend), then −2/−1 per week of active assault. Below 0 it leaves your alliance, below −20 it openly arms and funds the victim, below −55 (treaty allies only, 25%/week) it joins the war. The deploy sheet previews it.
- Mobilization raises at most +40% soldiers (×1.5 under people's war); a quarter reach the front at once and the rest over 6 training weeks (`nation.draft`). Attrition favours the side with the upper hand (`ratio^0.35`), and terrain no longer shields defenders twice. Production lines deliver at `PRODUCTION_TEMPO` = 1.5× their nominal annual capacity.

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
