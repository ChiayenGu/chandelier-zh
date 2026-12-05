// path_ops (phase 2). ES3. Pathfinder and friends have no DOM API: they run as menu commands on the selection.
// Verified on 29.1 (2026-11-22): Live Pathfinder works only on a GROUP, then 'expandStyle' bakes it;
// 'OffsetPath v22' is Object > Path > Outline Stroke; Offset Path = live effect "Adobe Offset Path" + expandStyle.
(function (A) {
  var PF = { unite: 'Add', minus_front: 'Subtract', minus_back: 'Minus Back', intersect: 'Intersect', exclude: 'Exclude',
    divide: 'Divide', trim: 'Trim', merge: 'Merge', crop: 'Crop' };
  var JOIN = { round: 0, bevel: 1, miter: 2 };

  function select(items) {
    var doc = A.doc();
    doc.selection = null;
    for (var i = 0; i < items.length; i++) items[i].selected = true;
    A.syncSelection(); // the menu commands below act on this selection (Windows)
  }
  function selected() {
    var s = A.doc().selection, out = [];
    if (!(s instanceof Array)) return out;
    for (var i = 0; i < s.length; i++) out.push(s[i]);
    return out;
  }
  // A group with one child is replaced by that child.
  function unwrap(it) {
    if (it.typename === 'GroupItem' && !it.clipped && it.pageItems.length === 1) {
      var k = it.pageItems[0];
      k.move(it, ElementPlacement.PLACEBEFORE);
      it.remove();
      return k;
    }
    return it;
  }
  function editable(items) {
    for (var i = 0; i < items.length; i++) if (items[i].locked || A.layerOf(items[i]).locked || items[i].hidden) throw new Error('Item ' + (items[i].name || items[i].uuid) + ' is locked or hidden.');
  }

  // -- trapping (quirk C36) ---------------------------------------------------------------------------------------
  var TRAPS = 'Traps';
  function overprints(it) {
    try {
      if (it.typename === 'PathItem') return it.filled && it.fillOverprint;
      if (it.typename === 'CompoundPathItem') return it.pathItems.length > 0 && it.pathItems[0].filled && it.pathItems[0].fillOverprint;
      if (it.typename === 'TextFrame') return it.textRanges.length > 0 && it.textRanges[0].characterAttributes.overprintFill;
    } catch (e) {}
    return false;
  }
  function gradientOrImage(it) {
    var t = it.typename;
    if (t === 'RasterItem' || t === 'PlacedItem' || t === 'MeshItem') return true;
    var p = t === 'CompoundPathItem' ? (it.pathItems.length ? it.pathItems[0] : null) : (t === 'PathItem' ? it : null);
    if (!p || !p.filled) return false;
    var ft = p.fillColor.typename;
    return ft === 'GradientColor' || ft === 'PatternColor';
  }
  // Runs Illustrator's Trap over the printing art in roots (items in any order; hidden items, hidden or non-printing
  // layers and the Traps layer are left out), on a copy on a scratch layer. Returns {traps (overprinting paths on the
  // scratch layer), bounds (of the art), sources (top-level items copied), leaves [{it, b, n}] (originals, top first),
  // skipped (gradients/images), done() (removes the scratch layer and restores the selection)}.
  A.trapRun = function (roots, o) {
    var doc = A.doc(), i, want = {}, any = false;
    for (i = 0; i < roots.length; i++) { try { want[roots[i].uuid] = true; any = true; } catch (e) {} }
    var keepSel = doc.selection, keepActive = doc.activeLayer;
    var tmp = doc.layers.add();
    tmp.name = 'Chandelier trap scratch';
    var g = tmp.groupItems.add(), sources = 0, bounds = null, leaves = [], order = 0, skipped = 0;
    function grow(b) { bounds = bounds ? [Math.min(bounds[0], b[0]), Math.max(bounds[1], b[1]), Math.max(bounds[2], b[2]), Math.min(bounds[3], b[3])] : [b[0], b[1], b[2], b[3]]; }
    function leavesOf(it) {
      if (it.typename === 'GroupItem') { for (var k = 0; k < it.pageItems.length; k++) if (!it.pageItems[k].hidden) leavesOf(it.pageItems[k]); return; }
      if (gradientOrImage(it)) skipped++;
      leaves.push({ it: it, b: it.geometricBounds, n: order++ });
    }
    function take(it) {
      if (it.hidden) return;
      var b = it.geometricBounds;
      grow(b);
      leavesOf(it);
      it.duplicate(g, ElementPlacement.PLACEATEND);
      sources++;
    }
    function items(c) {
      for (var k = 0; k < c.pageItems.length; k++) {
        var it = c.pageItems[k];
        if (want[it.uuid]) take(it);
        else if (it.typename === 'GroupItem' && !it.hidden) items(it);
      }
    }
    function layer(L) {
      if (!L.visible || !L.printable || L.name === TRAPS || L === tmp) return;
      // a layer named in roots (layer:X) gives all its items
      items(L);
      for (var k = 0; k < L.layers.length; k++) layer(L.layers[k]);
    }
    try {
      if (any) for (i = 0; i < doc.layers.length; i++) layer(doc.layers[i]);
      var traps = [];
      if (sources) {
        // the copy: no overprinting items (they don't knock out), strokes outlined (Trap only sees fill edges)
        var drop = [], stroked = [];
        A.walk(function (it) {
          if (overprints(it)) { drop.push(it); return; }
          if (it.typename === 'PathItem' && it.stroked && it.strokeWidth > 0 && !(it.parent && it.parent.typename === 'CompoundPathItem')) stroked.push(it);
        }, g);
        for (i = drop.length - 1; i >= 0; i--) { try { drop[i].remove(); } catch (e) {} }
        if (stroked.length) {
          doc.selection = null;
          for (i = 0; i < stroked.length; i++) stroked[i].selected = true;
          A.syncSelection();
          app.executeMenuCommand('OffsetPath v22');
        }
        var data = 'I Command 12 R TrapThickness ' + o.width + ' R TrapTint ' + (o.tint === undefined ? 0.4 : o.tint) + (o.reverse ? ' B TrapReverse 1' : '') + ' ';
        if (g.pageItems.length) {
          g.applyEffect('<LiveEffect name="Adobe Pathfinder"><Dict data="' + data + '"/></LiveEffect>');
          doc.selection = null; g.selected = true; A.syncSelection();
          app.executeMenuCommand('expandStyle');
          A.walk(function (it) { if ((it.typename === 'PathItem' || it.typename === 'CompoundPathItem') && overprints(it)) traps.push(it); }, tmp);
          // a trap nested in a compound path is reported as the compound path
          var seen = [], uniq = [];
          for (i = 0; i < traps.length; i++) {
            var t = traps[i];
            if (t.typename === 'PathItem' && t.parent.typename === 'CompoundPathItem') t = t.parent;
            var dup = false;
            for (var q = 0; q < seen.length; q++) if (seen[q] === t) { dup = true; break; }
            if (!dup) { seen.push(t); uniq.push(t); }
          }
          traps = uniq;
        }
      }
    } catch (e) {
      try { tmp.remove(); } catch (e2) {}
      try { doc.activeLayer = keepActive; } catch (e3) {}
      throw e;
    }
    return { traps: traps, bounds: bounds || [0, 0, 0, 0], sources: sources, leaves: leaves, skipped: skipped,
      done: function () {
        try { tmp.remove(); } catch (e) {}
        try { doc.activeLayer = keepActive; } catch (e) {}
        try { doc.selection = keepSel && keepSel.length ? keepSel : null; } catch (e) { try { doc.selection = null; } catch (e2) {} }
      } };
  };
  A.TRAPS = TRAPS;

  A.cmd.path_ops = function (a) {
    var op = a.op, items = A.refs(a.refs), out = [], i, res;
    if (!items.length) throw new Error('No items for ' + A.json(a.refs) + '.');
    editable(items);
    if (PF[op]) {
      if (items.length < 2 && !(items.length === 1 && items[0].typename === 'GroupItem')) throw new Error(op + ' needs at least 2 items (or one group).');
      var g = items.length === 1 ? items[0] : A.groupOf(items);
      select([g]);
      app.executeMenuCommand('Live Pathfinder ' + PF[op]);
      app.executeMenuCommand('expandStyle');
      res = selected();
      for (i = 0; i < res.length; i++) out.push(unwrap(res[i]));
    } else if (op === 'outline_stroke') {
      select(items);
      app.executeMenuCommand('OffsetPath v22');
      out = selected();
    } else if (op === 'offset') {
      if (a.distance === undefined) throw new Error('offset needs distance (session units; negative = inwards).');
      var xml = '<LiveEffect name="Adobe Offset Path"><Dict data="R mlim ' + (a.miter_limit || 4) + ' R ofst ' + A.u(a.distance) +
        ' I jntp ' + JOIN[a.joins || 'miter'] + ' "/></LiveEffect>';
      var src = [];
      for (i = 0; i < items.length; i++) src.push(a.keep_original ? A.track(items[i].duplicate()) : items[i]);
      for (i = 0; i < src.length; i++) src[i].applyEffect(xml);
      select(src);
      app.executeMenuCommand('expandStyle');
      res = selected();
      for (i = 0; i < res.length; i++) out.push(unwrap(res[i]));
    } else if (op === 'expand') {
      select(items);
      app.executeMenuCommand('expandStyle');
      out = selected();
    } else if (op === 'trace') {
      // Image Trace (0.2.1): placed or embedded images -> expanded vector art (a group per image), the image removed
      for (i = 0; i < items.length; i++) {
        var im = items[i], tt = im.typename;
        if (tt !== 'PlacedItem' && tt !== 'RasterItem') throw new Error('Item ' + (im.name || im.uuid) + ' is a ' + A.kindOf(tt) + ': trace works on placed or embedded images.');
      }
      for (i = 0; i < items.length; i++) {
        var nmT = items[i].name, tr = items[i].trace();
        if (a.preset) { try { tr.tracing.tracingOptions.loadFromPreset(a.preset); } catch (e) { tr.remove(); throw new Error('No Image Trace preset "' + a.preset + '" (e.g. "[Default]", "[High Fidelity Photo]", "[Black and White Logo]", "[Silhouettes]"; names follow the UI language).'); } }
        app.redraw(); // the trace finishes before it can be expanded
        var g = tr.tracing.expandTracing();
        if (nmT) g.name = nmT;
        A.track(g);
        out.push(g);
      }
    } else if (op === 'trap') {
      // Illustrator's Trap on a copy (quirk C36): bands only where colours meet, spread or choke by lightness; process
      // bridges, overprinting items, white and paper get none. Earlier traps of this scope are replaced.
      var tw0 = a.distance === undefined ? 0.25 : A.u(a.distance);
      var run = A.trapRun(items, { width: tw0, tint: a.tint });
      var TL = A.findLayer(TRAPS), keepActive = A.doc().activeLayer;
      if (!TL) { TL = A.doc().layers.add(); TL.name = TRAPS; }
      TL.locked = false; TL.visible = true; TL.printable = true;
      try { TL.zOrder(ZOrderMethod.BRINGTOFRONT); } catch (e) {}
      var removed = 0;
      for (i = TL.pageItems.length - 1; i >= 0; i--) {
        var old = TL.pageItems[i];
        if (A.intersects(old.geometricBounds, run.bounds)) { try { old.locked = false; } catch (e) {} old.remove(); removed++; }
      }
      for (i = 0; i < run.traps.length; i++) {
        var tp = run.traps[i];
        tp.move(TL, ElementPlacement.PLACEATEND);
        tp.name = 'trap';
        out.push(A.track(tp));
      }
      run.done();
      try { if (keepActive !== TL) A.doc().activeLayer = keepActive; } catch (e) {}
      A.doc().selection = null;
      if (removed) A.warn(removed + ' earlier trap(s) in this area replaced.');
      if (run.skipped) A.warn(run.skipped + ' item(s) with a gradient, pattern or image get no trap from Illustrator: trap_stroke them, or leave it to the printer.');
      if (!out.length) A.warn('No traps needed: no abutting colours without a common ink (or they overprint).');
      return out.length ? A.outList(out) : { count: 0, items: [] };
    } else if (op === 'black') {
      // 100 K text <= 24 pt and 100 K strokes overprint (no white halo when plates shift); items lying inside a
      // rich-black shape below them get a keep-away: a 100 K copy with a 2 x width stroke right under them, so only
      // K reaches their edge (C, M, Y held back by "width")
      var kw = a.distance === undefined ? 0.25 : A.u(a.distance), nOp = 0, nKeep = 0, nRep = 0;
      var all = [], rich = [], n0 = 0;
      // (keep-aways from an earlier run are left out: a re-run removes and remakes them)
      function addAll(it) { if (it.name !== 'keep-away') all.push({ it: it, n: n0++ }); }
      for (i = 0; i < items.length; i++) { addAll(items[i]); if (items[i].typename === 'GroupItem') A.walk(addAll, items[i]); }
      var kinds = [];
      for (i = 0; i < all.length; i++) {
        var it = all[i].it, t = it.typename, p0 = t === 'CompoundPathItem' ? (it.pathItems.length ? it.pathItems[0] : null) : (t === 'PathItem' ? it : null);
        if (p0 && p0.filled && A.blackKind(p0.fillColor) === 'rich') rich.push({ b: it.geometricBounds, n: all[i].n });
        if (t === 'TextFrame') {
          var tr = it.textRanges, done0 = false;
          for (var c = 0; c < tr.length; c++) {
            var ca = tr[c].characterAttributes;
            if (A.blackKind(ca.fillColor) === 'pure' && ca.size <= 24 && !ca.overprintFill) { ca.overprintFill = true; done0 = true; }
            if (ca.strokeWeight > 0 && A.blackKind(ca.strokeColor) === 'pure' && !ca.overprintStroke) { ca.overprintStroke = true; done0 = true; }
          }
          if (done0) { nOp++; out.push(it); }
        } else if (p0 && p0.stroked && p0.strokeWidth > 0 && A.blackKind(p0.strokeColor) === 'pure' && !p0.strokeOverprint) {
          var ps0 = t === 'CompoundPathItem' ? it.pathItems : [p0];
          for (c = 0; c < ps0.length; c++) ps0[c].strokeOverprint = true;
          nOp++; out.push(it);
        }
      }
      // keep-away: a non-black text or filled shape wholly inside a rich-black shape that lies below it
      function inside(o, b) { return o[0] <= b[0] + 0.01 && o[1] >= b[1] - 0.01 && o[2] >= b[2] - 0.01 && o[3] <= b[3] + 0.01; }
      if (rich.length) for (i = 0; i < all.length; i++) {
        var e = all[i], et = e.it.typename, eb = e.it.geometricBounds, col = null;
        if (et === 'TextFrame') { try { col = e.it.textRanges[0].characterAttributes.fillColor; } catch (x) {} }
        else if (et === 'PathItem' || et === 'CompoundPathItem') { var pp = et === 'PathItem' ? e.it : (e.it.pathItems.length ? e.it.pathItems[0] : null); if (pp && pp.filled) col = pp.fillColor; }
        if (!col || A.blackKind(col)) continue;
        var under = false;
        // walk order runs top to bottom, so "below" = a later n
        for (var r = 0; r < rich.length && !under; r++) under = rich[r].n > e.n && inside(rich[r].b, eb);
        if (!under) continue;
        // a re-run replaces the keep-away it made before (same parent, about the same bounds)
        var sib = e.it.parent.pageItems;
        for (var q = sib.length - 1; q >= 0; q--) {
          var sb = sib[q].geometricBounds;
          if (sib[q].name === 'keep-away' && Math.abs(sb[0] - eb[0]) <= 3 && Math.abs(sb[1] - eb[1]) <= 3 && Math.abs(sb[2] - eb[2]) <= 3 && Math.abs(sb[3] - eb[3]) <= 3) { sib[q].remove(); nRep++; }
        }
        var ka = e.it.duplicate(e.it, ElementPlacement.PLACEAFTER), K = A.color('cmyk(0,0,0,100)');
        ka.name = 'keep-away';
        if (et === 'TextFrame') { var kr = ka.textRange.characterAttributes; kr.fillColor = K; kr.strokeColor = K; kr.strokeWeight = 2 * kw; kr.overprintFill = false; kr.overprintStroke = false; }
        else { var kps = et === 'CompoundPathItem' ? ka.pathItems : [ka]; for (c = 0; c < kps.length; c++) { kps[c].fillColor = K; kps[c].stroked = true; kps[c].strokeColor = K; kps[c].strokeWidth = 2 * kw; kps[c].strokeJoin = StrokeJoin.ROUNDENDJOIN; kps[c].fillOverprint = false; kps[c].strokeOverprint = false; } }
        out.push(A.track(ka));
        nKeep++;
      }
      if (!nOp && !nKeep) A.warn('Nothing to change: no 100 K text <= 24 pt or strokes knocking out, no light items inside rich black.');
      else A.warn(nOp + ' item(s) set to overprint black, ' + nKeep + ' keep-away(s) under items in rich black' + (nRep ? ' (' + nRep + ' earlier replaced)' : '') + '.');
      return out.length ? A.outList(out) : { count: 0, items: [] };
    } else if (op === 'trap_stroke') {
      // manual spread (0.4): an overprinting stroke in the item's own fill colour; the stroke is centred on the path, so
      // 2 x width puts "width" outside, into the colour below. Trap the lighter colour into the darker one.
      var tw = 2 * (a.distance === undefined ? 0.25 : A.u(a.distance)), skipped = 0;
      for (i = 0; i < items.length; i++) {
        var ps = A.paintables(items[i]);
        for (var q = 0; q < ps.length; q++) {
          var p = ps[q];
          if (p.typename === 'TextFrame') {
            var ch = p.textRanges;
            for (var c = 0; c < ch.length; c++) { var ca = ch[c].characterAttributes; ca.strokeColor = ca.fillColor; ca.strokeWeight = tw; ca.overprintStroke = true; }
          } else if (!p.filled || p.stroked || p.fillColor.typename === 'GradientColor' || p.fillColor.typename === 'PatternColor') skipped++;
          else { p.stroked = true; p.strokeColor = p.fillColor; p.strokeWidth = tw; p.strokeOverprint = true; p.strokeJoin = StrokeJoin.ROUNDENDJOIN; }
        }
        out.push(items[i]);
      }
      if (skipped) A.warn(skipped + ' path(s) not trapped: no fill, a gradient or pattern fill, or already stroked.');
      return A.outList(out); // the same items, changed: not tracked as created (a batch rollback must not delete them)
    } else if (op === 'outline_text') {
      var frames = [];
      for (i = 0; i < items.length; i++) {
        if (items[i].typename === 'TextFrame') frames.push(items[i]);
        else if (items[i].typename === 'GroupItem') A.walk(function (it) { if (it.typename === 'TextFrame') frames.push(it); }, items[i]);
      }
      if (!frames.length) throw new Error('No text frames in ' + A.json(a.refs) + '.');
      for (i = 0; i < frames.length; i++) {
        var nm = frames[i].name, o = frames[i].createOutline();
        if (nm) o.name = nm;
        out.push(o);
      }
    } else throw new Error('Unknown op "' + op + '".');
    if (a.name && out.length === 1) out[0].name = a.name;
    for (i = 0; i < out.length; i++) A.track(out[i]);
    return A.outList(out);
  };
})($.global.AIA);
