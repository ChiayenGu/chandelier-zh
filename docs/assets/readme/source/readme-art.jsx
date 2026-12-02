// README art: "How it works" diagram and the speed chart, light + dark (brand colours, Montserrat, outlined).
// Run with run_script {file} in a new 1280 x 620 px RGB document. Re-runnable: layer emptied, artboards found by name.
// Numbers: README "Why" table = docs/research/benchmarks.md (2026-11-22, Illustrator 29.1, Apple M1).
var doc = AIA.doc();
var SEMI = 'Montserrat SemiBold', MED = 'Montserrat Medium';
var THEMES = {
  light: { bg: '#F6F3EC', card: '#FFFFFF', line: '#8A9BB8', ink: '#0F1B2D', soft: '#4A5A75', pill: '#EEF1F6',
    amber: '#F2A93B', amberText: '#94600F', runtime: '#FCEBCB', page: '#FFFFFF' },
  dark: { bg: '#0B1422', card: '#13213A', line: '#8A9BB8', ink: '#F6F3EC', soft: '#B7C3D6', pill: '#1C2E4D',
    amber: '#F2A93B', amberText: '#F2A93B', runtime: '#2A2414', page: '#1A2B48' }
};

function board(name, x, y, w, h) {
  var k = -1, i;
  for (i = 0; i < doc.artboards.length; i++) if (doc.artboards[i].name === name) k = i;
  if (k < 0) {
    if (doc.artboards.length === 1 && !doc.artboards[0].name.match(/ (light|dark)$/)) k = 0; // the new document's first, any language
    else { var r0 = doc.artboards[0].artboardRect; doc.artboards.add([r0[0], r0[1], r0[0] + 10, r0[1] - 10]); k = doc.artboards.length - 1; }
    doc.artboards[k].name = name;
  }
  var r = AIA.at(0, function () { var p0 = AIA.P(x, y), p1 = AIA.P(x + w, y + h); return [p0[0], p0[1], p1[0], p1[1]]; });
  doc.artboards[k].artboardRect = r;
  return k;
}
function rrect(g, x, y, w, h, r, fill, stroke, sw, name) {
  var p = AIA.P(x, y), it = g.pathItems.roundedRectangle(p[1], p[0], w, h, r, r);
  it.filled = !!fill; if (fill) it.fillColor = AIA.color(fill);
  it.stroked = !!stroke; if (stroke) { it.strokeColor = AIA.color(stroke); it.strokeWidth = sw || 1.5; }
  if (name) it.name = name;
  return it;
}
function txt(g, s, x, y, font, size, color, align, name) {
  return AIA.text(s, { x: x, y: y, font: font, size: size, color: color, align: align || 'left', parent: g, name: name || s });
}
function sq(g, x, y, s, color, name) { return AIA.rect(x - s / 2, y - s / 2, s, s, { parent: g, fill: color, name: name || 'Anchor' }); }
// arrowhead: tip at (x, y), pointing along angle a (degrees, 0 = right, 90 = down)
function head(g, x, y, a, color) {
  var r = a * Math.PI / 180, L = 13, W = 7, bx = x - L * Math.cos(r), by = y - L * Math.sin(r);
  return AIA.path([[x, y], [bx - W * Math.sin(r), by + W * Math.cos(r)], [bx + W * Math.sin(r), by - W * Math.cos(r)]],
    { parent: g, closed: true, fill: color, name: 'Arrowhead' });
}
function curve(g, pts, hs, color, sw, name) {
  var P = g.pathItems.add(), a = [], i;
  for (i = 0; i < pts.length; i++) a.push(AIA.P(pts[i][0], pts[i][1]));
  P.setEntirePath(a);
  for (i = 0; i < pts.length; i++) {
    P.pathPoints[i].leftDirection = AIA.P(pts[i][0] + hs[i][0], pts[i][1] + hs[i][1]);
    P.pathPoints[i].rightDirection = AIA.P(pts[i][0] + hs[i][2], pts[i][1] + hs[i][3]);
  }
  P.filled = false; P.stroked = true; P.strokeColor = AIA.color(color); P.strokeWidth = sw; P.name = name;
  return P;
}
// a two-way link between boxes: line with heads at both ends
function link(g, x1, x2, y, T) {
  AIA.line(x1 + 4, y, x2 - 4, y, { parent: g, stroke: T.ink, sw: 2.5, name: 'Link' });
  head(g, x2, y, 0, T.ink); head(g, x1, y, 180, T.ink);
}
function box(g, x, w, title, sub, pills, T, accent) {
  rrect(g, x, 140, w, 320, 18, T.card, accent ? T.amber : T.line, accent ? 3 : 1.5, title + ' box');
  txt(g, title, x + 24, 188, SEMI, 24, T.ink);
  txt(g, sub, x + 24, 216, MED, 15, T.soft);
  for (var i = 0; i < pills.length; i++) {
    rrect(g, x + 24, 238 + 42 * i, w - 48, 34, 17, T.pill, null, 0, 'Pill');
    txt(g, pills[i], x + 40, 238 + 42 * i + 23, MED, 15, T.ink);
  }
}

