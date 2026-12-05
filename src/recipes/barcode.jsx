// recipe: barcode - a scannable EAN-13 / UPC-A or QR code as vector art in 100 K (or one ink), with its quiet zone kept white, grouped and named "barcode ..." / "qr ..." so preflight checks its colour and size
// args: {type: "ean13" | "upca" | "qr", data (EAN: 12 or 13 digits, UPC-A: 11 or 12; QR: text or URL, up to ~200 bytes), x: 0, y: 0 (top-left of the quiet zone, session units), size (QR: side incl. quiet zone, default 20 mm; EAN: magnification 0.8-2.0, default 1 = 37.29 x 25.93 mm), ecc: "M" (QR: L|M|Q|H), color: "cmyk(0,0,0,100)", background: true (white quiet zone behind it), digits: true (EAN text), font: "OCR-B" (falls back), name, matrix_only: true (no drawing: returns the modules, for checks)}
var o = arguments[0] || {};
var type = String(o.type || 'qr').toLowerCase();
if (o.data === undefined || o.data === null || o.data === '') throw new Error('barcode needs data.');

// -- QR (ISO/IEC 18004), byte mode, versions 1-10; tables and steps after Project Nayuki's reference encoder ---------
var ECC_ORD = { L: 0, M: 1, Q: 2, H: 3 }, FORMAT_BITS = [1, 0, 3, 2];
var ECC_PER_BLOCK = [[-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18], [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24], [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28]];
var NUM_BLOCKS = [[-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4], [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8], [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8]];

