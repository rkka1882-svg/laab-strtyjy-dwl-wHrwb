export type TerrainKey =
  | 'desert'
  | 'mountain'
  | 'forest'
  | 'jungle'
  | 'plain'
  | 'tundra';

export type Terrain = {
  key: TerrainKey;
  label: string;
  defense: number;
  river?: string;
};

export type UnitCategory =
  | 'infantry'
  | 'heavyInfantry'
  | 'special'
  | 'mortar'
  | 'artillery'
  | 'armor'
  | 'airDefense'
  | 'drone'
  | 'fighter'
  | 'bomber'
  | 'warship'
  | 'submarine'
  | 'carrier';

export type UnitId =
  | 'infantry'
  | 'heavyInfantry'
  | 'commando'
  | 'mortar'
  | 'artillery'
  | 'mbtOld'
  | 't90'
  | 'type99'
  | 'm1a2'
  | 'leopard2'
  | 'merkava'
  | 'k2'
  | 'altay'
  | 'samOld'
  | 'patriot'
  | 's400'
  | 'hq9'
  | 'tb2'
  | 'akinci'
  | 'mq9'
  | 'wingLoong'
  | 'shahed'
  | 'droneLocal'
  | 'jetOld'
  | 'mig29'
  | 'f16'
  | 'j10'
  | 'fighterLocal'
  | 'su35'
  | 'f15'
  | 'rafale'
  | 'typhoon'
  | 'su57'
  | 'j20'
  | 'kaan'
  | 'f35'
  | 'b52'
  | 'h6'
  | 'tu160'
  | 'b2'
  | 'patrolBoat'
  | 'milgem'
  | 'daegu'
  | 'type054a'
  | 'meko'
  | 'gorshkov'
  | 'fremm'
  | 'type45'
  | 'arleighBurke'
  | 'type055'
  | 'kilo'
  | 'type039'
  | 'type214'
  | 'scorpene'
  | 'yasen'
  | 'virginia'
  | 'mistral'
  | 'juanCarlos'
  | 'wasp'
  | 'izumo'
  | 'cavour'
  | 'vikramaditya'
  | 'charlesDeGaulle'
  | 'kuznetsov'
  | 'queenElizabeth'
  | 'fujian'
  | 'nimitz'
  | 'ford';

export type Inventory = Partial<Record<UnitId, number>>;

export type ExportPolicy = 'open' | 'allies' | 'never';

export type UnitDef = {
  id: UnitId;
  name: string;
  nameEn: string;
  category: UnitCategory;
  /** Unit price in millions of USD. */
  cost: number;
  ground: number;
  defense: number;
  air: number;
  antiAir: number;
  /** 0–1: share of air-defence fire the unit evades (for ships and submarines: share of anti-ship fire). */
  stealth: number;
  /** Sea-control strength: fights enemy fleets for the coast before ships can strike the shore. */
  naval: number;
  /** Annual production capacity per manufacturing nation at the 2020 start. */
  makers: Record<string, number>;
  /** Ships: sailors aboard (with the air wing on carriers). */
  crew?: number;
  /** Ships: soldiers it can carry and land (marines, commandos; special forces only on submarines). */
  lift?: number;
  /** Ships: tanks and guns it can land through its well deck. */
  vehicles?: number;
  /** Carriers: aircraft it embarks; fighters beyond what the decks hold fly far missions weakened. */
  wing?: number;
  /** Units every nation can raise; capacity scales with population or GDP. */
  source?: 'population' | 'industry';
  export: ExportPolicy;
};

/** One nation's share of a territory's land and the side it came from. */
export type Hold = { share: number; from?: string | null; pin?: MapPoint | null };

export type Territory = {
  id: string;
  name: string;
  ownerId: string;
  originalOwnerId: string;
  /** Millions of USD. */
  gdp: number;
  /** Millions of people. */
  population: number;
  /** 0–100 grip of the current owner; battles wear it down and the land falls at zero. */
  control: number;
  /** Investment levels (0–8); they stay with the land when it changes hands. */
  airport: number;
  port: number;
  extraction: number;
  mining: number;
  /** Ground each invader holds here (0–100 share), pushed from its own border. */
  holds?: Record<string, Hold>;
  /** Shares settled to the new owner's friends when a jointly invaded territory fell. */
  zones?: Record<string, Hold>;
  /** Largest invader (derived from `holds`), and the neighbour its advance comes from. */
  contestedBy?: string | null;
  frontFrom?: string | null;
  /** Week the current owner annexed this land; its economy integrates over the following months. */
  annexedTick?: number;
  /** Rally point of the assault holding this front; sets the axis of advance on the map. */
  frontPin?: MapPoint | null;
  /** Weeks of oil output lost to strikes on the fields. */
  outage?: number;
  /** Proven oil reserves left, billions of barrels. */
  reserves: number;
  /** Base crude output, millions of barrels per day. */
  output: number;
  /** War damage still waiting to be rebuilt, millions of USD of GDP. */
  warDamage?: number;
};