function howItWorks(name, ox, oy, theme) {
  var T = THEMES[theme], k = board(name, ox, oy, 1280, 620), g;
  AIA.at(k, function () {
    g = AIA.group(name, L);
    rrect(g, 0, 0, 1280, 620, 28, T.bg, null, 0, 'Background');
    txt(g, 'How a call travels', 40, 66, SEMI, 30, T.ink);
    txt(g, 'one persistent connection  ·  ~5 ms per call instead of ~330 ms', 40, 100, MED, 18, T.amberText, 'left', 'Proof');
    box(g, 40, 210, 'AI agent', 'any MCP client', ['Claude Code', 'Claude Desktop', 'Cursor', 'Codex'], T);
    box(g, 300, 320, 'Chandelier server', 'Node.js  ·  chandelier-mcp',
      ['36 tools  ·  batch of 1 000 steps', 'scene: image → vectors', 'preview  ·  differences', 'preflight  ·  PDF/X-4 export', 'run_script  ·  recipes'], T, true);
    box(g, 670, 210, 'Bridge', 'one open process', ['macOS  ·  JXA', 'Windows  ·  COM', 'Panel  ·  socket'], T);
    // Illustrator box: a page with a path being drawn, and the runtime loaded into it
    rrect(g, 930, 140, 310, 320, 18, T.card, T.line, 1.5, 'Illustrator box');
    txt(g, 'Adobe Illustrator', 954, 188, SEMI, 24, T.ink);
    txt(g, '2025 or later  ·  macOS  ·  Windows', 954, 216, MED, 15, T.soft);
    var pg = AIA.rect(954, 238, 262, 112, { parent: g, fill: T.page, stroke: T.line, sw: 1.5, name: 'Your document' });
    var pts = [[978, 322], [1042, 270], [1122, 314], [1192, 262]], hs = [[0, 0, 30, -26], [-36, 0, 36, 0], [-36, 0, 36, 0], [-30, 20, 0, 0]];
    curve(g, pts, hs, T.ink, 3, 'Path being drawn');
    for (var i = 1; i < 3; i++) {
      var a = pts[i], h1 = [a[0] + hs[i][0], a[1] + hs[i][1]], h2 = [a[0] + hs[i][2], a[1] + hs[i][3]];
      AIA.line(h1[0], h1[1], h2[0], h2[1], { parent: g, stroke: T.line, sw: 1.5, name: 'Handle line' });
      AIA.ellipse(h1[0] - 4, h1[1] - 4, 8, 8, { parent: g, fill: T.line, name: 'Handle' });
      AIA.ellipse(h2[0] - 4, h2[1] - 4, 8, 8, { parent: g, fill: T.line, name: 'Handle' });
    }
    for (i = 0; i < pts.length; i++) sq(g, pts[i][0], pts[i][1], (i === 1 || i === 2) ? 12 : 9, (i === 1 || i === 2) ? T.amber : T.ink);
    rrect(g, 954, 366, 262, 72, 14, T.runtime, T.amber, 1.5, 'Runtime');
    txt(g, 'AIA runtime', 972, 396, SEMI, 17, T.ink);
    txt(g, 'ExtendScript, loaded once', 972, 422, MED, 14, T.soft);
    // calls go right, replies come back
    link(g, 250, 300, 300, T); link(g, 620, 670, 300, T); link(g, 880, 930, 300, T);
    txt(g, 'MCP', 275, 288, SEMI, 13, T.soft, 'center');
    // what comes back to the agent: a drawn path with anchors
    var back = [[1085, 460], [615, 540], [145, 474]], bh = [[0, 0, 0, 52], [260, 0, -260, 0], [0, 40, 0, 0]]; // ends at the arrowhead's base
    curve(g, back, bh, T.amber, 3, 'Back to the agent');
    head(g, 145, 462, -90, T.amber);
    sq(g, 615, 540, 12, T.amber); sq(g, 1085, 462, 9, T.amber);
    txt(g, 'back to the agent: previews  ·  differences from a reference  ·  preflight results', 640, 590, MED, 16, T.amberText, 'center', 'Return label');
  });
  return k;
}

