// Print checks beyond trapping, the parts that need no Illustrator: total ink coverage of a colour.
import { describe, it, expect } from 'vitest';
import { loadRuntime } from './shim.mjs';

describe('total ink (ink_limit)', () => {
  const { A } = loadRuntime();
  const cmyk = (c: number, m: number, y: number, k: number) => ({ typename: 'CMYKColor', cyan: c, magenta: m, yellow: y, black: k });
  it('sums C+M+Y+K; gray is K; gradients take the highest stop; RGB and spot inks have none', () => {
    expect(A.tac(cmyk(75, 68, 67, 90))).toBe(300);
    expect(A.tac(cmyk(60, 40, 40, 100))).toBe(240);
    expect(A.tac({ typename: 'GrayColor', gray: 80 })).toBe(80);
    expect(A.tac({ typename: 'GradientColor', gradient: { gradientStops: [{ color: cmyk(0, 0, 0, 0) }, { color: cmyk(100, 100, 100, 100) }] } })).toBe(400);
    expect(A.tac({ typename: 'RGBColor', red: 0, green: 0, blue: 0 })).toBe(null);
    expect(A.tac(null)).toBe(null);
  });
});
