(function () {
  'use strict';
  var cep = window.__adobe_cep__;
  var req = typeof require === 'function' ? require : window.cep_node && window.cep_node.require;
  var $ = function (id) { return document.getElementById(id); };
  var i18n = window.ChandelierI18n;
  var preferenceKey = 'chandelier.locale';
  var panel, problem, info, locale, chatShown, sessionsShown, eventsShown, renderFrame;
  var drafts = Object.create(null);
  var page = 'chat';
  var tabButtons = document.querySelectorAll('[data-page]');
  var shortcut = /Mac/i.test(window.navigator.platform) ? '⌘ + Enter' : 'Ctrl + Enter';

  function environment() {
    try { return JSON.parse(cep.getHostEnvironment()) || {}; } catch (error) { return {}; }
  }
  function translate(key, values) { return i18n.text(locale, key, values); }
  function localize(next) {
    locale = next;
    document.documentElement.lang = locale;
    [['data-text', 'textContent'], ['data-label', 'aria-label'], ['data-title', 'title']].forEach(function (pair) {
      Array.prototype.forEach.call(document.querySelectorAll('[' + pair[0] + ']'), function (node) {
        var text = translate(node.getAttribute(pair[0]));
        if (pair[1] === 'textContent') node.textContent = text;
        else node.setAttribute(pair[1], text);
      });
    });
    $('language').value = locale;
    render();
  }

  function applyTheme() {
    var skin = environment().appSkinInfo || {};
    var color = (skin.panelBackgroundColorSRGB || skin.panelBackgroundColor || {}).color || {};
    var channels = [color.red, color.green, color.blue];
    if (!channels.every(function (value) { return typeof value === 'number' && isFinite(value); })) return;
    var level = Math.max(0, Math.min(255, .2126 * color.red + .7152 * color.green + .0722 * color.blue));
    var dark = level < 128;
    var root = document.documentElement.style;
    function mix(target, amount) {
      var gray = Math.round(level + (target - level) * amount);
      return 'rgb(' + [gray, gray, gray].join(',') + ')';
    }
    var ink = dark ? 255 : 0;
    var shade = dark ? 0 : 255;
    var values = {
      bg: mix(shade, 0), fg: dark ? '#f5f5f5' : '#202020', muted: mix(ink, dark ? .82 : .70),
      surface: mix(255, dark ? .04 : .45), raised: mix(ink, .10), input: mix(shade, dark ? .27 : .72),
      border: mix(ink, .29), line: mix(ink, .12), strong: dark ? '#dedede' : '#424242',
      'strong-ink': dark ? '#222222' : '#ffffff',
      ok: dark ? '#7edbac' : '#216b47', danger: dark ? '#ff9e97' : '#a13f38',
    };
    Object.keys(values).forEach(function (key) { root.setProperty('--' + key, values[key]); });
    root.colorScheme = dark ? 'dark' : 'light';
  }

  function show(name) {
    page = name;
    Array.prototype.forEach.call(tabButtons, function (button) {
      var id = button.getAttribute('data-page');
      button.setAttribute('aria-pressed', id === name ? 'true' : 'false');
      $('page-' + id).hidden = id !== name;
    });
    render();
  }
  Array.prototype.forEach.call(tabButtons, function (button) {
    button.addEventListener('click', function () { show(button.getAttribute('data-page')); });
  });

  function element(tag, text, className) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function appendTime(parent, stamp, shortDate) {
    if (!stamp) return;
    var date = new Date(stamp);
    var today = date.toDateString() === new Date().toDateString();
    var label = today ? date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
      : date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: shortDate && date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
    var time = element('time', label, 'quiet');
    time.dateTime = date.toISOString();
    time.title = date.toLocaleString(locale);
    parent.appendChild(time);
  }

  function renderChat() {
    var title = info.chatTitle || translate('newChat');
    var doc = info.doc || translate('noDocument');
    var current = info.doc ? translate('activeDocument', { doc: doc }) : doc;
    $('chat-title').title = $('chat-title').textContent = title;
    $('chat-doc').textContent = doc;
    $('doc-context').title = info.otherDoc ? current + '\n' + translate('originalDocument', { doc: info.chatName || translate('noLinkedDoc') }) : current;
    $('doc-context').setAttribute('data-other-doc', String(info.otherDoc));
    var log = $('log');
    var scroll = $('chat-scroll');
    var lastItem = info.chat[info.chat.length - 1];
    var switched = !chatShown || chatShown.key !== info.chatKey;
    if (switched) {
      if (chatShown) drafts[chatShown.key] = $('msg').value;
      $('msg').value = drafts[info.chatKey] || '';
    }
    if (switched || chatShown.locale !== locale || chatShown.count !== info.chat.length || chatShown.last !== lastItem) {
      var atEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 26;
      if (switched || !chatShown || chatShown.locale !== locale || log.children.length >= info.chat.length) log.textContent = '';
      var messages = document.createDocumentFragment();
      info.chat.slice(log.children.length).forEach(function (entry) {
        var mine = entry.type === 'message';
        var row = element('li', null, 'message-row' + (mine ? ' me' : ''));
        var item = element('div', null, 'bubble');
        var meta = element('div', null, 'bubble-meta');
        meta.appendChild(element('b', translate(mine ? 'you' : 'agent')));
        appendTime(meta, entry.t, true);
        item.appendChild(meta);
        item.appendChild(element('div', entry.text, 'bubble-body'));
        row.appendChild(item);
        messages.appendChild(row);
      });
      log.appendChild(messages);
      $('chat-empty').hidden = info.chat.length > 0;
      if (switched || atEnd) scroll.scrollTop = scroll.scrollHeight;
    }
    chatShown = { key: info.chatKey, locale: locale, count: info.chat.length, last: lastItem };
    $('activity').hidden = !info.activity;
    $('activity-text').textContent = info.activity ? translate(info.activity) : '';
    updateSend();
  }

  function renderSessions() {
    var sig = JSON.stringify([locale, info.chatKey, info.sessions]);
    if (sig === sessionsShown) return;
    sessionsShown = sig;
    var list = $('session-list');
    list.textContent = '';
    $('sessions-empty').hidden = info.sessions.length > 0;
    info.sessions.forEach(function (session) {
      var item = element('li');
      var button = element('button', null, 'session');
      var title = session.title || translate('newChat');
      var doc = session.name || translate('noLinkedDoc');
      button.type = 'button';
      button.title = title + ' · ' + doc;
      if (session.key === info.chatKey) button.setAttribute('aria-current', 'true');
      var copy = element('span', null, 'session-copy');
      copy.appendChild(element('strong', title));
      copy.appendChild(element('span', doc, 'quiet'));
      button.appendChild(copy);
      appendTime(button, session.t, true);
      button.addEventListener('click', function () { openChat(session.key); });
      item.appendChild(button);
      list.appendChild(item);
    });
  }

  function describe(event) {
    var doc = event.doc || translate('noDocument');
    if (event.type === 'selection') {
      var first = event.items && event.items[0];
      var item = first && (first.name || first.text);
      return event.count ? translate('selection', { count: event.count, item: item ? ' · ' + item : '' }) : translate('selectionCleared');
    }
    if (event.type === 'document' && !event.doc) return doc;
    return translate(event.type, { doc: doc });
  }
  function render() {
    var connection = problem ? 'error' : (info && info.clients ? 'online' : 'offline');
    $('connection').setAttribute('data-state', connection);
    $('connection').title = translate(connection);
    $('connection').setAttribute('aria-label', translate('status') + ' · ' + translate(connection));
    $('new-chat').disabled = $('history-new').disabled = $('follow-doc').disabled = !panel || Boolean(problem);
    if (page === 'chat' && info) renderChat();
    if (page === 'sessions' && info) renderSessions();
    if (page !== 'status') return;
    var count = info ? info.clients : 0;
    $('agents').textContent = translate(count === 1 ? 'oneAgent' : (count ? 'agentCount' : 'noAgent'), { count: count });
    $('status').textContent = problem ? translate(problem.key, { detail: problem.detail })
      : (info && info.port ? translate(count ? 'listening' : 'bridgeHint', { port: info.port }) : translate('starting'));
    $('share').disabled = !panel || Boolean(problem);
    if (info) $('share').checked = info.sharing;
    var recent = info ? info.recent : [];
    var latest = recent[recent.length - 1];
    if (eventsShown && eventsShown.locale === locale && eventsShown.last === latest) return;
    eventsShown = { locale: locale, last: latest };
    var list = $('events');
    list.textContent = '';
    recent.slice().reverse().forEach(function (event) {
      var item = element('li');
      item.appendChild(element('span', describe(event) + (event.after_agent ? translate('afterAgent') : '')));
      appendTime(item, event.t, true);
      list.appendChild(item);
    });
    if (!recent.length) list.appendChild(element('li', translate('nothing'), 'quiet'));
  }

  function scheduleRender(next) {
    info = next;
    if (renderFrame != null) return;
    renderFrame = window.requestAnimationFrame(function () {
      renderFrame = null;
      render();
    });
  }

  function updateSend() {
    var online = info && info.clients;
    $('send').disabled = !online || !$('msg').value.trim();
    $('send').title = online ? translate('send') + ' (' + shortcut + ')' : translate('offline');
    $('msg').placeholder = translate(online ? 'placeholder' : 'offline');
  }
  function openChat(key) {
    if (!panel) return;
    if (key === undefined) panel.newChat();
    else if (!panel.selectChat(key)) return;
    show('chat');
    $('msg').focus();
  }

  var preference;
  try { preference = window.localStorage.getItem(preferenceKey); } catch (error) {}
  localize(i18n.resolve(preference, environment().appLocale, window.navigator.language));
  $('language').addEventListener('change', function () {
    try { window.localStorage.setItem(preferenceKey, this.value); } catch (error) {}
    localize(this.value);
  });
  $('follow-doc').addEventListener('click', function () { openChat(null); });
  [$('new-chat'), $('history-new')].forEach(function (button) { button.addEventListener('click', function () { openChat(); }); });
  $('share').addEventListener('change', function () { if (panel) panel.setSharing(this.checked); });
  $('msg').addEventListener('input', updateSend);
  $('msg').addEventListener('compositionend', updateSend);
  $('compose').addEventListener('submit', function (event) { event.preventDefault(); sendMessage(); });
  $('msg').addEventListener('keydown', function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); sendMessage(); }
  });
  function sendMessage() {
    if (panel && panel.message($('msg').value)) $('msg').value = '';
    updateSend();
  }
  function fail(key, detail) { problem = { key: key, detail: detail }; show('status'); }
  if (!cep) return fail('noHost');
  if (!req) return fail('noNode');
  applyTheme();
  try { cep.addEventListener('com.adobe.csxs.events.ThemeColorChanged', applyTheme); } catch (error) {}
  try {
    var path = req('path');
    var fs = req('fs');
    var ext = decodeURI(cep.getSystemPath('extension')).replace(/^file:\/{2,3}/, '');
    if (!/^[A-Za-z]:/.test(ext) && ext.charAt(0) !== '/') ext = '/' + ext;
    var version = '';
    try { version = JSON.parse(fs.readFileSync(path.join(ext, 'version.json'), 'utf8')).version; } catch (error) {}
    panel = req(path.join(ext, 'panel-core.js')).createPanel({
      evalScript: function (code, callback) { cep.evalScript(code, callback); },
      snapshot: fs.readFileSync(path.join(ext, 'host', 'snapshot.jsx'), 'utf8'),
      version: version,
      onChange: scheduleRender,
    });
    panel.start().catch(function (error) { fail('startupError', error.message); });
    ['documentAfterActivate', 'documentAfterDeactivate', 'documentAfterSave', 'applicationActivate'].forEach(function (type) {
      try { cep.addEventListener(type, function () { panel.poke(); }); } catch (error) {}
    });
    window.addEventListener('resize', function () { panel.deferSnapshot(); });
    window.addEventListener('beforeunload', function () {
      if (renderFrame != null) window.cancelAnimationFrame(renderFrame);
      panel.stop();
    });
  } catch (error) { fail('startupError', error.message); }
})();
