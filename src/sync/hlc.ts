/**
 * Hybrid logical clock: a timestamp that orders events across devices even
 * when their clocks disagree. It follows real time, but never goes back and
 * always moves past every timestamp it has seen.
 *
 * Encoded as "<ms>:<counter>:<device>" with fixed-width base-36 parts, so
 * two timestamps compare correctly as plain strings.
 */
export type Hlc = { ms: number; counter: number; node: string };

const MS_WIDTH = 9; // base 36: enough until the year 5000
const COUNTER_WIDTH = 4;
const MAX_COUNTER = 36 ** COUNTER_WIDTH - 1;
/** Clocks more than this ahead of ours are rejected (a broken device). */
export const MAX_DRIFT_MS = 24 * 60 * 60 * 1000;

export function encodeHlc({ ms, counter, node }: Hlc): string {
  return `${ms.toString(36).padStart(MS_WIDTH, '0')}:${counter
    .toString(36)
    .padStart(COUNTER_WIDTH, '0')}:${node}`;
}

export function decodeHlc(value: string): Hlc {
  const [ms, counter, ...node] = value.split(':');
  return { ms: parseInt(ms, 36), counter: parseInt(counter, 36), node: node.join(':') };
}

export class ClockDriftError extends Error {
  name = 'ClockDriftError';
}

/** The next timestamp for a local event that happened at `eventMs`. */
export function tick(last: Hlc, eventMs: number): Hlc {
  if (eventMs > last.ms) return { ms: eventMs, counter: 0, node: last.node };
  return bump(last, last.ms);
}

/** Moves our clock past a timestamp received from another device. */
export function receive(last: Hlc, remote: Hlc, nowMs: number): Hlc {
  if (remote.ms - nowMs > MAX_DRIFT_MS) {
    throw new ClockDriftError('A device clock is more than a day ahead');
  }
  const ms = Math.max(last.ms, remote.ms, nowMs);
  if (ms === last.ms && ms === remote.ms) {
    return bump({ ...last, counter: Math.max(last.counter, remote.counter) }, ms);
  }
  if (ms === last.ms) return bump(last, ms);
  if (ms === remote.ms) return bump({ ...last, counter: remote.counter }, ms);
  return { ms, counter: 0, node: last.node };
}

function bump(h: Hlc, ms: number): Hlc {
  if (h.counter >= MAX_COUNTER) return { ms: ms + 1, counter: 0, node: h.node };
  return { ms, counter: h.counter + 1, node: h.node };
}
