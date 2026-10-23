/**
 * Lets the game clock hold a week back while the player drags or pinches the map, so a
 * simulation step and its redraw never land in the middle of a gesture.
 */
const GRACE_MS = 600;
/** A gesture that never reported its end must not stop the clock for good. */
const STUCK_MS = 8000;

let touching = 0;
let heldAt = 0;
let releasedAt = 0;

export function holdMap(): void {
  touching += 1;
  heldAt = Date.now();
}

export function releaseMap(): void {
  touching = Math.max(0, touching - 1);
  releasedAt = Date.now();
}

export function mapBusy(now = Date.now()): boolean {
  if (touching > 0) return now - heldAt < STUCK_MS;
  return now - releasedAt < GRACE_MS;
}
