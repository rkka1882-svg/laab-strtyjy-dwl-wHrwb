import { Router, type IRouter, type Response } from "express";
import {
  GetOnlineStatsQueryParams,
  CancelMatchQueueParams,
  GetMatchQueryParams,
  GetMatchQueueParams,
  JoinMatchQueueBody,
  RewardCampaignBody,
  SpendPointsBody,
  SubmitMatchActionBody,
  SubmitMatchActionParams,
  SyncAccountBody,
} from "@workspace/api-zod";
import { getMatch, joinQueue, leaveQueue, onlineStats, queueStatus, submitAction, touchPresence } from "../online/game";
import { GameError } from "../online/errors";
import { leaderboard, rewardCampaign, spendPoints, syncAccount } from "../online/accounts";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function fail(res: Response, error: unknown): void {
  if (error instanceof GameError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  logger.error({ error }, "Online match request failed");
  res.status(500).json({ error: "Match server error" });
}

router.get("/matchmaking/stats", async (req, res) => {
  try {
    const parsed = GetOnlineStatsQueryParams.safeParse(req.query);
    res.json(await onlineStats(parsed.success ? parsed.data.playerId : undefined));
  } catch (error) {
    fail(res, error);
  }
});

router.post("/accounts/sync", async (req, res) => {
  const parsed = SyncAccountBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    void touchPresence(parsed.data.playerId);
    res.json(await syncAccount(parsed.data));
  } catch (error) {
    fail(res, error);
  }
});

router.post("/accounts/spend", async (req, res) => {
  const parsed = SpendPointsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    res.json(await spendPoints(parsed.data.playerId, parsed.data.amount));
  } catch (error) {
    fail(res, error);
  }
});

router.post("/accounts/reward", async (req, res) => {
  const parsed = RewardCampaignBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    res.json(await rewardCampaign(parsed.data.playerId, parsed.data.campaignId));
  } catch (error) {
    fail(res, error);
  }
});

router.get("/leaderboard", async (_req, res) => {
  try {
    res.json(await leaderboard());
  } catch (error) {
    fail(res, error);
  }
});

router.post("/matchmaking/queue", async (req, res) => {
  const parsed = JoinMatchQueueBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    const status = await joinQueue(parsed.data);
    if (status.status === "matched") req.log.info({ matchId: status.matchId, mode: status.mode }, "Online match joined");
    res.json(status);
  } catch (error) {
    fail(res, error);
  }
});

router.get("/matchmaking/queue/:playerId", async (req, res) => {
  const params = GetMatchQueueParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  try {
    res.json(await queueStatus(params.data.playerId));
  } catch (error) {
    fail(res, error);
  }
});

router.delete("/matchmaking/queue/:playerId", async (req, res) => {
  const params = CancelMatchQueueParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  try {
    await leaveQueue(params.data.playerId);
    res.sendStatus(204);
  } catch (error) {
    fail(res, error);
  }
});

// Match responses carry the whole simulated world, so they are not re-validated with Zod here.
router.get("/matches", async (req, res) => {
  const params = GetMatchQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  try {
    res.json(await getMatch(params.data.matchId, params.data.playerId, params.data.since));
  } catch (error) {
    fail(res, error);
  }
});

router.post("/matches/:matchId/actions", async (req, res) => {
  const params = SubmitMatchActionParams.safeParse(req.params);
  const parsed = SubmitMatchActionBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    res.json(await submitAction(params.data.matchId, parsed.data));
  } catch (error) {
    fail(res, error);
  }
});

export default router;