function utf8(s) {
  var out = [], i, c;
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { c = 0x10000 + ((c - 0xd800) << 10) + (s.charCodeAt(i + 1) - 0xdc00); i++; }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function rawModules(ver) {
  var r = (16 * ver + 128) * ver + 64;
  if (ver >= 2) { var na = Math.floor(ver / 7) + 2; r -= (25 * na - 10) * na - 55; if (ver >= 7) r -= 36; }
  return r;
}
function dataCodewords(ver, e) { return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[e][ver] * NUM_BLOCKS[e][ver]; }
function gfMul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; }
function rsDivisor(deg) {
  var r = [], i, j, root = 1;
  for (i = 0; i < deg - 1; i++) r.push(0);
  r.push(1);
  for (i = 0; i < deg; i++) {
    for (j = 0; j < r.length; j++) { r[j] = gfMul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    root = gfMul(root, 2);
  }
  return r;
}
function rsRemainder(data, div) {
  var r = [], i, j;
  for (i = 0; i < div.length; i++) r.push(0);
  for (i = 0; i < data.length; i++) {
    var f = data[i] ^ r.shift();
    r.push(0);
    for (j = 0; j < div.length; j++) r[j] ^= gfMul(div[j], f);
  }
  return r;
}
function alignPos(ver) {
  if (ver === 1) return [];
  var na = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (na * 2 - 2)) * 2, r = [6], size = ver * 4 + 17;
  for (var p = size - 7; r.length < na; p -= step) r.splice(1, 0, p);
  return r;
}
function qr(text, eccName) {
  var e = ECC_ORD[String(eccName || 'M').toUpperCase()];
  if (e === undefined) throw new Error('ecc must be L, M, Q or H.');
  var bytes = utf8(String(text)), ver, cap = 0;
  for (ver = 1; ver <= 10; ver++) { cap = dataCodewords(ver, e) * 8; if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap) break; }
  if (ver > 10) throw new Error('QR: ' + bytes.length + ' bytes is too long (version 10 at ECC ' + eccName + ' holds ' + (dataCodewords(10, e) - 3) + '); use a lower ecc or a shorter URL.');
  // bit stream: mode 0100, count, bytes, terminator, pad
  var bits = [], i, j;
  function put(v, n) { for (var k = n - 1; k >= 0; k--) bits.push((v >>> k) & 1); }
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16);
  for (i = 0; i < bytes.length; i++) put(bytes[i], 8);
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  for (var pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  var data = [];
  for (i = 0; i < bits.length; i += 8) { var b = 0; for (j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
  // blocks + interleave
  var nb = NUM_BLOCKS[e][ver], eccLen = ECC_PER_BLOCK[e][ver], raw = Math.floor(rawModules(ver) / 8);
  var nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(eccLen), blocks = [], k = 0;
  for (i = 0; i < nb; i++) {
    var dat = data.slice(k, k + shortLen - eccLen + (i < nShort ? 0 : 1));
    k += dat.length;
    var ecc = rsRemainder(dat, div);
    if (i < nShort) dat.push(0); // placeholder so all blocks line up
    blocks.push(dat.concat(ecc));
  }
  var cw = [];
  for (i = 0; i < blocks[0].length; i++) for (j = 0; j < blocks.length; j++) if (i !== shortLen - eccLen || j >= nShort) cw.push(blocks[j][i]);
  // matrix
  var size = ver * 4 + 17, M = [], F = [], y, x;
  for (y = 0; y < size; y++) { M.push([]); F.push([]); for (x = 0; x < size; x++) { M[y].push(0); F[y].push(0); } }
  function fn(xx, yy, dark) { M[yy][xx] = dark ? 1 : 0; F[yy][xx] = 1; }
  for (i = 0; i < size; i++) { fn(6, i, i % 2 === 0); fn(i, 6, i % 2 === 0); }
  function finder(cx, cy) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
      if (xx >= 0 && xx < size && yy >= 0 && yy < size) fn(xx, yy, d !== 2 && d !== 4);
    }
  }
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  var ap = alignPos(ver), n = ap.length;
  for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
    for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) fn(ap[i] + ax, ap[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
  }
  function formatBits(mask) {
    var d = FORMAT_BITS[e] << 3 | mask, r = d;
    for (var q = 0; q < 10; q++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return (d << 10 | r) ^ 0x5412;
  }
  function drawFormat(mask) {
    var fb = formatBits(mask), q;
    function bit(q2) { return ((fb >>> q2) & 1) !== 0; }
    for (q = 0; q <= 5; q++) fn(8, q, bit(q));
    fn(8, 7, bit(6)); fn(8, 8, bit(7)); fn(7, 8, bit(8));
    for (q = 9; q < 15; q++) fn(14 - q, 8, bit(q));
    for (q = 0; q < 8; q++) fn(size - 1 - q, 8, bit(q));
    for (q = 8; q < 15; q++) fn(8, size - 15 + q, bit(q));
    fn(8, size - 8, true);
  }
  drawFormat(0); // reserve
  if (ver >= 7) {
    var vr = ver;
    for (i = 0; i < 12; i++) vr = (vr << 1) ^ ((vr >>> 11) * 0x1f25);
    var vb = ver << 12 | vr;
    for (i = 0; i < 18; i++) { var c1 = ((vb >>> i) & 1) !== 0, va = size - 11 + i % 3, vbb = Math.floor(i / 3); fn(va, vbb, c1); fn(vbb, va, c1); }
  }
  // codewords, zigzag from the bottom right
  var bi = 0;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) for (j = 0; j < 2; j++) {
      x = right - j;
      var up = ((right + 1) & 2) === 0;
      y = up ? size - 1 - vert : vert;
      if (!F[y][x] && bi < cw.length * 8) { M[y][x] = (cw[bi >>> 3] >>> (7 - (bi & 7))) & 1; bi++; }
    }
  }
  function maskAt(m, xx, yy) {
    switch (m) {
      case 0: return (xx + yy) % 2 === 0;
      case 1: return yy % 2 === 0;
      case 2: return xx % 3 === 0;
      case 3: return (xx + yy) % 3 === 0;
      case 4: return (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0;
      case 5: return xx * yy % 2 + xx * yy % 3 === 0;
      case 6: return (xx * yy % 2 + xx * yy % 3) % 2 === 0;
      default: return ((xx + yy) % 2 + xx * yy % 3) % 2 === 0;
    }
  }
  function applyMask(m) { for (var yy = 0; yy < size; yy++) for (var xx = 0; xx < size; xx++) if (!F[yy][xx] && maskAt(m, xx, yy)) M[yy][xx] ^= 1; }
  function penalty() {
    var p = 0, yy, xx, run, dark = 0;
    for (yy = 0; yy < size; yy++) for (var dir = 0; dir < 2; dir++) {
      run = 1;
      for (xx = 1; xx <= size; xx++) {
        var same = xx < size && (dir ? M[xx][yy] === M[xx - 1][yy] : M[yy][xx] === M[yy][xx - 1]);
        if (same) run++; else { if (run >= 5) p += run - 2; run = 1; }
      }
    }
    for (yy = 0; yy + 1 < size; yy++) for (xx = 0; xx + 1 < size; xx++) { var cc = M[yy][xx]; if (cc === M[yy][xx + 1] && cc === M[yy + 1][xx] && cc === M[yy + 1][xx + 1]) p += 3; }
    var pat = [1, 0, 1, 1, 1, 0, 1];
    function finderLike(get) {
      for (var s = 0; s + 7 <= size; s++) {
        var ok = true;
        for (var t = 0; t < 7 && ok; t++) ok = get(s + t) === pat[t];
        if (!ok) continue;
        var before = true, after = true;
        for (t = 1; t <= 4; t++) { if (s - t >= 0 && get(s - t)) before = false; if (s + 6 + t < size && get(s + 6 + t)) after = false; }
        if (before || after) p += 40;
      }
    }
    for (yy = 0; yy < size; yy++) { (function (r) { finderLike(function (q) { return M[r][q]; }); finderLike(function (q) { return M[q][r]; }); })(yy); }
    for (yy = 0; yy < size; yy++) for (xx = 0; xx < size; xx++) dark += M[yy][xx];
    var total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }
  var best = -1, bestP = 0;
  for (var m = 0; m < 8; m++) {
    applyMask(m); drawFormat(m);
    var pp = penalty();
    if (best < 0 || pp < bestP) { best = m; bestP = pp; }
    applyMask(m); // undo
  }
  applyMask(best); drawFormat(best);
  return { version: ver, size: size, mask: best, matrix: M };
}

