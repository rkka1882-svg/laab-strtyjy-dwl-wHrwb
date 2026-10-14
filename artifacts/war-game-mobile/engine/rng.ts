import type { World } from './types';

/** Mulberry32, with its state stored in the world so saves replay identically. */
export function random(world: World): number {
  world.rngState = (world.rngState + 0x6d2b79f5) | 0;
  let t = world.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function chance(world: World, probability: number): boolean {
  return random(world) < probability;
}

export function between(world: World, min: number, max: number): number {
  return min + (max - min) * random(world);
}

export function pick<T>(world: World, items: T[]): T | undefined {
  if (!items.length) return undefined;
  return items[Math.floor(random(world) * items.length)];
}

/** Rounds a fractional count up or down with matching probability. */
export function stochasticRound(world: World, value: number): number {
  const floor = Math.floor(value);
  return floor + (random(world) < value - floor ? 1 : 0);
}
