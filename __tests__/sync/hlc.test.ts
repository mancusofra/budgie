import { ClockDriftError, decodeHlc, encodeHlc, MAX_DRIFT_MS, receive, tick } from '@/sync/hlc';

const start = { ms: 0, counter: 0, node: 'a' };

describe('hybrid logical clock', () => {
  it('encodes so that string order is time order', () => {
    const early = encodeHlc({ ms: 1_000, counter: 5, node: 'zz' });
    const later = encodeHlc({ ms: 1_001, counter: 0, node: 'aa' });
    const sameMsNext = encodeHlc({ ms: 1_000, counter: 6, node: 'aa' });
    expect(early < later).toBe(true);
    expect(early < sameMsNext).toBe(true);
    expect(decodeHlc(early)).toEqual({ ms: 1_000, counter: 5, node: 'zz' });
  });

  it('follows real time and never goes back', () => {
    const a = tick(start, 5_000);
    expect(a).toEqual({ ms: 5_000, counter: 0, node: 'a' });
    const b = tick(a, 5_000);
    expect(b).toEqual({ ms: 5_000, counter: 1, node: 'a' });
    // The device clock went back: logical time doesn't
    const c = tick(b, 4_000);
    expect(c).toEqual({ ms: 5_000, counter: 2, node: 'a' });
  });

  it('moves past every timestamp it receives', () => {
    const local = { ms: 1_000, counter: 3, node: 'a' };
    const remote = { ms: 9_000, counter: 7, node: 'b' };
    const after = receive(local, remote, 2_000);
    expect(after).toEqual({ ms: 9_000, counter: 8, node: 'a' });
    expect(encodeHlc(after) > encodeHlc(remote)).toBe(true);
    // Real time ahead of both
    expect(receive(local, remote, 20_000)).toEqual({ ms: 20_000, counter: 0, node: 'a' });
  });

  it('rejects a device clock far in the future', () => {
    expect(() => receive(start, { ms: MAX_DRIFT_MS + 10_000, counter: 0, node: 'b' }, 0)).toThrow(
      ClockDriftError,
    );
  });
});
