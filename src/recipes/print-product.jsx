// recipe: print-product - sets up a print product in the active document: artboards (pages, sides, panels) at trim size and named, non-printing guides (safe area, bleed, folds, spine gutter, wire-o zone, hanger, grommets, hidden zones) and a CutContour die line for stickers and labels; returns the specs to export with
// args: {product: "list" | "business-card-eu" | "booklet-a5" | "trifold-a4" | "sticker" | "banner" | ... (product:"list" names all), w, h (mm, custom trim), bleed, safe (mm), pages (booklet, multiple of 4), months: 12, cover: true (calendar), shape: "rect"|"rounded"|"circle"|"ellipse"|"contour" (sticker), radius (mm), art (ref of the art for shape "contour"), offset: 2 (mm, contour cut outside the art), sheet: [210, 297] (mm, sticker-sheet), item: [50, 50] (mm), gap (mm), margin (mm), gap_mm: 20 (between artboards), paper: 0.1 (mm per leaf, perfect-bound cover spine), spine (mm, overrides), hole: 34 (mm, door hanger), hole_top: 40 (mm, its centre from the top)}
var o = arguments[0] || {};
// BEGIN PRODUCTS (mm; test/unit/print-products.test.ts checks this table against plugin/skills/illustrator/print-products.md)
var PRODUCTS = {
  'business-card-eu': { kind: 'flat', trim: [85, 55], bleed: 3, safe: 4, sides: 2, ppi: 300 },
  'business-card-us': { kind: 'flat', trim: [88.9, 50.8], bleed: 3.175, safe: 3.175, sides: 2, ppi: 300 },
  'business-card-jp': { kind: 'flat', trim: [91, 55], bleed: 3, safe: 4, sides: 2, ppi: 300 },
  'postcard-a6': { kind: 'flat', trim: [148, 105], bleed: 3, safe: 5, sides: 2, ppi: 300 },
  'postcard-us': { kind: 'flat', trim: [152.4, 101.6], bleed: 3.175, safe: 3.175, sides: 2, ppi: 300 },
  'invitation-5x7': { kind: 'flat', trim: [127, 177.8], bleed: 3.175, safe: 3.175, sides: 2, ppi: 300 },
  'flyer-a5': { kind: 'flat', trim: [148, 210], bleed: 3, safe: 5, sides: 2, ppi: 300 },
  'flyer-a4': { kind: 'flat', trim: [210, 297], bleed: 3, safe: 5, sides: 2, ppi: 300 },
  'flyer-us-letter': { kind: 'flat', trim: [215.9, 279.4], bleed: 3.175, safe: 6.35, sides: 2, ppi: 300 },
  'letterhead-a4': { kind: 'flat', trim: [210, 297], bleed: 3, safe: 12, sides: 1, ppi: 300 },
  'envelope-dl': { kind: 'flat', trim: [220, 110], bleed: 0, safe: 10, sides: 1, ppi: 300 },
  'booklet-a5': { kind: 'booklet', trim: [148, 210], bleed: 3, safe: 5, gutter: 8, pages: 8, ppi: 300 },
  'booklet-a4': { kind: 'booklet', trim: [210, 297], bleed: 3, safe: 5, gutter: 10, pages: 8, ppi: 300 },
  'booklet-us-letter': { kind: 'booklet', trim: [215.9, 279.4], bleed: 3.175, safe: 6.35, gutter: 9.5, pages: 8, ppi: 300 },
  'trifold-a4': { kind: 'fold', trim: [297, 210], bleed: 3, safe: 5, outside: [97, 100, 100], inside: [100, 100, 97], ppi: 300 },
  'trifold-us-letter': { kind: 'fold', trim: [279.4, 215.9], bleed: 3.175, safe: 6.35, outside: [92.075, 93.6625, 93.6625], inside: [93.6625, 93.6625, 92.075], ppi: 300 },
  'bifold-a4': { kind: 'fold', trim: [297, 210], bleed: 3, safe: 5, outside: [148.5, 148.5], inside: [148.5, 148.5], ppi: 300 },
  'poster-a3': { kind: 'flat', trim: [297, 420], bleed: 3, safe: 10, sides: 1, ppi: 300 },
  'poster-a2': { kind: 'flat', trim: [420, 594], bleed: 3, safe: 10, sides: 1, ppi: 200 },
  'poster-a1': { kind: 'flat', trim: [594, 841], bleed: 3, safe: 10, sides: 1, ppi: 150 },
  'poster-50x70': { kind: 'flat', trim: [500, 700], bleed: 3, safe: 10, sides: 1, ppi: 150 },
  'rollup-85x200': { kind: 'rollup', trim: [850, 2000], bleed: 5, safe: 30, hidden: 150, top: 30, ppi: 150 },
  'rollup-100x200': { kind: 'rollup', trim: [1000, 2000], bleed: 5, safe: 30, hidden: 150, top: 30, ppi: 150 },
  'banner': { kind: 'banner', trim: [2000, 1000], bleed: 10, safe: 40, grommet_every: 500, grommet_inset: 25, ppi: 100 },
  'calendar-wall-a3': { kind: 'calendar', trim: [297, 420], bleed: 3, safe: 5, keep: 12, hanger: true, ppi: 300 },
  'calendar-wall-a4': { kind: 'calendar', trim: [210, 297], bleed: 3, safe: 5, keep: 12, hanger: true, ppi: 300 },
  'calendar-desk': { kind: 'calendar', trim: [210, 148], bleed: 3, safe: 5, keep: 10, hanger: false, ppi: 300 },
  'sticker': { kind: 'sticker', trim: [70, 70], bleed: 2, safe: 3, shape: 'rounded', radius: 3, ppi: 300 },
  'sticker-sheet': { kind: 'sheet', trim: [210, 297], item: [50, 50], gap: 6, margin: 10, bleed: 2, safe: 2, shape: 'rounded', radius: 3, ppi: 300 },
  'roll-label': { kind: 'sticker', trim: [100, 50], bleed: 2, safe: 2, shape: 'rounded', radius: 3, ppi: 300 },
  'door-hanger': { kind: 'hanger', trim: [100, 210], bleed: 3, safe: 5, hole: 34, hole_top: 40, radius: 3, ppi: 300 },
  'door-hanger-us': { kind: 'hanger', trim: [88.9, 279.4], bleed: 3.175, safe: 6.35, hole: 34, hole_top: 44, radius: 3.175, ppi: 300 },
  'table-tent-a6': { kind: 'tent', trim: [105, 296], bleed: 3, safe: 5, panels: 2, ppi: 300 },
  'table-tent-dl': { kind: 'tent', trim: [99, 420], bleed: 3, safe: 5, panels: 2, ppi: 300 },
  'cover-perfect-a5': { kind: 'cover', trim: [148, 210], bleed: 3, safe: 5, pages: 96, paper: 0.1, hinge: 6, ppi: 300 },
  'cover-perfect-a4': { kind: 'cover', trim: [210, 297], bleed: 3, safe: 5, pages: 96, paper: 0.1, hinge: 6, ppi: 300 }
};
// END PRODUCTS
var names = [], k0;
for (k0 in PRODUCTS) if (PRODUCTS.hasOwnProperty(k0)) names.push(k0);
if (!o.product || o.product === 'list') return { products: names, how: 'run_script {recipe: "print-product", args: [{product: name}]}; requirements: status {guide: "print-products"}' };
var base = PRODUCTS[o.product];
if (!base) throw new Error('No print product "' + o.product + '". Products: ' + names.join(', ') + '.');
var S = {}, key;
for (key in base) if (base.hasOwnProperty(key)) S[key] = base[key];
for (key in o) if (o.hasOwnProperty(key) && key !== 'product' && key !== 'w' && key !== 'h') S[key] = o[key];
if (o.w) S.trim = [o.w, S.trim[1]];
if (o.h) S.trim = [S.trim[0], o.h];

