import { tr } from './i18n';
import { renameNation } from './world';
import { mobilize } from './mobilization';
import { drillBranch, rallyTroops, setDoctrine } from './corps';
import { invest, type InvestmentKind } from './investments';
import { issueWarBonds } from './wareconomy';
import { joinWar, recallSupport, requestSupport, respondToSupport, sendSupport, type SupportDraft } from './support';
import { haltOperation, reinforceOperation, setOperationCommander, startOperation, withdrawOperation } from './operations';
import { placeArmsOffer, respondToOffer, sellAllOrders } from './market';
import { answerRepairClaim } from './repairs';
import { openProductionLine, queueProduction, setProductionPace, setProductionRate } from './production';
import { joinProgramme, startResearch } from './research';
import {
  answerPeace,
  improveRelations,
  joinBloc,
  leaveAlliance,
  proposeAlliance,
  proposePeace,
  proposeTruce,
  requestLicense,
  setMilitarySpending,
  signIntelPact,
  surrender,
} from './diplomacy';
import type { ActionResult, AttackPlan, Branch, Doctrine, Inventory, SupportResponse, UnitId, World } from './types';

/**
 * Every order a commander can give, as `(world, me, ...args)`. The single-player game runs them
 * locally; an online match sends the name and arguments to the server, which runs the same
 * function for the nation that sent it, so both modes share one rulebook.
 * Actions addressed by id (operations, offers, proposals) check `world.playerId`, which the
 * caller sets to `me` before running a command.
 */
export const COMMANDS = {
  renameNation: (w: World, me: string, name: string) => renameNation(w, me, name),
  startOperation: (w: World, me: string, territoryId: string, force: Inventory, plan?: AttackPlan) => startOperation(w, me, territoryId, force, plan),
  reinforceOperation: (w: World, _me: string, operationId: string, units: Inventory) => reinforceOperation(w, operationId, units),
  haltOperation: (w: World, _me: string, operationId: string, halted: boolean) => haltOperation(w, operationId, halted),
  withdrawOperation: (w: World, _me: string, operationId: string) => withdrawOperation(w, operationId),
  setOperationCommander: (w: World, _me: string, operationId: string, enabled: boolean) => setOperationCommander(w, operationId, enabled),
  issueWarBonds: (w: World, me: string) => issueWarBonds(w, me),
  setMilitarySpending: (w: World, me: string, share: number) => setMilitarySpending(w, me, share),
  invest: (w: World, me: string, territoryId: string, kind: InvestmentKind) => invest(w, me, territoryId, kind),
  mobilize: (w: World, me: string) => mobilize(w, me),
  drillBranch: (w: World, me: string, branch: Branch) => drillBranch(w, me, branch),
  rallyTroops: (w: World, me: string) => rallyTroops(w, me),
  setDoctrine: (w: World, me: string, doctrine: Doctrine) => setDoctrine(w, me, doctrine),
  proposePeace: (w: World, me: string, toId: string) => proposePeace(w, me, toId),
  proposeTruce: (w: World, me: string, toId: string) => proposeTruce(w, me, toId),
  proposeAlliance: (w: World, me: string, toId: string) => proposeAlliance(w, me, toId),
  answerPeace: (w: World, _me: string, proposalId: string, accept: boolean) => answerPeace(w, proposalId, accept),
  surrender: (w: World, me: string, winnerId: string) => surrender(w, me, winnerId),
  improveRelations: (w: World, me: string, toId: string) => improveRelations(w, me, toId),
  signIntelPact: (w: World, me: string, otherId: string) => signIntelPact(w, me, otherId),
  joinBloc: (w: World, me: string, allianceId: string) => joinBloc(w, me, allianceId),
  leaveAlliance: (w: World, me: string, allianceId: string) => leaveAlliance(w, me, allianceId),
  requestLicense: (w: World, me: string, sellerId: string, unitId: UnitId) => requestLicense(w, me, sellerId, unitId),
  requestSupport: (w: World, me: string, friendId: string) => requestSupport(w, me, friendId),
  joinWar: (w: World, me: string, recipientId: string, enemyId: string) => joinWar(w, me, recipientId, enemyId),
  sendSupport: (w: World, me: string, draft: SupportDraft) => sendSupport(w, { ...draft, supporterId: me }),
  respondToSupport: (w: World, me: string, supportId: string, response: SupportResponse) => respondToSupport(w, supportId, response, me),
  recallSupport: (w: World, me: string, supportId: string) => recallSupport(w, supportId, me),
  respondToOffer: (w: World, me: string, offerId: string, accept: boolean): ActionResult => {
    const offer = w.offers.find((row) => row.id === offerId);
    if (offer && offer.sellerId !== me) return { world: w, ok: false, message: tr('هذا الطلب ليس موجهاً إليك.', 'This order is not addressed to you.') };
    return respondToOffer(w, offerId, accept);
  },
  sellAllOrders: (w: World, me: string) => sellAllOrders(w, me),
  placeArmsOffer: (w: World, me: string, sellerId: string, unitId: UnitId, quantity: number, unitPrice: number) => placeArmsOffer(w, me, sellerId, unitId, quantity, unitPrice),
  answerRepairClaim: (w: World, _me: string, claimId: string, accept: boolean) => answerRepairClaim(w, claimId, accept),
  openProductionLine: (w: World, me: string, unitId: UnitId) => openProductionLine(w, me, unitId),
  queueProduction: (w: World, me: string, unitId: UnitId, quantity: number) => queueProduction(w, me, unitId, quantity),
  setProductionRate: (w: World, me: string, unitId: UnitId, weeklyRate: number) => setProductionRate(w, me, unitId, weeklyRate),
  setProductionPace: (w: World, me: string, unitId: UnitId, pace: number) => setProductionPace(w, me, unitId, pace),
  startResearch: (w: World, me: string, techId: string, partnerId?: string) => startResearch(w, me, techId, partnerId),
  joinProgramme: (w: World, me: string, ownerId: string, techId: string) => joinProgramme(w, me, ownerId, techId),
} satisfies Record<string, (world: World, me: string, ...args: never[]) => ActionResult<unknown>>;

