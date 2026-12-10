// Chandelier panel UI glue: starts panel-core.js with Illustrator's evalScript, forwards CSXS host events as "look
// now" pokes, and shows connection state and recent events. Browser + Node (mixed context, see CSXS/manifest.xml).
/* global window, document */
(function () {
  'use strict';
  var cep = window.__adobe_cep__;
  var req = (typeof require === 'function') ? require : (window.cep_node && window.cep_node.require);
  var $ = function (id) { return document.getElementById(id); };
  var clients = 0; // connected agents (the chat's Send button needs one)

  // Follow Illustrator's own skin: the panel reads the host's appSkinInfo (panel background, highlight, base font
  // size) into CSS variables, and again on the theme-changed host event. Dark or light is decided from the
  // background's luminance; every other colour is derived from the background so the panel always matches.
  function mix(r, g, b, tr, tg, tb, f) { // colour f of the way from (r,g,b) to (tr,tg,tb)
    return 'rgb(' + Math.round(r + (tr - r) * f) + ',' + Math.round(g + (tg - g) * f) + ',' + Math.round(b + (tb - b) * f) + ')';
  }
  function applyTheme() {
    try {
      var skin = (JSON.parse(cep.getHostEnvironment()) || {}).appSkinInfo || {};
      var c = ((skin.panelBackgroundColorSRGB || skin.panelBackgroundColor || {}).color) || {};
      var r = Math.round(c.red), g = Math.round(c.green), b = Math.round(c.blue);
      if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return;
      var dark = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
      var hi = (skin.systemHighlightColor && skin.systemHighlightColor.color) || null;
      var accent = hi && isFinite(hi.red) ? 'rgb(' + Math.round(hi.red) + ',' + Math.round(hi.green) + ',' + Math.round(hi.blue) + ')' : '#2d6fd3';
      var fg = dark ? '#e6e6e6' : '#1d1d1d';
      var root = document.documentElement.style;
      root.setProperty('--bg', 'rgb(' + r + ',' + g + ',' + b + ')');
      root.setProperty('--fg', fg);
      root.setProperty('--muted', dark ? mix(r, g, b, 255, 255, 255, 0.55) : mix(r, g, b, 0, 0, 0, 0.55));
      root.setProperty('--faint', dark ? mix(r, g, b, 255, 255, 255, 0.75) : mix(r, g, b, 0, 0, 0, 0.75));
      root.setProperty('--border', dark ? mix(r, g, b, 255, 255, 255, 0.18) : mix(r, g, b, 0, 0, 0, 0.22));
      root.setProperty('--line', dark ? mix(r, g, b, 255, 255, 255, 0.09) : mix(r, g, b, 0, 0, 0, 0.10));
      root.setProperty('--input-bg', dark ? mix(r, g, b, 0, 0, 0, 0.28) : mix(r, g, b, 255, 255, 255, 0.55));
      root.setProperty('--input-border', dark ? mix(r, g, b, 255, 255, 255, 0.28) : mix(r, g, b, 0, 0, 0, 0.30));
      root.setProperty('--accent', accent);
      root.setProperty('--accent-fg', '#ffffff');
      root.setProperty('--me', dark ? '#8cc8ff' : '#0b5cad');
      root.setProperty('--agent', dark ? '#9fe0b5' : '#187a3c');
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      if (skin.baseFontSize) document.body.style.fontSize = skin.baseFontSize + 'px';
    } catch (e) { /* no skin info: keep the built-in dark theme */ }
  }
  try { cep.addEventListener('com.adobe.csxs.events.ThemeColorChanged', applyTheme); } catch (e) { /* older hosts */ }
  applyTheme();

  function fail(msg) {
    $('dot').className = 'dot err';
    $('status').textContent = msg;
    show('status');
  }

  // tabs: Chat (text box, Send, messages) and Status (connection, sharing switch, recent events)
  function show(name) {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].className = 'tab' + (tabs[i].getAttribute('data-page') === name ? ' active' : '');
    var pages = document.querySelectorAll('.page');
    for (var j = 0; j < pages.length; j++) pages[j].className = 'page' + (pages[j].id === 'page-' + name ? ' active' : '');
  }
  (function () {
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) tabs[i].addEventListener('click', function () { show(this.getAttribute('data-page')); });
  })();
  if (!cep) return fail('Not running inside Illustrator.');
  if (!req) return fail('Node.js is not enabled for this panel (CSXS/manifest.xml: --enable-nodejs).');

  var path = req('path'), fs = req('fs');
  // getSystemPath gives a file: URL; strip the scheme as Adobe's CSInterface does
  var ext = decodeURI(cep.getSystemPath('extension')).replace(/^file:\/{2,3}/, '');
  if (/^[A-Za-z]:/.test(ext) === false && ext.charAt(0) !== '/') ext = '/' + ext;
  var core = req(path.join(ext, 'panel-core.js'));
  var snapshot = fs.readFileSync(path.join(ext, 'host', 'snapshot.jsx'), 'utf8');
  var version = (function () { try { return JSON.parse(fs.readFileSync(path.join(ext, 'version.json'), 'utf8')).version; } catch (e) { return ''; } })();

  function describe(e) {
    var t = new Date(e.t).toLocaleTimeString();
    var what;
    if (e.type === 'selection') {
      what = e.count === 0 ? 'Selection cleared' : ('Selected ' + e.count + (e.items && e.items[0] ? ': ' + (e.items[0].name || e.items[0].text || e.items[0].type) : ''));
    } else if (e.type === 'document') what = e.doc ? 'Document: ' + e.doc : 'No document open';
    else if (e.type === 'saved') what = 'Saved ' + e.doc;
    else if (e.type === 'edited') what = 'Edited ' + e.doc;
    else what = e.type;
    return '<b>' + escapeHtml(what) + '</b> <span class="muted">' + t + (e.after_agent ? ' · agent' : '') + '</span>';
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var chatShown = '';
  function render(info) {
    $('dot').className = 'dot' + (info.clients ? ' on' : '');
    $('dot').title = info.clients ? 'Agent connected' : 'No agent connected';
    $('status').innerHTML = 'Listening on <code>127.0.0.1:' + info.port + '</code>';
    $('agents').textContent = info.clients ? (info.clients === 1 ? 'Codex connected' : (info.clients + ' agents connected')) : 'No agent connected';
    var list = info.recent.slice().reverse();
    $('events').innerHTML = list.length ? list.map(function (e) { return '<li>' + describe(e) + '</li>'; }).join('') : '<li class="muted">Nothing yet</li>';
    // chat of the document in front: oldest first, scrolled to the newest when a message arrives or the document changes
    $('chat-doc').textContent = info.doc ? 'Chat about ' + info.doc : 'No document open';
    var sig = (info.doc || '') + '|' + info.chat.length + '|' + (info.chat.length ? info.chat[info.chat.length - 1].t : 0);
    if (sig !== chatShown) {
      chatShown = sig;
      $('log').innerHTML = info.chat.map(function (e) {
        var me = e.type === 'message';
        return '<li class="' + (me ? 'me' : 'agent') + '"><b>' + (me ? 'You' : 'Codex') + '</b> <span class="muted">' +
          new Date(e.t).toLocaleTimeString() + '</span>\n' + escapeHtml(e.text) + '</li>';
      }).join('') || '<li class="empty">Write to the agent below. With something selected, "this" means the selection.</li>';
      $('log').scrollTop = $('log').scrollHeight;
    }
    clients = info.clients;
    updateSend();
    // the "thinking" line under the chat
    var act = { working: 'Codex is working in Illustrator…', thinking: 'Codex is thinking…', unread: 'Sent · waking Codex…' }[info.activity] || '';
    $('activity').className = act ? 'on' + (info.activity === 'unread' ? '' : ' busy') : '';
    $('activity-text').textContent = act;
  }

  var panel = core.createPanel({
    evalScript: function (code, cb) { cep.evalScript(code, cb); },
    snapshot: snapshot,
    version: version,
    onChange: render,
  });
  panel.start().then(function () { render(panel.info()); }, function (e) { fail('Could not open the local socket: ' + e.message); });

  // Illustrator's CEP host events: look at the state right away instead of at the next poll tick
  ['documentAfterActivate', 'documentAfterDeactivate', 'documentAfterSave', 'applicationActivate'].forEach(function (type) {
    try { cep.addEventListener(type, function () { panel.poke(); }); } catch (e) { /* event not supported by this host */ }
  });

  $('share').addEventListener('change', function () { panel.setSharing(this.checked); });

  // chat: the designer writes to the agent; the agent reads it with the events tool and answers with events {say}
  function updateSend() {
    $('send').disabled = !clients || !$('msg').value.trim();
    $('msg').placeholder = clients ? 'Write to Codex… (⌘/Ctrl+Enter)' : 'No agent connected (see Status)';
    $('hint').textContent = clients ? 'Codex is connected: your message starts a run right away and the answer comes back here.' : 'No agent connected: start the Codex bridge (chandelier-codex).';
  }
  function sendMessage() {
    if (panel.message($('msg').value)) { $('msg').value = ''; }
    updateSend();
  }
  $('msg').addEventListener('input', updateSend);
  $('msg').addEventListener('compositionend', updateSend); // IME input (中文 etc.) commits without an input event on some hosts
  $('msg').addEventListener('keydown', function (ev) {
    // never touch keys while an IME composition is open (Enter picks a candidate there, it must not send)
    if (ev.isComposing || ev.keyCode === 229) return;
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); sendMessage(); }
  });
  $('send').addEventListener('click', sendMessage);
  // "New" starts a fresh conversation for the document in front (the old one is discarded, not kept per message)
  $('new-chat').addEventListener('click', function () {
    if (panel.clearChat && panel.clearChat()) { chatShown = ''; render(panel.info()); $('msg').focus(); }
  });
  window.addEventListener('beforeunload', function () { panel.stop(); });
})();