var doc = AIA.doc(), U = AIA.u(1);
function mm(v) { return AIA.mm(v) / U; } // mm -> session units
var W = S.trim[0], H = S.trim[1];
// perfect-bound cover: back + spine + front on one artboard; the spine from the page count and the paper
var spine = 0;
var oddPages = false;
if (S.kind === 'cover') {
  if (S.pages % 2) { oddPages = true; S.pages += 1; }
  spine = S.spine ? S.spine : Math.round(S.pages / 2 * S.paper * 100) / 100;
  W = 2 * S.trim[0] + spine;
}
// Illustrator's largest artboard is 5779 mm: bigger products are built at 1:10
var scale = (W > 5779 || H > 5779) ? 10 : 1;
function sm(v) { return mm(v / scale); }
var warnings = [];

// --- artboards: count and names per kind
var abNames = [];
if (S.kind === 'booklet') {
  var pages = S.pages || 8;
  if (pages % 4) { warnings.push(pages + ' pages is not a multiple of 4 (saddle stitch): rounded up to ' + (pages + 4 - pages % 4) + '.'); pages += 4 - pages % 4; }
  for (var pg = 1; pg <= pages; pg++) abNames.push(pg === 1 ? 'Page 1 (cover)' : (pg === pages ? 'Page ' + pg + ' (back cover)' : 'Page ' + pg));
  if (pages > 32) warnings.push(pages + ' pages: ask the printer about creep (inner pages shift outwards); keep text at least ' + (S.safe + 2) + ' mm from the outer edge.');
} else if (S.kind === 'fold') {
  abNames = ['Outside', 'Inside'];
  var sumO = 0, sumI = 0, pi;
  for (pi = 0; pi < S.outside.length; pi++) sumO += S.outside[pi];
  for (pi = 0; pi < S.inside.length; pi++) sumI += S.inside[pi];
  if (Math.abs(sumO - W) > 0.5 || Math.abs(sumI - W) > 0.5) warnings.push('Panels add up to ' + sumO + ' / ' + sumI + ' mm, the sheet is ' + W + ' mm wide: give outside and inside panel widths (mm) that add up to the width.');
}
else if (S.kind === 'calendar') {
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  if (S.cover !== false) abNames.push('Cover');
  for (var mo = 0; mo < (S.months || 12); mo++) abNames.push(MONTHS[mo % 12]);
} else if (S.kind === 'cover') {
  abNames = ['Cover (back, spine, front)'];
  if (oddPages) warnings.push('Pages come in pairs (a leaf has two): rounded up to ' + S.pages + '.');
  if (!S.spine) warnings.push('Spine ' + spine + ' mm from ' + S.pages + ' pages at ' + S.paper + ' mm a leaf: ask the printer for the exact spine width (paper and glue) and pass it as spine.');
  if (spine < 5) warnings.push('A ' + spine + ' mm spine is too thin for text: keep the spine plain, or saddle stitch under ~48 pages.');
} else if (S.kind === 'hanger') abNames = ['Front', 'Back'];
else if (S.kind === 'tent') abNames = ['Outside'];
else if (S.kind === 'flat' && S.sides === 2) abNames = ['Front', 'Back'];
else abNames = [o.product];

