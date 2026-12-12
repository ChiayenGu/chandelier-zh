(function () {
  'use strict';
  var cep = window.__adobe_cep__;
  var req = typeof require === 'function' ? require : window.cep_node && window.cep_node.require;
  var $ = function (id) { return document.getElementById(id); };
  var i18n = window.ChandelierI18n;
  var preferenceKey = 'chandelier.locale';
  var agentKey = 'chandelier.agent';
  var core, panel, problem, info, locale, chatShown, sessionsShown, eventsShown, renderFrame;
  var localAgents, panelReady, codexAttempt, codexProblem;
  var detected = {};
  var agentNames = { codex: 'Codex', claude: 'Claude Code' };
  var drafts = Object.create(null);
  var imageDrafts = Object.create(null);
  var pickerChat;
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
        if (entry.text) item.appendChild(element('div', entry.text, 'bubble-body'));
        if (entry.image) {
          var image = element('img', null, 'bubble-image');
          image.alt = image.title = entry.image.name;
          image.loading = 'lazy';
          image.src = panel.imageURL(entry.messageId);
          item.appendChild(image);
        }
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

  function renderAgents() {
    var choice = $('agent-choice');
    var agent = info ? info.agent : 'auto';
    choice.disabled = !panelReady || Boolean(problem);
    choice.value = agent;
    $('agent-refresh').disabled = choice.disabled || (agent === 'codex' && Boolean(codexAttempt));
    $('agent-refresh').textContent = translate(agent === 'codex' && !info.agentClients.codex && detected.codex && !codexAttempt && panelReady
      ? 'retryAssistant' : 'detectAssistants');
    ['codex', 'claude'].forEach(function (id, index) {
      var status = info && info.agentClients[id] ? 'online' : (detected[id] ? 'assistantInstalled' : 'assistantMissing');
      choice.options[index + 1].textContent = agentNames[id] + ' · ' + translate(status);
    });
    var count = info ? info.chatClients : 0;
    $('agents').textContent = translate(count === 1 ? 'oneAgent' : (count ? 'agentCount' : 'noAgent'), { count: count });
    var status = $('status');
    if (problem) status.textContent = translate(problem.key, { detail: problem.detail });
    else if (!panelReady) status.textContent = translate('starting');
    else if (count) status.textContent = translate('listening', { port: info.port });
    else if (agent === 'codex' && codexAttempt) status.textContent = translate('codexStarting');
    else if (agent === 'codex' && codexProblem) status.textContent = translate(codexProblem);
    else if (agent === 'codex' && !detected.codex) status.textContent = translate('codexMissing');
    else if (agent === 'codex') status.textContent = translate('codexWaiting');
    else if (agent === 'claude') status.textContent = translate(detected.claude ? 'claudeWaiting' : 'claudeMissing');
    else status.textContent = translate('bridgeHint');
  }

  function finishCodexAttempt(attempt, problemKey) {
    if (attempt !== codexAttempt) return;
    clearTimeout(attempt.timer);
    codexAttempt = null;
    codexProblem = problemKey;
    render();
  }

  function detectAssistants() {
    if (!panelReady || problem) return;
    detected = localAgents.detect();
    codexProblem = null;
    if (info.agent === 'codex' && !info.agentClients.codex && detected.codex && !codexAttempt) {
      var attempt = {};
      codexAttempt = attempt;
      attempt.timer = setTimeout(function () { finishCodexAttempt(attempt, 'codexTimeout'); }, 15000);
      localAgents.startCodex().catch(function (error) {
        var known = ['codexMissing', 'bridgeRuntimeMissing', 'bridgeLaunchFailed'];
        finishCodexAttempt(attempt, known.indexOf(error.code) >= 0 ? error.code : 'bridgeLaunchFailed');
      });
    }
    render();
  }

  function render() {
    var connection = problem ? 'error' : (info && info.chatClients ? 'online' : 'offline');
    $('connection').setAttribute('data-state', connection);
    $('connection').title = translate(connection);
    $('connection').setAttribute('aria-label', translate('status') + ' · ' + translate(connection));
    $('new-chat').disabled = $('history-new').disabled = $('follow-doc').disabled = !panel || Boolean(problem);
    if (page === 'chat' && info) renderChat();
    if (page === 'sessions' && info) renderSessions();
    if (page !== 'status') return;
    renderAgents();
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
    if (info.agentClients.codex) {
      if (codexAttempt) clearTimeout(codexAttempt.timer);
      codexAttempt = codexProblem = null;
    }
    if (renderFrame != null) return;
    renderFrame = window.requestAnimationFrame(function () {
      renderFrame = null;
      render();
    });
  }

  function updateSend() {
    var online = info && info.chatClients;
    var draft = chatShown && imageDrafts[chatShown.key];
    var image = draft && draft.image;
    $('attach-image').disabled = !chatShown || Boolean(problem);
    $('send').disabled = !online || Boolean(draft && draft.pending) || (!image && !$('msg').value.trim());
    $('send').title = online ? translate('send') + ' (' + shortcut + ')' : translate('offline');
    $('msg').placeholder = translate(online ? 'placeholder' : 'offline');
    $('image-draft').hidden = !image;
    if (image) {
      if ($('image-thumb').src !== image.url) $('image-thumb').src = image.url;
      $('image-name').textContent = $('image-name').title = image.name;
    } else $('image-thumb').removeAttribute('src');
    var status = draft && (draft.pending ? 'imageLoading' : draft.error);
    var feedback = $('image-status');
    var message = status ? translate(status) : '';
    if (feedback.textContent !== message) feedback.textContent = message;
    feedback.hidden = !status;
    if (status && !draft.pending) feedback.setAttribute('data-error', '');
    else feedback.removeAttribute('data-error');
  }
  function attachImage(file, key, name) {
    var previous = imageDrafts[key];
    var draft = imageDrafts[key] = { image: previous && previous.image, pending: true };
    function finish(error, image) {
      if (imageDrafts[key] !== draft) {
        if (image) URL.revokeObjectURL(image.url);
        return;
      }
      if (image) {
        if (draft.image) URL.revokeObjectURL(draft.image.url);
        draft.image = image;
      }
      draft.pending = false;
      draft.error = error;
      updateSend();
    }
    if (file.size > core.MAX_IMAGE_BYTES) return finish('imageSize');
    var reader = new FileReader();
    reader.onerror = function () { finish('imageReadError'); };
    reader.onload = function () {
      var bytes = new Uint8Array(reader.result);
      var type = core.imageType(bytes);
      if (!type) return finish('imageFormat');
      var url = URL.createObjectURL(new Blob([bytes], { type: type }));
      var check = new Image();
      check.onload = function () { finish(null, { bytes: bytes, url: url, name: name || file.name }); };
      check.onerror = function () { URL.revokeObjectURL(url); finish('imageReadError'); };
      check.src = url;
    };
    updateSend();
    reader.readAsArrayBuffer(file);
  }
  function clearImage(key) {
    var draft = imageDrafts[key];
    if (draft && draft.image) URL.revokeObjectURL(draft.image.url);
    delete imageDrafts[key];
    updateSend();
  }
  function openChat(key) {
    if (!panel) return;
    if (key === undefined) panel.newChat();
    else if (!panel.selectChat(key)) return;
    show('chat');
    $('msg').focus();
  }

  var preference, savedAgent;
  try {
    preference = window.localStorage.getItem(preferenceKey);
    savedAgent = window.localStorage.getItem(agentKey);
  } catch (error) {}
  localize(i18n.resolve(preference, environment().appLocale, window.navigator.language));
  $('language').addEventListener('change', function () {
    try { window.localStorage.setItem(preferenceKey, this.value); } catch (error) {}
    localize(this.value);
  });
  $('agent-choice').addEventListener('change', function () {
    if (!panelReady) return;
    panel.setAgent(this.value);
    try { window.localStorage.setItem(agentKey, this.value); } catch (error) {}
    detectAssistants();
  });
  $('agent-refresh').addEventListener('click', detectAssistants);
  $('follow-doc').addEventListener('click', function () { openChat(null); });
  [$('new-chat'), $('history-new')].forEach(function (button) { button.addEventListener('click', function () { openChat(); }); });
  $('share').addEventListener('change', function () { if (panel) panel.setSharing(this.checked); });
  $('msg').addEventListener('input', updateSend);
  $('msg').addEventListener('compositionend', updateSend);
  $('attach-image').addEventListener('click', function () {
    pickerChat = chatShown.key;
    $('image-file').click();
  });
  $('image-file').addEventListener('change', function () {
    if (this.files.length) attachImage(this.files[0], pickerChat);
    this.value = '';
  });
  $('msg').addEventListener('paste', function (event) {
    if (!chatShown || !event.clipboardData) return;
    var file = Array.prototype.find.call(event.clipboardData.files, function (file) { return /^image\//.test(file.type); });
    if (!file) return;
    event.preventDefault();
    attachImage(file, chatShown.key, translate('pastedImage'));
  });
  $('remove-image').addEventListener('click', function () {
    clearImage(chatShown.key);
    $('msg').focus();
  });
  $('compose').addEventListener('submit', function (event) { event.preventDefault(); sendMessage(); });
  $('msg').addEventListener('keydown', function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); sendMessage(); }
  });
  function sendMessage() {
    if (!panel || !chatShown || info.chatKey !== chatShown.key || $('send').disabled) return;
    var key = chatShown.key;
    var draft = imageDrafts[key];
    try {
      if (panel.message($('msg').value, draft && draft.image)) {
        $('msg').value = '';
        clearImage(key);
        $('msg').focus();
      }
    } catch (error) {
      if (draft) draft.error = 'imageSendError';
      updateSend();
    }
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
    core = req(path.join(ext, 'panel-core.js'));
    localAgents = req(path.join(ext, 'local-agents.js')).createLocalAgents({ extensionDir: ext });
    var mouseButtons = req(path.join(ext, 'mouse-buttons.js')).createMouseButtons();
    panel = core.createPanel({
      evalScript: function (code, callback) { cep.evalScript(code, callback); },
      snapshot: fs.readFileSync(path.join(ext, 'host', 'snapshot.jsx'), 'utf8'),
      mousePressed: mouseButtons.pressed,
      version: version,
      agent: savedAgent,
      onChange: scheduleRender,
    });
    panel.start().then(function () {
      panelReady = true;
      detectAssistants();
    }).catch(function (error) { fail('startupError', error.message); });
    ['documentAfterActivate', 'documentAfterDeactivate', 'documentAfterSave', 'applicationActivate'].forEach(function (type) {
      try { cep.addEventListener(type, function () { panel.poke(); }); } catch (error) {}
    });
    window.addEventListener('resize', function () { panel.deferSnapshot(); });
    window.addEventListener('beforeunload', function () {
      if (renderFrame != null) window.cancelAnimationFrame(renderFrame);
      if (codexAttempt) clearTimeout(codexAttempt.timer);
      panel.stop();
      mouseButtons.stop();
    });
  } catch (error) { fail('startupError', error.message); }
})();