// -- EAN-13 / UPC-A -------------------------------------------------------------------------------------------------
var EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
var EAN_PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function invert(s) { var r = ''; for (var i = 0; i < s.length; i++) r += s.charAt(i) === '1' ? '0' : '1'; return r; }
function reverse(s) { var r = ''; for (var i = s.length - 1; i >= 0; i--) r += s.charAt(i); return r; }
function eanCheck(d12) { var s = 0; for (var i = 0; i < 12; i++) s += (+d12.charAt(i)) * (i % 2 ? 3 : 1); return (10 - s % 10) % 10; }
function ean13(digits) {
  var d = String(digits).replace(/[\s-]/g, '');
  if (!/^\d+$/.test(d)) throw new Error('EAN/UPC data must be digits.');
  if (type === 'upca') { if (d.length === 11 || d.length === 12) d = '0' + d; else throw new Error('UPC-A needs 11 or 12 digits.'); }
  if (d.length === 12) d += eanCheck(d);
  else if (d.length !== 13) throw new Error('EAN-13 needs 12 or 13 digits (got ' + d.length + ').');
  else if (eanCheck(d.slice(0, 12)) !== +d.charAt(12)) throw new Error('EAN-13 check digit should be ' + eanCheck(d.slice(0, 12)) + ', not ' + d.charAt(12) + '.');
  var par = EAN_PAR[+d.charAt(0)], bits = '101', i;
  for (i = 1; i <= 6; i++) { var L = EAN_L[+d.charAt(i)]; bits += par.charAt(i - 1) === 'L' ? L : reverse(invert(L)); }
  bits += '01010';
  for (i = 7; i <= 12; i++) bits += invert(EAN_L[+d.charAt(i)]);
  bits += '101';
  return { digits: d, bits: bits };
}