var cols = S.kind === 'booklet' ? 4 : (S.kind === 'calendar' ? 4 : 2);
var r0 = doc.artboards[0].artboardRect, wPt = AIA.mm(W / scale), hPt = AIA.mm(H / scale), gap = AIA.mm(o.gap_mm === undefined ? 20 : o.gap_mm);
if (doc.artboards.length > abNames.length) warnings.push('The document has ' + doc.artboards.length + ' artboards; ' + o.product + ' uses ' + abNames.length + ': the others are left as they are.');
for (var a = 0; a < abNames.length; a++) {
  var cx = r0[0] + (a % cols) * (wPt + gap), cy = r0[1] - Math.floor(a / cols) * (hPt + gap);
  var rect = [cx, cy, cx + wPt, cy - hPt];
  if (a < doc.artboards.length) doc.artboards[a].artboardRect = rect; else doc.artboards.add(rect);
  doc.artboards[a].name = abNames[a];
}

// --- layers: guides (non-printing, locked at the end) and the die line
function guideLayer() {
  var L = AIA.fresh('Print guides');
  L.printable = false;
  return L;
}
var G = guideLayer();
var SAFE = 'cmyk(100,0,0,0)', BLEED = 'cmyk(0,100,100,0)', FOLD = 'cmyk(0,100,0,0)', ZONE = 'cmyk(0,50,100,0)';
function dashed(x, y, w, h, color, name) {
  return AIA.rect(x, y, w, h, { parent: G, stroke: color, sw: 0.5, dash: [4, 2], name: name });
}
function hline(y, x1, x2, color, name) { return AIA.line(x1, y, x2, y, { parent: G, stroke: color, sw: 0.5, dash: [6, 3], name: name }); }
function vline(x, y1, y2, color, name) { return AIA.line(x, y1, x, y2, { parent: G, stroke: color, sw: 0.5, dash: [6, 3], name: name }); }

