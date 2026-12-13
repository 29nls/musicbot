import { describe, expect, it } from 'vitest';
import {
  shouldAdvanceStalledTrack,
  STALLED_POSITION_MS,
} from '../src/modules/music/playerState.js';

describe('watchdog posisi membeku', () => {
  const base = {
    paused: false,
    isStream: false,
    durationMs: 303_000,
    positionMs: 301_620,
    stalledForMs: STALLED_POSITION_MS,
  };

  it('posisi membeku di akhir lagu tanpa event end dianggap selesai', () => {
    expect(shouldAdvanceStalledTrack({ ...base })).toBe(true);
  });

  it('di bawah ambang belum dianggap selesai', () => {
    expect(
      shouldAdvanceStalledTrack({ ...base, stalledForMs: STALLED_POSITION_MS - 1 }),
    ).toBe(false);
  });

  it('pause, live, dan durasi tak diketahui tidak pernah dimajukan', () => {
    expect(shouldAdvanceStalledTrack({ ...base, paused: true })).toBe(false);
    expect(shouldAdvanceStalledTrack({ ...base, isStream: true })).toBe(false);
    expect(shouldAdvanceStalledTrack({ ...base, durationMs: 0 })).toBe(false);
    expect(shouldAdvanceStalledTrack({ ...base, positionMs: 0 })).toBe(false);
  });
});