export type ProductionOrder = {
  unitId: UnitId;
  remaining: number;
  partial: number;
  /**
   * Sustained mode (موازنة السلاح): units to deliver per week, charged per unit on delivery.
   * Absent means a prepaid one-off order that pays up front in `placeOrder`.
   */
  rate?: number;
  /** Units bought in the current prepaid batch (delivered + remaining), for progress display. */
  ordered?: number;
  /** Units delivered so far under a sustained rate, for progress display. */
  delivered?: number;
  /** Sustained order skipped this week because the treasury could not cover a unit. */
  paused?: boolean;
};

export type ResearchProject = {
  techId: string;
  progress: number;
  partnerId?: string;
};

/** Army branches with their own experience and morale (see engine/corps.ts). */
export type Branch = 'land' | 'air' | 'sea';

export type Corps = {
  /** 0–100: green recruits to elite veterans. */
  xp: number;
  /** 0–100: below 25 the army deserts. */
  morale: number;
  /** Branch strength last week, to tell new recruits and fallen veterans apart. */
  strength?: number;
};

/** National way of war: each favours some arms over others. */
export type Doctrine = 'balanced' | 'shock' | 'fortress' | 'airpower' | 'bluewater' | 'peoples';

export type Nation = {
  id: string;
  name: string;
  /** The name its commander gave the nation; shown in place of the region's fictional name. */
  customName?: string;
  alive: boolean;
  homeId: string;
  /** War chest in millions of USD. */
  treasury: number;
  /** Share of GDP spent on defence, 0.005–0.15. */
  milShare: number;
  /** Baseline annual real growth, e.g. 0.03. */
  growth: number;
  techLevel: number;
  inventory: Inventory;
  orders: ProductionOrder[];
  /** Annual capacity this nation can build, beyond universal units. */
  makers: Partial<Record<UnitId, number>>;
  research: ResearchProject[];
  completedTechs: string[];
  intelPartners: string[];
  /** Arms ecosystem: W western, E russian, C chinese, M non-aligned. */
  camp: 'W' | 'E' | 'C' | 'M';
  /** Tick of the last general mobilization (forced conscription). */
  lastMobilized?: number;
  /** Conscripts still in boot camp from the last mobilization, and how many report each week. */
  draft?: { left: number; weekly: number };
  /** Experience and morale of the land, air and sea branches. */
  corps?: Record<Branch, Corps>;
  doctrine?: Doctrine;
  /** Tick the current doctrine was adopted. */
  doctrineSince?: number;
  /** Tick of each branch's last manoeuvres. */
  drilled?: Partial<Record<Branch, number>>;
  /** Tick soldiers were last paid morale bonuses. */
  rallied?: number;
  /** Tick this nation last asked each friend for war support, so it cannot pester them weekly. */
  supportAsked?: Record<string, number>;
  /** Weeks the treasury failed to cover command/upkeep costs; unmaintained forces fight worse. */
  unmaintainedWeeks?: number;
  /** Nation GDP at the end of each recent week, oldest first (up to a year), for the economy trend. */
  gdpHistory?: number[];
  /** Annual inflation, e.g. 0.02; wars, blockades, sanctions and money printing push it up. */
  inflation?: number;
  /** 0–1 share of the world economy enforcing sanctions on this nation, refreshed weekly. */
  sanctions?: number;
  /** Nations currently sanctioning this one. */
  sanctionedBy?: string[];
  /** 0–1 strength of an enemy naval blockade on this nation's coast, refreshed weekly. */
  blockade?: number;
  /** Millions of people who have fled this nation's war-torn land since the start. */
  displaced?: number;
  /** War bonds still owed, millions of USD; repaid weekly from the treasury. */
  bondDebt?: number;
  /** Tick of the last war-bond issue. */
  lastBonds?: number;
  /** Lines run at overtime: output multiplier per unit (2 or 4), each unit costing a premium. */
  pace?: Partial<Record<UnitId, number>>;
};