var cutCount = 0, CUT = null, cutLayer = null;
function cutContour() {
  if (CUT) return CUT;
  var sp = AIA.namedSpot(doc, 'CutContour');
  sp.colorType = ColorModel.SPOT; sp.color = AIA.color('cmyk(0,100,0,0)');
  CUT = new SpotColor(); CUT.spot = sp; CUT.tint = 100;
  cutLayer = AIA.fresh('CutContour');
  cutLayer.printable = true;
  return CUT;
}
function cutShape(x, y, w, h, shape, radius, name) {
  var c = cutContour(), p, pt = AIA.P(x, y), it;
  if (shape === 'circle' || shape === 'ellipse') it = cutLayer.pathItems.ellipse(pt[1], pt[0], AIA.u(w), AIA.u(h));
  else if (shape === 'rounded') it = cutLayer.pathItems.roundedRectangle(pt[1], pt[0], AIA.u(w), AIA.u(h), AIA.mm(radius / scale), AIA.mm(radius / scale));
  else it = cutLayer.pathItems.rectangle(pt[1], pt[0], AIA.u(w), AIA.u(h));
  it.filled = false; it.stroked = true; it.strokeColor = c; it.strokeWidth = 0.25; it.strokeOverprint = true; it.name = name || 'CutContour';
  AIA.track(it); cutCount++;
  return it;
}

