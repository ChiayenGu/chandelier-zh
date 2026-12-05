// Print checks beyond trapping, the parts that need no Illustrator: total ink coverage of a colour, tint limits,
// finishing-plate names.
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

describe('tints that do not print (tint)', () => {
  const { A } = loadRuntime();
  const cmyk = (c: number, m: number, y: number, k: number) => ({ typename: 'CMYKColor', cyan: c, magenta: m, yellow: y, black: k });
  it('any ink under the low limit drops out; one ink over the high limit prints solid; mixes are not "solid"', () => {
    expect(A.tintIssue(cmyk(2, 0, 0, 0), 3, 95)).toMatch(/C 2 % < 3 %: drops out/);
    expect(A.tintIssue(cmyk(40, 1, 0, 0), 3, 95)).toMatch(/M 1 %/);
    expect(A.tintIssue(cmyk(0, 0, 0, 97), 3, 95)).toMatch(/K 97 % > 95 %: prints solid/);
    expect(A.tintIssue(cmyk(97, 80, 0, 0), 3, 95)).toBe(null);
    expect(A.tintIssue(cmyk(0, 0, 0, 100), 3, 95)).toBe(null);
    expect(A.tintIssue(cmyk(5, 0, 0, 0), 3, 95)).toBe(null);
    expect(A.tintIssue({ typename: 'GrayColor', gray: 2 }, 3, 95)).toMatch(/drops out/);
    expect(A.tintIssue(cmyk(0, 0, 0, 97), 3, 100)).toBe(null); // high limit 100 = off
  });
});

describe('finishing plates (special_plate)', () => {
  const { A } = loadRuntime();
  it('knows die lines from other plates by name', () => {
    for (const n of ['CutContour', 'Cut Contour', 'Thru-cut', 'Die', 'Dieline', 'Crease', 'Perf', 'score']) expect(A.plateKind(n)).toBe('die');
    for (const n of ['White', 'White Ink', 'Varnish', 'Spot UV', 'Foil Gold', 'Emboss']) expect(A.plateKind(n)).toBe('plate');
    for (const n of ['PANTONE 185 C', 'Navy', 'Brand Red', 'Cutie']) expect(A.plateKind(n)).toBe(null);
  });
});

describe('several inks (multi_ink)', () => {
  const { A } = loadRuntime();
  const cmyk = (c: number, m: number, y: number, k: number) => ({ typename: 'CMYKColor', cyan: c, magenta: m, yellow: y, black: k });
  it('counts inks of 5 % and more; a grey from C+M+Y without K is flagged, a tinted colour is not', () => {
    expect(A.inkCount(cmyk(60, 50, 40, 20))).toBe(4);
    expect(A.inkCount(cmyk(100, 4, 0, 0))).toBe(1);
    expect(A.cmyGrey(cmyk(40, 38, 35, 0))).toBe(true);
    expect(A.cmyGrey(cmyk(40, 38, 35, 10))).toBe(false);
    expect(A.cmyGrey(cmyk(60, 30, 20, 0))).toBe(false);
    expect(A.cmyGrey(cmyk(5, 5, 5, 0))).toBe(false);
  });
});

describe('one ink under two spot names (spot_duplicate)', () => {
  const { A } = loadRuntime();
  it('ignores case, spaces, PANTONE/PMS and the paper suffix', () => {
    expect(A.spotKey('PANTONE 185 C')).toBe(A.spotKey('PANTONE 185 CV'));
    expect(A.spotKey('PANTONE 185 C')).toBe(A.spotKey('pms185u'));
    expect(A.spotKey('PANTONE Reflex Blue C')).toBe(A.spotKey('Reflex Blue CVC'));
    expect(A.spotKey('PANTONE 185 C')).not.toBe(A.spotKey('PANTONE 186 C'));
  });
});
