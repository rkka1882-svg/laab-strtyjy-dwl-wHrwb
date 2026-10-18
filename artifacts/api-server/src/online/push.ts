import { logger } from "../lib/logger";

export type PushMessage = { to: string; title: string; body: string; data?: Record<string, string> };

/** Expo push tokens look like ExponentPushToken[...]; anything else is ignored. */
export function isPushToken(token: string | undefined): token is string {
  return !!token && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token);
}

/** Sends through Expo's push service without holding up the request that triggered it. */
export function sendPush(messages: PushMessage[]): void {
  const valid = messages.filter((message) => isPushToken(message.to));
  if (!valid.length) return;
  fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(valid.map((message) => ({ ...message, sound: "default", priority: "high" }))),
  }).catch((error: unknown) => logger.warn({ error }, "Push notification failed"));
}