var b = sm(S.bleed || 0), s = sm(S.safe || 0), w = sm(W), h = sm(H);
for (a = 0; a < abNames.length; a++) {
  AIA.at(a, function () {
    if (S.kind !== 'sheet' && b > 0) dashed(-b, -b, w + 2 * b, h + 2 * b, BLEED, 'Bleed ' + S.bleed + ' mm');
    if (S.kind === 'booklet') {
      // page 1 is a right-hand page: odd pages have the spine on the left
      var gut = sm(S.gutter || S.safe), left = (a % 2 === 0);
      dashed(left ? gut : s, s, w - s - gut, h - 2 * s, SAFE, 'Safe area (gutter ' + (S.gutter || S.safe) + ' mm at the spine)');
      vline(left ? 0 : w, -b, h + b, FOLD, 'Spine');
    } else if (S.kind === 'fold') {
      var panels = a === 0 ? S.outside : S.inside, x = 0;
      for (var q = 0; q < panels.length; q++) {
        var pw = sm(panels[q]);
        dashed(x + s, s, pw - 2 * s, h - 2 * s, SAFE, 'Safe area panel ' + (q + 1) + ' (' + panels[q] + ' mm)');
        if (q < panels.length - 1) vline(x + pw, -b, h + b, FOLD, 'Fold');
        x += pw;
      }
    } else if (S.kind === 'calendar') {
      var keep = sm(S.keep);
      dashed(0, 0, w, keep, ZONE, 'Wire-O zone ' + S.keep + ' mm (keep clear)');
      dashed(s, keep + s, w - 2 * s, h - keep - 2 * s, SAFE, 'Safe area');
      if (S.hanger) dashed(w / 2 - sm(15), 0, sm(30), sm(6), FOLD, 'Hanger cut-out 30 x 6 mm (ask the printer)');
    } else if (S.kind === 'rollup') {
      dashed(0, h - sm(S.hidden), w, sm(S.hidden), ZONE, 'Hidden in the base ' + S.hidden + ' mm');
      dashed(s, sm(S.top), w - 2 * s, h - sm(S.top) - sm(S.hidden), SAFE, 'Safe area (sides ' + S.safe + ' mm, top rail ' + S.top + ' mm)');
    } else if (S.kind === 'banner') {
      dashed(s, s, w - 2 * s, h - 2 * s, SAFE, 'Safe area ' + S.safe + ' mm (hem and grommets)');
      var ins = sm(S.grommet_inset), d = sm(12), nx = Math.ceil((W - 2 * S.grommet_inset) / S.grommet_every) + 1, ny = Math.ceil((H - 2 * S.grommet_inset) / S.grommet_every) + 1;
      var gx, gy, i;
      for (i = 0; i < nx; i++) {
        gx = ins + (w - 2 * ins) * i / (nx - 1);
        AIA.ellipse(gx - d / 2, ins - d / 2, d, d, { parent: G, stroke: FOLD, sw: 0.5, name: 'Grommet' });
        AIA.ellipse(gx - d / 2, h - ins - d / 2, d, d, { parent: G, stroke: FOLD, sw: 0.5, name: 'Grommet' });
      }
      for (i = 1; i < ny - 1; i++) {
        gy = ins + (h - 2 * ins) * i / (ny - 1);
        AIA.ellipse(ins - d / 2, gy - d / 2, d, d, { parent: G, stroke: FOLD, sw: 0.5, name: 'Grommet' });
        AIA.ellipse(w - ins - d / 2, gy - d / 2, d, d, { parent: G, stroke: FOLD, sw: 0.5, name: 'Grommet' });
      }
    } else if (S.kind === 'cover') {
      var pgw = sm(S.trim[0]), sp = sm(spine), hg = sm(S.hinge || 0);
      vline(pgw, -b, h + b, FOLD, 'Spine (back side)');
      vline(pgw + sp, -b, h + b, FOLD, 'Spine (front side)');
      dashed(s, s, pgw - s - hg, h - 2 * s, SAFE, 'Safe area back cover');
      dashed(pgw + sp + hg, s, pgw - s - hg, h - 2 * s, SAFE, 'Safe area front cover');
      if (hg > 0) { dashed(pgw - hg, 0, hg, h, ZONE, 'Hinge ' + S.hinge + ' mm (glue score, no text)'); dashed(pgw + sp, 0, hg, h, ZONE, 'Hinge ' + S.hinge + ' mm (glue score, no text)'); }
      if (spine >= 5) dashed(pgw + sm(1), s, sp - sm(2), h - 2 * s, SAFE, 'Safe area spine (1 mm in from each fold)');
    } else if (S.kind === 'hanger') {
      var hd = sm(S.hole), hy = sm(S.hole_top);
      cutShape(0, 0, w, h, 'rounded', S.radius || 0, 'CutContour');
      cutShape(w / 2 - hd / 2, hy - hd / 2, hd, hd, 'circle', 0, 'CutContour hole');
      dashed(s, hy + hd / 2 + s, w - 2 * s, h - hy - hd / 2 - 2 * s, SAFE, 'Safe area (below the hole)');
      dashed(w / 2 - hd / 2 - s, hy - hd / 2 - s, hd + 2 * s, hd + 2 * s, ZONE, 'Keep clear around the hole');
    } else if (S.kind === 'tent') {
      var ph = h / S.panels;
      for (var tp = 0; tp < S.panels; tp++) {
        dashed(s, tp * ph + s, w - 2 * s, ph - 2 * s, SAFE, 'Safe area panel ' + (tp + 1) + (tp === 0 ? ' (upside down: rotate its art 180)' : ''));
        if (tp > 0) hline(tp * ph, -b, w + b, FOLD, 'Fold');
      }
    } else if (S.kind === 'sticker') {
      if (S.shape === 'contour') {
        if (!o.art) throw new Error('shape "contour" needs art: a ref of the sticker art as one path or compound path (unite a copy first with path_ops).');
        var off = AIA.cmd.path_ops({ op: 'offset', refs: o.art, distance: mm(S.offset === undefined ? 2 : S.offset), keep_original: true, joins: 'round' });
        if (!off.count) throw new Error('The offset of the art made no path.');
        var cut = AIA.lastList[0];
        cutContour(); cut.move(cutLayer, ElementPlacement.PLACEATBEGINNING);
        cut.filled = false; cut.stroked = true; cut.strokeColor = CUT; cut.strokeWidth = 0.25; cut.strokeOverprint = true; cut.name = 'CutContour'; cutCount++;
        warnings.push('Contour cut ' + (S.offset === undefined ? 2 : S.offset) + ' mm outside the art: extend the background ' + S.bleed + ' mm past the cut line (bleed).');
      } else {
        cutShape(0, 0, w, h, S.shape, S.radius || 0, 'CutContour');
        dashed(s, s, w - 2 * s, h - 2 * s, SAFE, 'Safe area');
      }
    } else if (S.kind === 'sheet') {
      var iw = S.item[0], ih = S.item[1], m = S.margin, gp = S.gap;
      if (gp < 2 * S.bleed) warnings.push('gap ' + gp + ' mm is less than twice the bleed (' + 2 * S.bleed + ' mm): neighbouring stickers\' bleed overlaps.');
      var nc = Math.floor((W - 2 * m + gp) / (iw + gp)), nr = Math.floor((H - 2 * m + gp) / (ih + gp));
      if (nc < 1 || nr < 1) throw new Error('A ' + iw + ' x ' + ih + ' mm sticker does not fit a ' + W + ' x ' + H + ' mm sheet with ' + m + ' mm margins.');
      var ox = (W - nc * iw - (nc - 1) * gp) / 2, oy = (H - nr * ih - (nr - 1) * gp) / 2;
      dashed(sm(m), sm(m), w - 2 * sm(m), h - 2 * sm(m), ZONE, 'Sheet margin ' + m + ' mm (printer grip, no stickers)');
      for (var rr = 0; rr < nr; rr++) for (var cc = 0; cc < nc; cc++) {
        var sx = ox + cc * (iw + gp), sy = oy + rr * (ih + gp);
        cutShape(sm(sx), sm(sy), sm(iw), sm(ih), S.shape, S.radius || 0, 'CutContour ' + (rr * nc + cc + 1));
        dashed(sm(sx - S.bleed), sm(sy - S.bleed), sm(iw + 2 * S.bleed), sm(ih + 2 * S.bleed), BLEED, 'Bleed');
        dashed(sm(sx + S.safe), sm(sy + S.safe), sm(iw - 2 * S.safe), sm(ih - 2 * S.safe), SAFE, 'Safe area');
      }
      S.stickers = nc * nr; S.grid = [nc, nr];
    } else {
      dashed(s, s, w - 2 * s, h - 2 * s, SAFE, 'Safe area ' + S.safe + ' mm');
    }
  });
}
G.locked = true;
// the art goes on a layer of its own, below the guides and the die line
var art = AIA.layer('Artwork');
art.zOrder(ZOrderMethod.SENDTOBACK);
doc.activeLayer = art;