export type CommandName = keyof typeof COMMANDS;
type Rest<F> = F extends (world: World, me: string, ...args: infer A) => unknown ? A : never;
export type CommandArgs<K extends CommandName> = Rest<(typeof COMMANDS)[K]>;
export type CommandResult<K extends CommandName> = ReturnType<(typeof COMMANDS)[K]>;

export function isCommandName(name: string): name is CommandName {
  return Object.prototype.hasOwnProperty.call(COMMANDS, name);
}

/**
 * Runs one order for nation `me`. The returned world keeps the caller's `playerId`.
 * Bad arguments from a remote client end as a refused order, never a crash.
 */
export function runCommand<K extends CommandName>(world: World, me: string, name: K, args: CommandArgs<K>): CommandResult<K> {
  const viewer = world.playerId;
  const acting = viewer === me ? world : { ...world, playerId: me };
  if (!acting.nations[me]?.alive) {
    return { world, ok: false, message: tr('دولتك خرجت من اللعبة.', 'Your nation is out of the game.') } as CommandResult<K>;
  }
  let result: ActionResult<unknown>;
  try {
    result = (COMMANDS[name] as (w: World, me: string, ...rest: unknown[]) => ActionResult<unknown>)(acting, me, ...(args as unknown[]));
  } catch {
    return { world, ok: false, message: tr('تعذر تنفيذ الأمر.', 'The order could not be carried out.') } as CommandResult<K>;
  }
  if (result.world === acting) return { ...result, world } as CommandResult<K>;
  if (result.world.playerId !== viewer) result.world = { ...result.world, playerId: viewer };
  return result as CommandResult<K>;
}