function speed(name, ox, oy, theme) {
  var T = THEMES[theme], k = board(name, ox, oy, 1280, 440), g;
  var panels = [
    { title: 'Overhead per call', unit: ' ms', v: [150, 330, 5], fmt: function (v) { return String(v); } },
    { title: 'Design from an image', unit: ' min', v: [2.5, 5.0, 1.2], fmt: function (v) { return v.toFixed(1); } },
    { title: '12-page calendar', unit: ' min', v: [2.7, 21.4, 2.0], fmt: function (v) { return v.toFixed(1); } }
  ];
  var names = ['ExtendScript files', 'ie3 MCP', 'Chandelier'];
  AIA.at(k, function () {
    g = AIA.group(name, L);
    rrect(g, 0, 0, 1280, 440, 28, T.bg, null, 0, 'Background');
    txt(g, 'Faster than the alternatives', 40, 66, SEMI, 30, T.ink);
    txt(g, 'fresh Claude agents, the same jobs  ·  shorter is better', 40, 100, MED, 18, T.amberText, 'left', 'Subtitle');
    for (var p = 0; p < panels.length; p++) {
      var P = panels[p], x = 40 + p * 410, max = 0, i;
      for (i = 0; i < 3; i++) if (P.v[i] > max) max = P.v[i];
      rrect(g, x, 130, 380, 250, 18, T.card, T.line, 1.5, P.title + ' card');
      txt(g, P.title, x + 24, 168, SEMI, 19, T.ink);
      for (i = 0; i < 3; i++) {
        var y = 200 + i * 58, me = i === 2, w = Math.max(6, 250 * P.v[i] / max);
        txt(g, names[i], x + 24, y, me ? SEMI : MED, 14, me ? T.ink : T.soft);
        rrect(g, x + 24, y + 8, w, 22, 6, me ? T.amber : T.line, null, 0, 'Bar ' + names[i]);
        txt(g, P.fmt(P.v[i]) + P.unit, x + 24 + w + 10, y + 25, me ? SEMI : MED, 15, me ? T.ink : T.soft, 'left', 'Value');
      }
    }
    txt(g, 'Illustrator 29.1, Apple M1, 2026-11-22  ·  every Chandelier file scored 9–10 of 10 on the quality checklist',
      40, 414, MED, 13, T.soft, 'left', 'Footnote');
  });
  return k;
}

var L = AIA.fresh('README art');
var out = {
  how_light: howItWorks('How it works light', 0, 0, 'light'),
  how_dark: howItWorks('How it works dark', 1400, 0, 'dark'),
  speed_light: speed('Speed light', 0, 700, 'light'),
  speed_dark: speed('Speed dark', 1400, 700, 'dark')
};
// outline every text, so the SVGs need no fonts
var tfs = [], t;
for (t = 0; t < doc.textFrames.length; t++) if (doc.textFrames[t].layer === L) tfs.push(doc.textFrames[t]); // layer.textFrames skips grouped text
for (t = 0; t < tfs.length; t++) tfs[t].createOutline();
return out;