for (var wi = 0; wi < warnings.length; wi++) AIA.warn(warnings[wi]);
if (scale > 1) AIA.warn('Larger than Illustrator\'s 5779 mm artboard: built at 1:' + scale + '. Images need ' + S.ppi * scale + ' ppi at this size; tell the printer the scale.');
var res = {
  product: o.product, artboards: abNames.length, trim_mm: S.trim, bleed_mm: S.bleed || 0, safe_mm: S.safe, scale: scale > 1 ? '1:' + scale : '1:1',
  layers: cutCount ? ['Artwork', 'CutContour', 'Print guides'] : ['Artwork', 'Print guides'],
  images_ppi: S.ppi,
  'export': (S.bleed ? 'documents save {export: [{format: "pdf", preset: "[PDF/X-4:2008]", path}]} with the document bleed ' + S.bleed + ' mm (set at documents new)' : 'PDF/X-4, no bleed')
};
if (cutCount) res.cut_paths = cutCount;
if (S.stickers) { res.stickers = S.stickers; res.grid = S.grid; }
if (S.kind === 'booklet') res.pages = abNames.length;
if (S.kind === 'fold') res.panels_mm = { outside: S.outside, inside: S.inside };
if (S.kind === 'cover') { res.spine_mm = spine; res.pages = S.pages; res.cover_mm = [W, H]; }
if (S.kind === 'tent') { res.panels = S.panels; res.note = 'The top panel reads upside down on the sheet: rotate its art 180 degrees.'; }
return res;