export type War = {
  a: string;
  b: string;
  startTick: number;
  initiatorId?: string;
  /** The victim's friends have reacted to the declaration (see engine/backlash.ts). */
  angered?: boolean;
  /** The attacker's allies and friends who sided with the victim at the declaration. */
  angry?: string[];
};

export type RepairAssetLosses = Partial<Record<'airport' | 'port' | 'extraction' | 'mining', number>>;

/** A recorded offer to compensate the defender for one strike's repairable losses. */
export type RepairClaim = {
  id: string;
  payerId: string;
  recipientId: string;
  territoryId: string;
  battleId: string;
  createdTick: number;
  /** Millions of USD, including direct GDP damage and reconstruction allowance per lost level. */
  amount: number;
  gdpDamage: number;
  assets: RepairAssetLosses;
  status: 'pending' | 'paid' | 'rejected';
  resolvedTick?: number;
};

export type BattleLog = {
  operationId?: string;
  attackerLosses?: Inventory;
  defenderLosses?: Inventory;
  defenderPowerBefore?: number;
  defenderPowerAfter?: number;
  id?: string;
  tick: number;
  territoryId: string;
  /** Neighbouring territory the attack was launched from, when there is one. */
  fromId: string | null;
  attackerId: string;
  defenderId: string;
  attackerWon: boolean;
  captured: boolean;
  controlLeft: number;
  strategy: Strategy;
  target: StrikeTarget;
  /** Whether aircraft or drones flew in the assault, and whether armour rolled in. */
  air: boolean;
  /** Aircraft committed to the assault and fighters scrambled by the defending coalition. */
  attackingAircraft?: number;
  defendingFighters?: number;
  /** Air-defence systems the defence fires at the raiders. */
  defendingAirDefense?: number;
  /** The raiders broke through fighters and air defences and hit the target (otherwise they turned back). */
  airPenetrated?: boolean;
  armor: boolean;
  /** Ships the attacker sent, and ships the defence had off that coast (for the sea battle on the map). */
  ships?: number;
  defendingShips?: number;
  /** Attacker's control of the sea off the coast, 0–1. */
  seaControl?: number;
  civilians: number;
  /** GDP destroyed in the territory, millions of USD. */
  damage: number;
  /** Signed control change this engagement: positive = attacker advanced, negative = pushed back. */
  progress?: number;
  /** Battlefield conditions in force this engagement (season, city fighting, fatigue…). */
  conditions?: import('./combat').BattleCondition[];
  /** Fuel, ammunition, and route quality for each side in the engagement. */
  logistics?: import('./combat').BattleLogistics;
  /** The territory had no land link to the rest of its owner's country (cut-off supply). */
  encircled?: boolean;
  /** Pinned rally point the assault set out from. */
  pin?: MapPoint | null;
  /** Launch territory used for the second arm of a pincer (flank from two sides). */
  pincerFromId?: string | null;
};

export type CombatOperation = {
  /** Player opt-in; computer-controlled nations always use the local commander. */
  autoCommand?: boolean;
  initialPower?: number;
  stalledWeeks?: number;
  commanderHoldSince?: number;
  command?: import('./commander').CommandDecision;
  id: string;
  attackerId: string;
  defenderId: string;
  territoryId: string;
  force: Inventory;
  plan: AttackPlan;
  startedTick: number;
  estimatedWeeks: number;
  status: 'active' | 'completed' | 'cancelled';
  finishedTick?: number;
  reason?: string;
  visual: BattleLog;
  report?: import('./combat').BattleReport;
  /** The player ordered the troops to hold the ground taken instead of pushing on. */
  halted?: boolean;
};

/** What the assault aims at: the enemy army on the front, the capital, or economic infrastructure. */
export type StrikeTarget = 'front' | 'capital' | 'airport' | 'port' | 'oil' | 'mines';

export type Strategy = 'standard' | 'blitz' | 'siege' | 'air' | 'flank';

/** A spot on the map, in map coordinates. */
export type MapPoint = { x: number; y: number };

