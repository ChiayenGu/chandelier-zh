// preflight (phase 3). ES3. One walk over the document; hidden and non-printing content is skipped and counted
// (quirk A3); only real spot inks count as spot colours, global process swatches don't (A2); live text is a single
// info line, never a flood (A4); categories can be ignored.
(function (A) {
  var SEV = { missing_font: 'error', broken_link: 'error', rgb_in_cmyk: 'error', overset_text: 'error', white_overprint: 'error',
    registration_color: 'warning', low_res: 'warning', empty_text: 'warning', default_text: 'warning', off_artboard: 'warning',
    small_text: 'warning', variable_font: 'warning', hairline: 'warning', no_bleed: 'warning', low_contrast: 'warning', off_token: 'warning',
    trap: 'warning', black_knockout: 'warning', rich_black: 'warning', ink_limit: 'warning', special_plate: 'warning', reversed: 'warning', unsafe: 'warning', tint: 'warning', multi_ink: 'warning', spot_duplicate: 'warning', barcode: 'warning',
    spot_color: 'info', overprint: 'info', transparency: 'info', live_text: 'info', empty_group: 'info' };
  var RASTER_EXT = /\.(png|jpe?g|tiff?|psd|gif|bmp|webp)$/i;

  function nonPrinting(it) {
    var p = it, n = 0;
    while (p && n++ < 60) {
      if (p.typename === 'Layer') { if (!p.visible || !p.printable) return true; }
      else if (p.typename === 'Document') return false;
      else { try { if (p.hidden) return true; } catch (e) {} }
      p = p.parent;
    }
    return false;
  }
  function isWhite(c) {
    if (!c) return false;
    if (c.typename === 'CMYKColor') return c.cyan === 0 && c.magenta === 0 && c.yellow === 0 && c.black === 0;
    if (c.typename === 'GrayColor') return c.gray === 0;
    if (c.typename === 'RGBColor') return c.red === 255 && c.green === 255 && c.blue === 255;
    if (c.typename === 'SpotColor') { try { return c.tint === 0 || (c.spot.colorType !== ColorModel.SPOT && isWhite(c.spot.color)); } catch (e) { return false; } }
    return false;
  }

  // sRGB 0..255 of a colour (CMYK and spot inks approximated), or null for gradients/patterns
  function rgbOf(c) {
    if (!c) return null;
    var t = c.typename;
    if (t === 'RGBColor') return [c.red, c.green, c.blue];
    if (t === 'GrayColor') { var g = 255 * (1 - c.gray / 100); return [g, g, g]; }
    if (t === 'CMYKColor') { var k = 1 - c.black / 100; return [255 * (1 - c.cyan / 100) * k, 255 * (1 - c.magenta / 100) * k, 255 * (1 - c.yellow / 100) * k]; }
    if (t === 'SpotColor') {
      var b = null; try { b = rgbOf(c.spot.color); } catch (e) {}
      if (!b) return null;
      var f = c.tint / 100; return [255 - (255 - b[0]) * f, 255 - (255 - b[1]) * f, 255 - (255 - b[2]) * f];
    }
    return null;
  }
  function lum(rgb) {
    function ch(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(rgb[0]) + 0.7152 * ch(rgb[1]) + 0.0722 * ch(rgb[2]);
  }
  // pure process black (100 K, no C/M/Y) and rich black (K >= 80 plus >= 30 % C+M+Y), for CMYK and gray
  function blackKind(c) {
    if (!c) return null;
    if (c.typename === 'GrayColor') return c.gray >= 99.5 ? 'pure' : null;
    if (c.typename === 'SpotColor') { try { if (c.spot.colorType !== ColorModel.SPOT && c.tint === 100) return blackKind(c.spot.color); } catch (e) {} return null; }
    if (c.typename !== 'CMYKColor') return null;
    if (c.black >= 99.5 && c.cyan + c.magenta + c.yellow < 0.5) return 'pure';
    if (c.black >= 80 && c.cyan + c.magenta + c.yellow >= 30) return 'rich';
    return null;
  }
  A.blackKind = blackKind;
  // total ink (C+M+Y+K, %) of a process colour; a global process swatch counts at its tint; gradients: the highest
  // stop; spot inks and RGB: null (their own plate / converted at export)
  function tac(c) {
    if (!c) return null;
    var t = c.typename;
    if (t === 'CMYKColor') return c.cyan + c.magenta + c.yellow + c.black;
    if (t === 'GrayColor') return c.gray;
    if (t === 'SpotColor') { try { if (c.spot.colorType === ColorModel.PROCESS) { var v = tac(c.spot.color); return v === null ? null : v * c.tint / 100; } } catch (e) {} return null; }
    if (t === 'GradientColor') { var m = null; try { var st = c.gradient.gradientStops; for (var k = 0; k < st.length; k++) { var s = tac(st[k].color); if (s !== null && (m === null || s > m)) m = s; } } catch (e) {} return m; }
    return null;
  }
  A.tac = tac;
  // tints that don't print as drawn: any ink above 0 and below lo % drops out; a single ink (or spot tint) above hi %
  // and below 100 prints solid. Returns a reason or null
  function tintIssue(c, lo, hi) {
    if (!c) return null;
    var t = c.typename, v, k;
    if (t === 'SpotColor') {
      try { if (c.spot.colorType === ColorModel.REGISTRATION) return null; } catch (e) {}
      if (c.tint > 0 && c.tint < lo) return 'tint ' + Math.round(c.tint * 10) / 10 + ' % < ' + lo + ' %: drops out';
      if (hi < 100 && c.tint > hi && c.tint < 100) return 'tint ' + Math.round(c.tint * 10) / 10 + ' % > ' + hi + ' %: prints solid';
      return null;
    }
    var inks = t === 'CMYKColor' ? [['C', c.cyan], ['M', c.magenta], ['Y', c.yellow], ['K', c.black]] : (t === 'GrayColor' ? [['K', c.gray]] : null);
    if (!inks) return null;
    var used = [];
    for (k = 0; k < inks.length; k++) if (inks[k][1] > 0.05) used.push(inks[k]);
    for (k = 0; k < used.length; k++) { v = used[k][1]; if (v < lo) return used[k][0] + ' ' + Math.round(v * 10) / 10 + ' % < ' + lo + ' %: drops out'; }
    if (used.length === 1 && hi < 100 && used[0][1] > hi && used[0][1] < 99.95) return used[0][0] + ' ' + Math.round(used[0][1] * 10) / 10 + ' % > ' + hi + ' %: prints solid';
    return null;
  }
  A.tintIssue = tintIssue;
  // process inks used (>= 5 %) and a grey built from C+M+Y without K (shifts colour on press)
  function inkCount(c) {
    if (!c) return 0;
    if (c.typename === 'CMYKColor') return (c.cyan >= 5 ? 1 : 0) + (c.magenta >= 5 ? 1 : 0) + (c.yellow >= 5 ? 1 : 0) + (c.black >= 5 ? 1 : 0);
    if (c.typename === 'SpotColor') { try { if (c.spot.colorType === ColorModel.PROCESS) return inkCount(c.spot.color); } catch (e) {} }
    return 0;
  }
  function cmyGrey(c) {
    if (!c || c.typename !== 'CMYKColor' || c.black > 0.5) return false;
    var lo = Math.min(c.cyan, c.magenta, c.yellow), hi = Math.max(c.cyan, c.magenta, c.yellow);
    return lo >= 10 && hi - lo <= 10;
  }
  A.inkCount = inkCount; A.cmyGrey = cmyGrey;
  A.codeKind = function (name) { var m = /^(barcode|qr)([\s_-]|$)/i.exec(String(name || '')); return m ? m[1].toLowerCase() : null; };
  // a bar colour a scanner can't rely on: several inks (registration), or light / warm under red light; null = fine
  A.codeInk = function (c) {
    if (!c) return null;
    var t = c.typename;
    if (t === 'SpotColor') { try { c = c.spot.color; t = c.typename; } catch (e) { return null; } }
    if (t === 'CMYKColor') {
      if (inkCount(c) > 1 && !(c.black >= 95 && c.cyan + c.magenta + c.yellow < 15)) return 'bars in ' + inkCount(c) + ' inks (use K 100 or one dark spot)';
      if (c.black < 60 && c.cyan < 60) return 'bars light or warm (scanners read with red light: use K, dark blue or green)';
      return null;
    }
    if (t === 'RGBColor') return c.red > 120 ? 'bars light or warm (scanners read with red light)' : null;
    if (t === 'GrayColor') return c.gray < 60 ? 'bars too light' : null;
    return null;
  };
  // one physical ink under two spot names ("PANTONE 185 C" / "PANTONE 185 CV" / "pms185c") makes two plates
  A.spotKey = function (name) {
    return String(name).toLowerCase().replace(/[\s_-]+/g, '').replace(/^(pantone|pms)/, '')
      .replace(/(c|cv|cvc|cvu|cp|u|up|m|tcx|tpx|tpg)$/, '');
  };
  // finishing / special plates by swatch or layer name: die lines (cut, crease, score, perforation) and other plates
  // (white ink, varnish, spot UV, foil, emboss); the printer's RIP finds them by spot name, so each must be a spot,
  // 100 %, set to overprint (or it knocks a line out of the art), and die lines strokes only
  var PLATE = /^(cut[ _-]?contour|thru[ _-]?cut|kiss[ _-]?cut|die[ _-]?(line|cut)?|cut(ting)?([ _-]?line)?|crease|creasing|score|perf(oration)?|white([ _-]?ink)?|varnish|spot[ _-]?uv|uv[ _-]?(varnish|lack)?|foil|emboss|deboss|lack)\b/i;
  var DIE = /^(cut|thru|kiss|die|crease|score|perf)/i;
  var PLATE_LAYER = /(die|cut[ _-]?contour|dieline|crease|score|perf|varnish|spot[ _-]?uv|foil|emboss|white ink)/i;
  A.plateKind = function (name) { var n = String(name || '').replace(/^\s+/, ''); return PLATE.test(n) ? (DIE.test(n) ? 'die' : 'plate') : null; };
  function contains(o, i) { return o[0] <= i[0] + 0.01 && o[1] >= i[1] - 0.01 && o[2] >= i[2] - 0.01 && o[3] <= i[3] + 0.01; }
  A.contrastRatio = function (c1, c2) { var a = lum(c1), b = lum(c2); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };

  A.cmd.preflight = function (a) {
    var doc = A.doc(), cmyk = doc.documentColorSpace === DocumentColorSpace.CMYK, i;
    var ignore = {}, max = a.max_items || 20, minDpi = a.min_dpi || 300, minText = a.min_text_pt === undefined ? 5 : a.min_text_pt;
    var hair = a.hairline_pt === undefined ? 0.25 : a.hairline_pt;
    if (a.ignore) for (i = 0; i < a.ignore.length; i++) ignore[a.ignore[i]] = true;
    var linked = [], checks = {}, skipped = 0, plates = { C: 0, M: 0, Y: 0, K: 0 }, spotsUsed = {}, edgeItems = 0, live = 0;
    // contrast (RGB documents): items in walk order = top to bottom; texts and opaque filled shapes under them
    var lim = a.limits || {}, inkMax = lim.ink === undefined ? 300 : lim.ink; // total ink; 0 = off
    // reversed: light text (< revPt) or strokes (< revLine) on a ground of >= 100 % ink fill in and fringe
    var revPt = lim.reversed === undefined ? 7 : lim.reversed, revLine = lim.reversed_line === undefined ? 0.3 : lim.reversed_line;
    // unsafe: text and items named logo / qr / barcode outside the safe area or across a fold ("Print guides" layer of
    // the print-product recipe), else closer than limits.safe (session units, default 3 mm) to the trim
    var tints = lim.tints || [3, 95], tintLo = tints[0], tintHi = tints[1], doTint = !ignore.tint && (tintLo > 0 || tintHi < 100);
    var safeM = lim.safe === undefined ? 3 * 72 / 25.4 : A.u(lim.safe), keepIn = [];
    var doRev = cmyk && !ignore.reversed && (revPt > 0 || revLine > 0), lights = [], solids = [];
    var codes = [], blacks = [], inked = [], doBlack = cmyk && !(ignore.black_knockout && ignore.rich_black);
    var order = 0, texts = [], grounds = [], doContrast = (!cmyk || a.contrast === true) && a.contrast !== false && !ignore.low_contrast;
    // brand tokens (0.2.1): colours (swatch names or colour specs; tints of an allowed swatch pass), fonts, text sizes
    var tok = null, offs = [];
    if (a.tokens && !ignore.off_token) {
      tok = { swatch: {}, spec: {}, fonts: null, sizes: a.tokens.sizes || null, colors: !!a.tokens.colors };
      var tc0 = a.tokens.colors || [];
      for (i = 0; i < tc0.length; i++) {
        var ts = String(tc0[i]);
        if (/^swatch:/.test(ts)) tok.swatch[ts.slice(7).replace(/@\d+$/, '')] = true;
        else { try { tok.spec[A.colorStr(A.color(ts))] = true; } catch (e) { tok.spec[ts] = true; } }
      }
      if (a.tokens.fonts) {
        tok.fonts = {};
        for (i = 0; i < a.tokens.fonts.length; i++) { var tf = a.tokens.fonts[i]; try { tf = A.font(tf).name; } catch (e) {} tok.fonts[tf] = true; }
      }
    }
    function colorOk(c) {
      var s = A.colorStr(c);
      if (!s || s === 'none') return true;
      if (/^swatch:/.test(s)) {
        if (tok.swatch[s.slice(7).replace(/@\d+$/, '')]) return true;
        try { if (tok.spec[A.colorStr(c.spot.color)]) return true; } catch (e) {}
        return false;
      }
      return !!tok.spec[s];
    }
    function off(what) { for (var q = 0; q < offs.length; q++) if (offs[q] === what) return; offs.push(what); }
    // transparency is one line per layer + blend + opacity with a count, not one per item (bug #17: 645 shade lines)
    var tgroups = {};
    function hit(cat, it, detail) {
      if (ignore[cat]) return;
      var c = checks[cat];
      if (!c) c = checks[cat] = { severity: SEV[cat], count: 0, items: [] };
      c.count++;
      if (cat === 'transparency') {
        var ly = ''; try { ly = A.layerOf(it).name; } catch (e) {}
        var key = ly + '|' + detail, tg = tgroups[key];
        if (tg) { tg.count++; return; }
        if (c.items.length >= max) return;
        tg = tgroups[key] = { layer: ly, detail: detail, count: 1 };
        try { tg.uuid = it.uuid; if (it.name) tg.name = it.name; } catch (e) {}
        c.items.push(tg);
        return;
      }
      if (c.items.length < max) {
        var o = {};
        if (it) { try { o.uuid = it.uuid; if (it.name) o.name = it.name; o.type = A.kindOf(it.typename); } catch (e) {} }
        if (detail !== undefined) o.detail = detail;
        c.items.push(o);
      }
    }
    var installed = {};
    function fontOk(name) {
      if (installed.hasOwnProperty(name)) return installed[name];
      var ok = true;
      try { app.textFonts.getByName(name); } catch (e) { ok = false; }
      installed[name] = ok;
      return ok;
    }
    // a variable-font instance: PDFs name it after the default instance (quirk B10), so say so before the export
    var variable = {};
    function fontVariable(f, name) {
      if (variable.hasOwnProperty(name)) return variable[name];
      var v = false;
      try { var av = f.axisVector; v = !!(av && av.length); } catch (e) {}
      variable[name] = v;
      return v;
    }
    function inks(c) {
      if (!c) return;
      var t = c.typename;
      if (t === 'CMYKColor') { if (c.cyan > 0) plates.C++; if (c.magenta > 0) plates.M++; if (c.yellow > 0) plates.Y++; if (c.black > 0) plates.K++; }
      else if (t === 'GrayColor') { if (c.gray > 0) plates.K++; }
      else if (t === 'SpotColor') {
        try {
          var ct = c.spot.colorType;
          if (ct === ColorModel.SPOT) spotsUsed[c.spot.name] = true;
          else if (ct === ColorModel.PROCESS) inks(c.spot.color);
          else { plates.C++; plates.M++; plates.Y++; plates.K++; }
        } catch (e) {}
      } else if (t === 'GradientColor') { try { var st = c.gradient.gradientStops; for (var k = 0; k < st.length; k++) inks(st[k].color); } catch (e) {} }
    }
    function plateCheck(it, c, isFill, op) {
      var role = isFill ? 'fill' : 'stroke', nm = null;
      if (c.typename === 'SpotColor') { try { nm = c.spot.name; } catch (e) {} }
      var kind = nm ? A.plateKind(nm) : null;
      if (kind) {
        var spot = false; try { spot = c.spot.colorType === ColorModel.SPOT; } catch (e) {}
        var why = [];
        if (!spot && !/^white/i.test(nm)) why.push('a process swatch, not a spot: it prints in CMYK');
        if (spot && c.tint < 99.5) why.push('tint ' + Math.round(c.tint) + ' %, not 100 %');
        if (spot && !op) why.push('knocks out: set the ' + role + ' to overprint');
        if (kind === 'die' && isFill) why.push('a die line is a stroke, not a fill');
        if (why.length) hit('special_plate', it, '"' + nm + '" ' + role + ': ' + why.join('; '));
        return;
      }
      // art on a die / varnish / foil layer in process colour
      var ly = ''; try { ly = A.layerOf(it).name; } catch (e) {}
      if (ly && PLATE_LAYER.test(ly) && c.typename !== 'SpotColor' && c.typename !== 'NoColor') hit('special_plate', it, role + ' ' + A.colorStr(c) + ' on layer "' + ly + '": use the printer\'s spot swatch (e.g. CutContour), overprinting');
    }
    function paint(it, p, isText) {
      // p: a PathItem, or a TextFrame's character attributes
      var fills = [], strokes = [];
      if (isText) { fills.push(p.fillColor); if (p.strokeWeight > 0) strokes.push(p.strokeColor); }
      else { if (p.filled) fills.push(p.fillColor); if (p.stroked) strokes.push(p.strokeColor); }
      var all = fills.concat(strokes), k;
      for (k = 0; k < all.length; k++) {
        var c = all[k];
        if (!c) continue;
        inks(c);
        if (tok && tok.colors && !colorOk(c)) off((k < fills.length ? 'fill ' : 'stroke ') + A.colorStr(c));
        if (cmyk && (c.typename === 'RGBColor' || c.typename === 'LabColor')) hit('rgb_in_cmyk', it, (k < fills.length ? 'fill ' : 'stroke ') + A.colorStr(c));
        if (c.typename === 'SpotColor') { try { if (c.spot.colorType === ColorModel.REGISTRATION) hit('registration_color', it, k < fills.length ? 'fill' : 'stroke'); } catch (e) {} }
        if (!ignore.special_plate) plateCheck(it, c, k < fills.length, isText ? (k < fills.length ? p.overprintFill : p.overprintStroke) : (k < fills.length ? p.fillOverprint : p.strokeOverprint));
        if (cmyk && !ignore.multi_ink && cmyGrey(c)) hit('multi_ink', it, (k < fills.length ? 'fill ' : 'stroke ') + A.colorStr(c) + ': grey from C+M+Y shifts colour on press; use K (gray(' + Math.round((c.cyan + c.magenta + c.yellow) / 3) + ') or so)');
        if (cmyk && doTint) { var ti = tintIssue(c, tintLo, tintHi); if (ti) hit('tint', it, (k < fills.length ? 'fill ' : 'stroke ') + A.colorStr(c) + ': ' + ti); }
        if (cmyk && inkMax && !ignore.ink_limit) { var tv = tac(c); if (tv !== null && tv > inkMax + 0.5) hit('ink_limit', it, (k < fills.length ? 'fill ' : 'stroke ') + A.colorStr(c) + ' = ' + Math.round(tv) + ' % > ' + inkMax + ' %'); }
      }
      var opFill = isText ? p.overprintFill : p.fillOverprint, opStroke = isText ? p.overprintStroke : p.strokeOverprint;
      if ((opFill && fills.length) || (opStroke && strokes.length)) {
        var white = (opFill && fills.length && isWhite(fills[0])) || (opStroke && strokes.length && isWhite(strokes[0]));
        if (white) hit('white_overprint', it, 'white set to overprint: it disappears in print');
        else hit('overprint', it, (opFill ? 'fill' : '') + (opFill && opStroke ? '+' : '') + (opStroke ? 'stroke' : ''));
      }
      if (!isText && p.stroked && p.strokeWidth > 0 && p.strokeWidth < hair) hit('hairline', it, p.strokeWidth + ' pt');
    }
    var abs = [];
    for (i = 0; i < doc.artboards.length; i++) abs.push(doc.artboards[i].artboardRect);
    function onSomeArtboard(b) { for (var k = 0; k < abs.length; k++) if (A.intersects(b, abs[k])) return true; return false; }
    function crossesEdge(b) {
      for (var k = 0; k < abs.length; k++) {
        var r = abs[k];
        if (!A.intersects(b, r)) continue;
        if (b[0] < r[0] - 0.01 || b[1] > r[1] + 0.01 || b[2] > r[2] + 0.01 || b[3] < r[3] - 0.01) return true;
      }
      return false;
    }

    // scope (bug #26): artboard = only items touching that artboard; refs = only those items and what is inside them
    var onlyAb = null;
    if (a.artboard !== undefined && a.artboard !== null) {
      if (a.artboard < 0 || a.artboard >= abs.length) throw new Error('Artboard ' + a.artboard + ' does not exist (document has ' + abs.length + ').');
      onlyAb = abs[a.artboard];
    }
    function visit(it) {
      order++;
      if (onlyAb) { var bb = null; try { bb = A.vb(it); } catch (e) {} if (bb && !A.intersects(bb, onlyAb)) return; }
      if (!a.include_non_printing && nonPrinting(it)) { skipped++; return; }
      offs = [];
      walkOne(it);
      if (offs.length) hit('off_token', it, offs.join('; '));
    }
    if (a.refs !== undefined && a.refs !== null) {
      var roots = A.refs(a.refs);
      if (!roots.length) throw new Error('No items for ' + A.json(a.refs) + '.');
      for (i = 0; i < roots.length; i++) { visit(roots[i]); if (roots[i].typename === 'GroupItem') A.walk(visit, roots[i]); }
    } else A.walk(visit);
    function walkOne(it) {
      var t = it.typename;
      if (doContrast && (t === 'PathItem' || t === 'CompoundPathItem')) {
        try {
          var pp = t === 'PathItem' ? it : it.pathItems[0];
          if (pp.filled && (t === 'CompoundPathItem' || pp.closed) && it.opacity >= 100) {
            var gc = rgbOf(pp.fillColor);
            if (gc) grounds.push({ n: order, b: it.geometricBounds, c: gc });
          }
        } catch (e) {}
      }
      try {
        if (it.parent.typename === 'Layer') {
          var vb = A.vb(it);
          if (!onSomeArtboard(vb)) hit('off_artboard', it);
          else if (crossesEdge(vb)) edgeItems++;
        }
      } catch (e) {}
      try { if (it.opacity < 100 || String(it.blendingMode) !== 'BlendModes.NORMAL') hit('transparency', it, 'opacity ' + it.opacity + ', ' + String(it.blendingMode).replace('BlendModes.', '').toLowerCase()); } catch (e) {}
      if (!ignore.barcode && t === 'GroupItem' && A.codeKind(it.name)) codes.push(it);
      // the print checks first: the if / else-if chain below must stay unbroken (0.8.4 bug: an "if" inserted in it made
      // placed and embedded images skip low_res, broken_link and rgb_in_cmyk in CMYK documents)
      if (!ignore.unsafe && ((t === 'TextFrame' && it.contents.length) || /logo|qr|barcode/i.test(it.name || ''))) keepIn.push(it);
      if ((doRev || (cmyk && !ignore.multi_ink)) && (t === 'PathItem' || t === 'CompoundPathItem')) revPath(it, t === 'PathItem' ? it : (it.pathItems.length ? it.pathItems[0] : null));
      if (doBlack && (t === 'PathItem' || t === 'CompoundPathItem')) blackPath(it, t === 'PathItem' ? it : (it.pathItems.length ? it.pathItems[0] : null));
      if (doBlack && (t === 'RasterItem' || t === 'PlacedItem')) inked.push({ n: order, b: it.geometricBounds });
      if (t === 'PathItem') paint(it, it, false);
      else if (t === 'CompoundPathItem') { if (it.pathItems.length) paint(it, it.pathItems[0], false); }
      else if (t === 'GroupItem') { if (!it.pageItems.length) hit('empty_group', it); }
      else if (t === 'TextFrame') {
        live++;
        if (!it.contents.length) { hit('empty_text', it); return; }
        if (A.overset(it)) hit('overset_text', it);
        var tr = it.textRanges, n = Math.min(tr.length, 50), fonts = {}, allDefault = true, small = null, k;
        for (k = 0; k < n; k++) {
          var ca = tr[k].characterAttributes, fname;
          try { fname = ca.textFont.name; } catch (e) { fname = '?'; }
          if (!fonts[fname]) { fonts[fname] = true; if (!fontOk(fname)) hit('missing_font', it, fname); else { try { if (fontVariable(ca.textFont, fname)) hit('variable_font', it, fname); } catch (e) {} } if (tok && tok.fonts && !tok.fonts[fname]) off('font ' + fname); }
          if (tok && tok.sizes) { var sok = false; for (var sq = 0; sq < tok.sizes.length; sq++) if (Math.abs(tok.sizes[sq] - ca.size) < 0.01) sok = true; if (!sok) off('size ' + (Math.round(ca.size * 100) / 100) + ' pt'); }
          if (!(ca.size === 12 && /^MyriadPro-Regular$/.test(fname))) allDefault = false;
          if (minText && ca.size < minText && (small === null || ca.size < small)) small = ca.size;
          if (k === 0 || k === n - 1) paint(it, ca, true);
          if (k === 0 && doRev && revPt > 0 && ca.size < revPt) { try { var lt = tac(ca.fillColor); if (lt !== null && lt <= 30) lights.push({ n: order, it: it, b: it.geometricBounds, ink: lt, what: 'text ' + (Math.round(ca.size * 10) / 10) + ' pt < ' + revPt + ' pt' }); } catch (e) {} }
          if (k === 0 && cmyk && !ignore.multi_ink && ca.size < 12) { try { var fc = ca.fillColor; if (inkCount(fc) >= 3 && blackKind(fc) !== 'rich' && !cmyGrey(fc)) hit('multi_ink', it, 'text ' + (Math.round(ca.size * 10) / 10) + ' pt in ' + inkCount(fc) + ' inks (' + A.colorStr(fc) + '): blurs if the plates shift; use 1-2 inks or a spot'); } catch (e) {} }
          if (k === 0 && doBlack) { try { var bk = blackKind(ca.fillColor); if (bk) blacks.push({ n: order, it: it, b: it.geometricBounds, kind: bk, op: ca.overprintFill, what: 'text ' + (Math.round(ca.size * 10) / 10) + ' pt', size: ca.size }); } catch (e) {} }
          if (k === 0 && doContrast) { try { var tc = rgbOf(ca.fillColor); if (tc) texts.push({ n: order, it: it, b: it.geometricBounds, c: tc, size: ca.size }); } catch (e) {} }
        }
        if (small !== null) hit('small_text', it, small + ' pt');
        if (allDefault && !it.name) hit('default_text', it, '12 pt Myriad Pro, unnamed: looks like a leftover of a failed text creation (A8)');
      } else if (t === 'PlacedItem') {
        var f = null;
        try { f = it.file; } catch (e) { f = null; }
        if (!f || !f.exists) { hit('broken_link', it, f ? f.fsName : 'file missing'); return; }
        if (RASTER_EXT.test(f.name)) { checkRes(it); linked.push({ uuid: it.uuid, name: it.name || undefined, path: f.fsName }); }
      } else if (t === 'RasterItem') {
        checkRes(it);
        // embedding converts RGB images to the document colour space, so this only catches older files
        try { if (cmyk && it.imageColorSpace === ImageColorSpace.RGB) hit('rgb_in_cmyk', it, 'RGB image'); } catch (e) {}
      }
    }
    // each text against the nearest opaque filled shape below it that covers it (none: white paper)
    if (doContrast && texts.length && texts.length * (grounds.length + 1) <= 2000000) {
      for (i = 0; i < texts.length; i++) {
        var tx = texts[i], bg = [255, 255, 255];
        for (var gi = 0; gi < grounds.length; gi++) {
          var gd = grounds[gi];
          if (gd.n > tx.n && contains(gd.b, tx.b)) { bg = gd.c; break; }
        }
        var ratio = A.contrastRatio(tx.c, bg), need = tx.size >= 18 ? 3 : 4.5;
        if (ratio < need) hit('low_contrast', tx.it, (Math.round(ratio * 100) / 100) + ':1 < ' + need + ':1 (WCAG AA)');
      }
    }
    // black_knockout: 100 K text <= 24 pt or strokes <= 2 pt that knock out of an inked object below (misregistration
    // shows a white halo: set them to overprint); rich_black: rich black on text < 12 pt or strokes < 1 pt (blurs)
    function revPath(it, p) {
      if (!p) return;
      try {
        if (doRev && p.filled && (it.typename === 'CompoundPathItem' || p.closed)) { var gt = tac(p.fillColor); if (gt !== null) solids.push({ n: order, b: it.geometricBounds, ink: gt }); }
        if (cmyk && !ignore.multi_ink && p.stroked && p.strokeWidth > 0 && p.strokeWidth < 1 && inkCount(p.strokeColor) >= 3 && blackKind(p.strokeColor) !== 'rich' && !cmyGrey(p.strokeColor)) hit('multi_ink', it, 'stroke ' + (Math.round(p.strokeWidth * 100) / 100) + ' pt in ' + inkCount(p.strokeColor) + ' inks: blurs if the plates shift');
        if (doRev && revLine > 0 && p.stroked && p.strokeWidth > 0 && p.strokeWidth < revLine) { var st = tac(p.strokeColor); if (st !== null && st <= 30) lights.push({ n: order, it: it, b: it.geometricBounds, ink: st, what: 'stroke ' + (Math.round(p.strokeWidth * 100) / 100) + ' pt < ' + revLine + ' pt' }); }
      } catch (e) {}
    }
    if (keepIn.length) safeCheck();
    for (i = 0; i < codes.length; i++) codeCheck(codes[i]);
    // barcodes and QR codes (groups named "barcode ..." / "qr ...", as the barcode recipe makes them): one dark ink that
    // reads under a scanner's red light, and a size scanners can resolve (module / magnification from the recipe's note)
    function codeCheck(g) {
      var bad = {}, why = [], k, mm = function (v) { return v * 25.4 / 72; };
      A.walk(function (it) {
        var t = it.typename, p = t === 'PathItem' ? it : (t === 'CompoundPathItem' && it.pathItems.length ? it.pathItems[0] : null);
        if (!p || !p.filled || it.name === 'quiet zone') return;
        var c = p.fillColor, w = A.codeInk(c);
        if (w) bad[w] = true;
      }, g);
      for (k in bad) why.push(k);
      var note = String(g.note || ''), qz = null, m;
      try { qz = g.pathItems.getByName('quiet zone'); } catch (e) {}
      var b = (qz || g).geometricBounds, wmm = mm(b[2] - b[0]);
      if ((m = /^qr v\d+ (\d+) modules/.exec(note))) {
        var mod = wmm / (+m[1] + (qz ? 8 : 0));
        if (mod < 0.33) why.push('module ' + (Math.round(mod * 100) / 100) + ' mm (min 0.33: make it at least ' + Math.ceil((+m[1] + 8) * 0.33) + ' mm wide)');
      } else if ((m = /^(ean13|upca) /.exec(note))) {
        var mag = wmm / (113 * 0.33);
        if (qz && mag < 0.795) why.push('magnification ' + (Math.round(mag * 100) / 100) + ' (min 0.8 = 29.83 mm wide incl. quiet zone)');
      }
      if (why.length) hit('barcode', g, why.join('; '));
    }
    function safeCheck() {
      var safes = [], folds = [], zones = [], GL = null;
      try { GL = A.findLayer('Print guides'); } catch (e) {}
      if (GL) A.walk(function (g) {
        var nm = g.name || '', b = g.geometricBounds;
        if (/^Safe area/.test(nm)) safes.push(b);
        else if (/^(Fold|Spine)/.test(nm)) folds.push({ b: b, nm: nm });
        else if (/^(Wire-O zone|Hidden in the base|Hinge|Hanger|Grommet)/.test(nm)) zones.push({ b: b, nm: nm.replace(/ \(.*$/, '') });
      }, GL);
      var tol = 0.5;
      function inside(o, i) { return o[0] - tol <= i[0] && o[1] + tol >= i[1] && o[2] + tol >= i[2] && o[3] - tol <= i[3]; }
      function label(it) { return it.typename === 'TextFrame' ? 'text "' + String(it.contents).replace(/[\r\n]+/g, ' ').slice(0, 24) + '"' : (it.name || A.kindOf(it.typename)); }
      for (var q = 0; q < keepIn.length; q++) {
        var it = keepIn[q], b = it.geometricBounds, why = null, k;
        for (k = 0; k < folds.length; k++) {
          var f = folds[k].b, vert = Math.abs(f[2] - f[0]) < 0.01;
          if (vert ? (b[0] < f[0] - tol && b[2] > f[0] + tol && b[3] < f[1] && b[1] > f[3]) : (b[3] < f[1] - tol && b[1] > f[1] + tol && b[0] < f[2] && b[2] > f[0])) { why = 'crosses the ' + folds[k].nm.toLowerCase(); break; }
        }
        if (why) { /* a fold says more */ } else if (safes.length) {
          var touch = false, ok = false;
          for (k = 0; k < safes.length; k++) if (A.intersects(safes[k], b)) { touch = true; if (inside(safes[k], b)) ok = true; }
          if (!ok) {
            // items wholly off every safe area on an artboard without one are not ours to judge (other pages)
            var onAb = false; for (k = 0; k < abs.length; k++) if (A.intersects(abs[k], b)) onAb = true;
            if (touch || onAb) why = touch ? 'crosses the safe area line' : 'outside the safe area';
          }
        } else if (safeM > 0) {
          for (k = 0; k < abs.length; k++) {
            var r = abs[k];
            if (!A.intersects(r, b)) continue;
            if (b[0] < r[0] + safeM - tol || b[1] > r[1] - safeM + tol || b[2] > r[2] - safeM + tol || b[3] < r[3] + safeM - tol) { why = 'closer than ' + (Math.round(safeM / 72 * 25.4 * 10) / 10) + ' mm to the trim'; break; }
          }
        }
        if (!why) for (k = 0; k < zones.length; k++) if (A.intersects(zones[k].b, b)) { why = 'in the ' + zones[k].nm + ' (keep clear)'; break; }
        if (why) hit('unsafe', it, label(it) + ' ' + why);
      }
    }
    if (doRev && lights.length && lights.length * (solids.length + 1) <= 2000000) {
      for (i = 0; i < lights.length; i++) {
        var lg = lights[i];
        // the nearest filled shape below that covers it (none: paper)
        for (var si = 0; si < solids.length; si++) {
          var sd = solids[si];
          if (sd.n > lg.n && contains(sd.b, lg.b)) { if (sd.ink >= 100 && sd.ink - lg.ink >= 70) hit('reversed', lg.it, 'light ' + lg.what + ' reversed out of ' + Math.round(sd.ink) + ' % ink: fills in and fringes; larger, bolder, or one ink'); break; }
        }
      }
    }
    function blackPath(it, p) {
      if (!p) return;
      try {
        if (p.filled) {
          var fk = blackKind(p.fillColor);
          if (fk !== 'pure' && !isWhite(p.fillColor)) inked.push({ n: order, b: it.geometricBounds }); // 100 K under 100 K: one plate
        }
        if (p.stroked && p.strokeWidth > 0) {
          var sk = blackKind(p.strokeColor);
          if (sk) blacks.push({ n: order, it: it, b: it.geometricBounds, kind: sk, op: p.strokeOverprint, what: 'stroke ' + p.strokeWidth + ' pt', stroke: p.strokeWidth });
        }
      } catch (e) {}
    }
    if (doBlack && blacks.length && blacks.length * (inked.length + 1) <= 2000000) {
      for (i = 0; i < blacks.length; i++) {
        var bl = blacks[i];
        if (bl.kind === 'rich') { if ((bl.size !== undefined && bl.size < 12) || (bl.stroke !== undefined && bl.stroke < 1)) hit('rich_black', bl.it, bl.what + ' in rich black: blurs if the plates shift; use 100 K'); continue; }
        if (bl.op || (bl.size !== undefined && bl.size > 24) || (bl.stroke !== undefined && bl.stroke > 2)) continue;
        for (var ii = 0; ii < inked.length; ii++) if (inked[ii].n > bl.n && A.intersects(inked[ii].b, bl.b)) { hit('black_knockout', bl.it, bl.what + ' 100 K knocks out of colour: set it to overprint'); break; }
      }
    }
    // trap (trap:true): edges Illustrator's Trap would trap, not covered by the "Traps" layer (runs Trap on a copy)
    if (a.trap && cmyk && !ignore.trap && A.trapRun) trapCheck();
    function trapCheck() {
      var roots = [];
      if (a.refs !== undefined && a.refs !== null) roots = A.refs(a.refs);
      else {
        var tl = A.topLevel(doc);
        for (var k = 0; k < tl.length; k++) { if (onlyAb) { var b0 = null; try { b0 = A.vb(tl[k]); } catch (e) {} if (!b0 || !A.intersects(b0, onlyAb)) continue; } roots.push(tl[k]); }
      }
      if (!roots.length) return;
      var w = a.trap === true ? 0.25 : A.u(a.trap);
      var run = A.trapRun(roots, { width: w });
      try {
        var have = [], TL = A.findLayer(A.TRAPS);
        if (TL) A.walk(function (it) { if (it.typename === 'PathItem' || it.typename === 'CompoundPathItem') have.push(it.geometricBounds); }, TL);
        // a band counts as trapped when it lies within a band on the Traps layer (+/- tol: widths differ, and a thin
        // part of a letter can get one merged band at one width and two at another)
        var tol = w + 1.5, pairs = {}, keys = [];
        for (var t = 0; t < run.traps.length; t++) {
          var tb = run.traps[t].geometricBounds, covered = false;
          for (var h = 0; h < have.length && !covered; h++) covered = have[h][0] - tol <= tb[0] && have[h][1] + tol >= tb[1] && have[h][2] + tol >= tb[2] && have[h][3] - tol <= tb[3];
          if (covered) continue;
          // the edge belongs to the topmost original under the band; the band outside it = spread, inside = choke.
          // One line per pair of items (a word gives a band per letter)
          var up = null, lo = null;
          for (var l = 0; l < run.leaves.length; l++) {
            var lf = run.leaves[l];
            if (!A.intersects(lf.b, tb)) continue;
            if (!up) up = lf; else { lo = lf; break; }
          }
          var dir = up && contains(up.b, tb) ? 'choke' : 'spread';
          var key = (up ? up.n : '-') + '|' + (lo ? lo.n : '-') + '|' + dir, pr = pairs[key];
          if (!pr) {
            var col = ''; try { var tp = run.traps[t].typename === 'CompoundPathItem' ? run.traps[t].pathItems[0] : run.traps[t]; col = A.colorStr(tp.fillColor); } catch (e) {}
            pr = pairs[key] = { up: up, lo: lo, dir: dir, col: col, n: 0 };
            keys.push(key);
          }
          pr.n++;
        }
        for (var kk = 0; kk < keys.length; kk++) {
          var q = pairs[keys[kk]];
          var other = q.lo ? (q.lo.it.name || A.kindOf(q.lo.it.typename)) + ' ' + q.lo.it.uuid : 'the art below';
          hit('trap', q.up ? q.up.it : null, q.dir + ' against ' + other + ' (' + q.n + ' band' + (q.n > 1 ? 's' : '') + ', trap ' + q.col + ')');
        }
        if (run.skipped && !ignore.trap) checks.trap_note = { severity: 'info', count: run.skipped, items: [], note: run.skipped + ' gradient/pattern/image item(s): Illustrator Trap leaves them out (path_ops trap_stroke, or the printer traps)' };
      } finally { run.done(); }
    }
    function checkRes(it) {
      try {
        var m = it.matrix, sx = Math.sqrt(m.mValueA * m.mValueA + m.mValueB * m.mValueB), sy = Math.sqrt(m.mValueC * m.mValueC + m.mValueD * m.mValueD);
        if (sx > 0 && sy > 0) { var ppi = Math.round(Math.min(72 / sx, 72 / sy)); if (ppi < minDpi) hit('low_res', it, ppi + ' ppi < ' + minDpi); }
      } catch (e) {}
    }
    // spot inks: defined ones, used or not (only ColorModel.SPOT; registration and global process excluded: A2/B5)
    var spotList = [], spotKeys = {}, spotOrder = [];
    for (i = 0; i < doc.spots.length; i++) {
      try {
        var sp = doc.spots[i];
        if (sp.colorType !== ColorModel.SPOT) continue;
        spotList.push(sp.name);
        hit('spot_color', null, sp.name + (spotsUsed[sp.name] ? ' (used)' : ' (defined, not used)'));
        var sk = A.spotKey(sp.name);
        if (sk && !/^(cutcontour|white|varnish)/.test(sk)) { if (!spotKeys[sk]) { spotKeys[sk] = []; spotOrder.push(sk); } spotKeys[sk].push(sp.name + (spotsUsed[sp.name] ? '' : ' (not used)')); }
      } catch (e) {}
    }
    if (!ignore.spot_duplicate) for (i = 0; i < spotOrder.length; i++) if (spotKeys[spotOrder[i]].length > 1) hit('spot_duplicate', null, spotKeys[spotOrder[i]].join(' / ') + ': one ink, ' + spotKeys[spotOrder[i]].length + ' plates; merge them (swatches recolor) and remove the extra');
    if (live && !ignore.live_text) { checks.live_text = { severity: 'info', count: live, items: [], note: 'live (not outlined) text frames: fine for editable templates; outline them if the print shop needs it' }; }
    var summary = { errors: 0, warnings: 0, info: 0 };
    for (var key in checks) if (checks.hasOwnProperty(key)) {
      var sv = checks[key].severity;
      if (sv === 'error') summary.errors += checks[key].count; else if (sv === 'warning') summary.warnings += checks[key].count; else summary.info += checks[key].count;
    }
    var usedPlates = [];
    if (plates.C) usedPlates.push('Cyan'); if (plates.M) usedPlates.push('Magenta'); if (plates.Y) usedPlates.push('Yellow'); if (plates.K) usedPlates.push('Black');
    var us = []; for (var s in spotsUsed) if (spotsUsed.hasOwnProperty(s)) us.push(s);
    return { ok: summary.errors === 0, summary: summary, color_space: cmyk ? 'CMYK' : 'RGB', skipped_non_printing: skipped,
      inks: { process: usedPlates, spot: us, spot_defined: spotList }, edge_items: edgeItems, checks: checks, linked: cmyk ? linked : [], max: max,
      bleed: A.metaGet ? A.metaGet('bleed', doc) : null, profile: (function () { try { return doc.colorProfileName; } catch (e) { return null; } })(), path: (function () { try { return String(doc.path) !== '' ? doc.fullName.fsName : null; } catch (e) { return null; } })(), saved: doc.saved };
  };
})($.global.AIA);
