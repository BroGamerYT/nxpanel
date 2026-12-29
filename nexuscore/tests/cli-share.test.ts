import { describe, expect, it } from 'vitest';
import { applyShareArgs } from '../src/cli-share.js';

const start = { eggs: [] as string[], maxRamMb: 0, maxCpuPercent: 0 };

describe('nexuscore freigabe', () => {
  it('aendert nur die genannten Werte; Speicher in GB, "ohne" hebt die Grenze auf', () => {
    const a = applyShareArgs(start, ['--ram', '8192', '--speicher', '100', '--spiele', 'alle']);
    expect(a).toEqual({ eggs: '*', maxRamMb: 8192, maxCpuPercent: 0, maxDiskMb: 102400 });
    expect(applyShareArgs(a, ['--speicher', 'ohne', '--spiele', 'a, b'])).toEqual({ eggs: ['a', 'b'], maxRamMb: 8192, maxCpuPercent: 0 });
  });
  it('Unbekanntes und Unsinn wird abgelehnt', () => {
    expect(() => applyShareArgs(start, ['--ram', '-5'])).toThrow();
    expect(() => applyShareArgs(start, ['--ram'])).toThrow();
    expect(() => applyShareArgs(start, ['--alles', '1'])).toThrow();
  });
});