export type AttackPlan = {
  /** Neighbouring territory (own or allied) to launch from; omitted picks one automatically. */
  fromId?: string | null;
  /** Rally point the player pinned inside the launch territory: troops and aircraft set out from here. */
  pin?: MapPoint | null;
  strategy?: Strategy;
  target?: StrikeTarget;
};

export type Alliance = {
  id: string;
  name: string;
  kind: 'bloc' | 'pact';
  members: string[];
};

export type OfferStatus = 'pending' | 'accepted' | 'rejected';

export type ArmsOffer = {
  id: string;
  buyerId: string;
  sellerId: string;
  unitId: UnitId;
  quantity: number;
  /** Total escrowed price in millions of USD. */
  total: number;
  status: OfferStatus;
  createdTick: number;
  resolvedTick?: number;
  reason?: string;
  /** Accepted units still to ship: a big order arrives in weekly shipments. */
  remaining?: number;
};

/** Help one side of a war: weekly money, a weapons shipment, or volunteer troops fighting alongside it. */
export type SupportKind = 'money' | 'arms' | 'troops';

/** How the side being worked against answers exposed support. */
export type SupportResponse = 'protest' | 'sanctions' | 'war' | 'ignored';

export type Support = {
  id: string;
  kind: SupportKind;
  supporterId: string;
  recipientId: string;
  /** The side the support works against. */
  enemyId: string;
  /** Secret support risks exposure every week; open support is known from day one. */
  covert: boolean;
  startTick: number;
  /** Money stops, arms leave the detection window, or troops come home at this tick. */
  untilTick: number;
  /** Money per week, millions of USD. */
  weekly?: number;
  /** Weapons delivered, or troops on loan (they stay in the supporter's inventory). */
  units?: Inventory;
  /** Total paid or the value delivered so far, millions of USD. */
  delivered?: number;
  exposed: boolean;
  exposedTick?: number;
  response?: SupportResponse;
  status: 'active' | 'ended';
  endedTick?: number;
};

/** Sanctions one nation imposes on another outside the aggression rules (e.g. over exposed support). */
export type Embargo = { by: string; on: string; untilTick: number };

export type Proposal = {
  id: string;
  /** Peace comes from the AI or another human; truces and alliances only between humans. */
  kind: 'peace' | 'truce' | 'alliance';
  fromId: string;
  toId: string;
  createdTick: number;
};

export type EventKind =
  | 'war'
  | 'economy'
  | 'diplomacy'
  | 'market'
  | 'research'
  | 'system';

export type GameEvent = {
  tick: number;
  kind: EventKind;
  text: string;
  actors: string[];
};

export type ClockMode = 'realtime' | 'manual';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type World = {
  version: 2;
  campaignId: string;
  tick: number;
  rngState: number;
  playerId: string | null;
  /**
   * Online matches: every nation a human commands. The AI leaves these alone; `playerId`
   * then names only the nation whose client is looking (or acting).
   */
  humans?: string[];
  nations: Record<string, Nation>;
  territories: Record<string, Territory>;
  alliances: Alliance[];
  relations: Record<string, number>;
  wars: War[];
  battles: BattleLog[];
  operations: CombatOperation[];
  repairClaims: RepairClaim[];
  offers: ArmsOffer[];
  proposals: Proposal[];
  events: GameEvent[];
  winnerId: string | null;
  /** Brent-style crude price, USD per barrel. */
  oilPrice: number;
  clock: ClockMode;
  difficulty: Difficulty;
  lastTickAt: number;
  nextId: number;
  /** "ai|other" → tick until which a refused ceasefire is not reconsidered by chance. */
  peaceCooldowns?: Record<string, number>;
  /** Temporary ceasefires: the war stands, but fronts freeze until `untilTick`. */
  truces?: { a: string; b: string; untilTick: number }[];
  /** Money, arms and troops nations send to one side of a war, openly or in secret. */
  supports?: Support[];
  /** Sanctions imposed in answer to exposed support. */
  embargoes?: Embargo[];
  /** Starting fleets were handed out (older saves get them on load). */
  naviesSeeded?: boolean;
  /** The real 2020 carrier and assault-ship fleets were handed out (older saves get them on load). */
  carriersSeeded?: boolean;
};

export type CountryInput = {
  id: string;
  name: string;
  nameEn: string;
  neighbors: string[];
};

export type ActionResult<T = undefined> = {
  world: World;
  ok: boolean;
  message: string;
  data?: T;
};