// -- draw -----------------------------------------------------------------------------------------------------------
var isQR = type === 'qr';
if (!isQR && type !== 'ean13' && type !== 'upca') throw new Error('type must be "qr", "ean13" or "upca".');
var code = isQR ? qr(o.data, o.ecc) : ean13(o.data);
if (o.matrix_only) return isQR ? { type: 'qr', version: code.version, size: code.size, mask: code.mask, rows: (function () { var r = []; for (var q = 0; q < code.size; q++) r.push(code.matrix[q].join('')); return r; })() } : { type: type, digits: code.digits, bits: code.bits };

var U = AIA.u(1), x0 = o.x || 0, y0 = o.y || 0, col = o.color || 'cmyk(0,0,0,100)';
var nm = o.name || (isQR ? 'qr ' + String(o.data).slice(0, 30) : 'barcode ' + code.digits);
var g = AIA.group(nm), quiet;
if (isQR) {
  var side = o.size || AIA.mm(20) / U, mod = side / (code.size + 8), q0 = 4 * mod;
  if (o.background !== false) quiet = AIA.rect(x0, y0, side, side, { fill: 'cmyk(0,0,0,0)', stroke: 'none', parent: g, name: 'quiet zone' });
  // one rect per horizontal run of dark modules
  for (var ry = 0; ry < code.size; ry++) {
    var rx = 0;
    while (rx < code.size) {
      if (!code.matrix[ry][rx]) { rx++; continue; }
      var st = rx;
      while (rx < code.size && code.matrix[ry][rx]) rx++;
      AIA.rect(x0 + q0 + st * mod, y0 + q0 + ry * mod, (rx - st) * mod, mod, { fill: col, stroke: 'none', parent: g });
    }
  }
  g.note = 'qr v' + code.version + ' ' + code.size + ' modules, ecc ' + String(o.ecc || 'M').toUpperCase() + ', module ' + (Math.round(mod * U / 72 * 25.4 * 1000) / 1000) + ' mm';
  return { group: g.name, version: code.version, modules: code.size, module_mm: Math.round(mod * U / 72 * 25.4 * 1000) / 1000, side: side };
}
var mag = o.size || 1;
if (mag < 0.8 || mag > 2) throw new Error('EAN magnification (size) must be 0.8-2.0.');
var X = AIA.mm(0.33 * mag) / U, H = AIA.mm(22.85 * mag) / U, guardExtra = 5 * X, qL = 11 * X, qR = 7 * X;
var digits = o.digits !== false, totalW = qL + 95 * X + qR;
if (o.background !== false) quiet = AIA.rect(x0, y0, totalW, H + guardExtra, { fill: 'cmyk(0,0,0,0)', stroke: 'none', parent: g, name: 'quiet zone' });
var bitsS = code.bits, k2 = 0;
function isGuard(i) { return i < 3 || (i >= 45 && i < 50) || i >= 92; }
while (k2 < 95) {
  if (bitsS.charAt(k2) !== '1') { k2++; continue; }
  var s2 = k2, gd = isGuard(k2);
  while (k2 < 95 && bitsS.charAt(k2) === '1' && isGuard(k2) === gd) k2++;
  AIA.rect(x0 + qL + s2 * X, y0, (k2 - s2) * X, (gd || !digits) ? H + guardExtra : H, { fill: col, stroke: 'none', parent: g });
}
if (digits) {
  var fnt = o.font || 'OCR-B', size = 8 * mag, base = y0 + H + guardExtra - X * 0.5;
  try { AIA.font(fnt); } catch (e) { fnt = 'Arial'; }
  AIA.text(code.digits.charAt(0), { x: x0 + qL - 7 * X, y: base, font: fnt, size: size, color: col, parent: g });
  AIA.text(code.digits.slice(1, 7), { x: x0 + qL + (3 + 21) * X, y: base, font: fnt, size: size, color: col, align: 'center', parent: g });
  AIA.text(code.digits.slice(7), { x: x0 + qL + (50 + 21) * X, y: base, font: fnt, size: size, color: col, align: 'center', parent: g });
}
g.note = type + ' ' + code.digits + ', magnification ' + mag;
return { group: g.name, digits: code.digits, width: totalW, height: H + guardExtra, magnification: mag };
