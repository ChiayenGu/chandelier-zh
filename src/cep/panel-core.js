// Chandelier panel core (phase 8, panel MVP): runs inside Illustrator's CEP panel (Node context, see index.html) and in
// unit tests with a fake evalScript.
//
// - A TCP server on 127.0.0.1 (random port). The port and a random token go to ~/.chandelier/panel.json (mode 0600);
//   a client must send {"op":"hello","token":…} first, else it is dropped. Same NDJSON protocol as the OS bridges:
//   → {"id":1,"op":"js","code":"…","timeout":30}   ← {"id":1,"ok":true,"result":"…"}
//   Handshake reply: {"id":0,"ok":true,"result":"ready","panel":{version,protocol},"state":<snapshot>}.
//   {"state":<snapshot>} is pushed with the first snapshot after a connect or a resume, and before every batch of events.
// - Requests run one at a time through evalScript (Illustrator's engine is single-threaded anyway).
// - While a client is connected, a snapshot script (host/snapshot.jsx) runs every pollMs; changes become events
//   pushed to every client as {"event":{type, t, …}}: document (active document changed, opened, closed), saved,
//   edited, selection (count, first 10 items with uuids, text cursor). after_agent:true marks a change seen right
//   after an agent request (probably the agent's own doing). The designer can pause sharing from the panel.
//   A mouse hold defers snapshots until release to keep evalScript out of hand edits.
// - The optional agent field in hello identifies the Codex bridge or a Claude Code channel. Auto mode sends
//   new messages to all clients; an explicit selection sends to the latest connection for that agent.
// - The panel keeps conversations in ~/.chandelier/chats.json. Messages carry a chatKey and messageId;
//   op chat reads that conversation, and op say can target it even after the designer switches chats.
// - Activity for the panel's "thinking" line: {"id","op":"activity","state":"thinking"|"listening"} from a client
//   (thinking = it has read the designer's message; listening = it waits for the next one); "working" while its
//   scripts run (and WORKING_HOLD_MS after, so quick calls don't flicker). info().activity: working | thinking |
//   unread (a message no agent has picked up yet) | "".
'use strict';
const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PROTOCOL = 1;
// A single attachment fits the MCP image reply budget without resizing annotated screenshots.
const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
const IMAGE_ID = /^[a-f0-9]{24}$/;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const knownAgent = (agent) => agent === 'codex' || agent === 'claude';

function imageType(bytes) {
  if (PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  return null;
}

function discoveryFile(home) { return path.join(home || os.homedir(), '.chandelier', 'panel.json'); }

const selSig = (s) => [s.doc, s.count, (s.items || []).map((i) => i.uuid).join(','), s.text ? s.text.text : ''].join('|');

/** Events between two snapshots (prev null = first snapshot: no events, it is the starting state). */
function diff(prev, cur) {
  if (!cur || cur.error || !prev || prev.error) return [];
  const ev = [];
  if (prev.doc !== cur.doc || prev.docs !== cur.docs) {
    ev.push({ type: 'document', doc: cur.doc, docs: cur.docs, previous: prev.doc, saved: cur.saved });
  } else if (prev.saved !== cur.saved) {
    ev.push({ type: cur.saved ? 'saved' : 'edited', doc: cur.doc });
  }
  // a document switch reports the new document's selection only when something is selected there
  if (cur.doc && (prev.doc === cur.doc ? selSig(prev) !== selSig(cur) : cur.count > 0)) {
    const e = { type: 'selection', doc: cur.doc, count: cur.count, items: cur.items };
    if (cur.text) e.text = cur.text;
    ev.push(e);
  }
  return ev;
}

/**
 * opts: evalScript(code, cb(result: string)) · snapshot (ExtendScript source) · home (for the discovery file) ·
 * pollMs (default 500) · mousePressed() (boolean or promise, independent of Illustrator) · version · agent ·
 * onChange(info) for the panel UI.
 */
function createPanel(opts) {
  const pollMs = opts.pollMs || 500;
  const token = crypto.randomBytes(24).toString('hex');
  const file = discoveryFile(opts.home);
  const clients = new Map();
  let agent = knownAgent(opts.agent) ? opts.agent : 'auto';
  const chatRecipients = () => {
    if (agent === 'auto') return Array.from(clients.keys());
    let latest;
    for (const [sock, role] of clients) if (role === agent) latest = sock;
    return latest ? [latest] : [];
  };
  const queue = [];
  let server = null, port = 0, timer = null, pokeTimer = null, resizeTimer = null;
  let stopped = false, mouseTimer = null, mouseForce = false;
  let busy = false, polling = false, afterAgent = false, sharing = true;
  let last = null;
  const recent = [];

  const chatFile = path.join(path.dirname(file), 'chats.json');
  const imageDir = path.join(path.dirname(file), 'chat-images');
  const imagePath = (id) => path.join(imageDir, id);
  const retiredImages = new Set();
  const retireImage = (item) => {
    if (item.image && IMAGE_ID.test(item.messageId)) retiredImages.add(item.messageId);
  };
  const chats = Object.create(null);
  let selected = null;
  try {
    const stored = JSON.parse(fs.readFileSync(chatFile, 'utf8'));
    const entries = stored.version === 2 ? stored.sessions : stored;
    for (const key of Object.keys(entries)) {
      const chat = entries[key];
      if (chat && Array.isArray(chat.items)) chats[key] = { docKey: key, ...chat };
    }
    if (stored.version === 2 && typeof stored.selected === 'string' && chats[stored.selected]) selected = stored.selected;
  } catch (e) {}
  let doc = { key: '', name: null };
  let replyKey = null;
  let unreadKey = null;
  const activeKey = () => selected === null ? doc.key : selected;
  const sessions = () => Object.keys(chats).sort((a, b) => chats[b].t - chats[a].t);
  let saveTimer = null;
  const flushChat = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    const temp = chatFile + '.' + token + '.tmp';
    try {
      fs.mkdirSync(path.dirname(chatFile), { recursive: true, mode: 0o700 });
      fs.writeFileSync(temp, JSON.stringify({ version: 2, selected, sessions: chats }), { mode: 0o600 });
      fs.renameSync(temp, chatFile);
      for (const id of retiredImages) {
        try { fs.unlinkSync(imagePath(id)); } catch (e) { if (e.code !== 'ENOENT') continue; }
        retiredImages.delete(id);
      }
    } catch (e) { try { fs.unlinkSync(temp); } catch (cleanup) {} }
  };
  const saveChat = () => {
    const ordered = sessions();
    const keep = ordered.filter((key) => key === activeKey() || key === replyKey || Array.from(thinking.values()).includes(key));
    for (const key of ordered.filter((key) => !keep.includes(key)).slice(Math.max(0, 50 - keep.length))) {
      chats[key].items.forEach(retireImage);
      delete chats[key];
    }
    if (saveTimer) return;
    saveTimer = setTimeout(flushChat, 200);
    if (saveTimer.unref) saveTimer.unref();
  };
  const WORKING_HOLD_MS = opts.workingHoldMs ?? 1500;
  const thinking = new Map();
  let lastJobEnd = 0, holdTimer = null;
  const activity = () => {
    const key = activeKey();
    const forChat = Array.from(thinking.values()).includes(key);
    if ((busy || Date.now() - lastJobEnd < WORKING_HOLD_MS) && clients.size && (forChat || (replyKey ?? key) === key)) return 'working';
    return forChat ? 'thinking' : (unreadKey === key && chatRecipients().length ? 'unread' : '');
  };
  const titleOf = (chat) => {
    const first = chat.items.find((item) => item.type === 'message');
    return chat.title || (first && messageTitle(first)) || '';
  };
  const messageTitle = (item) => (item.text.trim() || (item.image && item.image.name) || '').replace(/\s+/g, ' ').slice(0, 72);
  const info = () => {
    const active = chatInfo();
    const agentClients = { codex: 0, claude: 0 };
    for (const role of clients.values()) if (knownAgent(role)) agentClients[role]++;
    return { port, clients: clients.size, agent, agentClients, chatClients: chatRecipients().length,
      sharing, state: last, recent: recent.slice(-30), doc: doc.name,
      chat: active.items, chatKey: active.key, chatName: active.name, chatTitle: active.title,
      otherDoc: Boolean(active.docKey && active.docKey !== doc.key),
      sessions: sessions().map((key) => ({ key, name: chats[key].name, title: titleOf(chats[key]), t: chats[key].t })), activity: activity() };
  };
  const remember = (e) => { recent.push(e); if (recent.length > 50) recent.shift(); };
  const talk = (key, e) => {
    const c = chats[key] || (chats[key] = { docKey: doc.key, name: doc.name, t: 0, items: [] });
    if (!c.title) c.title = titleOf(c) || (e.type === 'message' ? messageTitle(e) : '');
    c.items.push(e);
    if (c.items.length > 100) retireImage(c.items.shift());
    c.t = e.t;
    saveChat();
  };
  /** A snapshot tells which document is in front: switch the chat shown. */
  const setDoc = (cur) => {
    const key = cur.doc ? (cur.path || cur.doc) : '';
    if (key !== doc.key || cur.doc !== doc.name) { doc = { key, name: cur.doc }; return true; }
    return false;
  };
  const chatInfo = (key) => {
    key = key === undefined ? activeKey() : String(key);
    const chat = chats[key];
    return { key, name: chat ? chat.name : (key === doc.key ? doc.name : null), docKey: chat ? chat.docKey : key,
      title: chat ? titleOf(chat) : '', items: chat ? chat.items.slice() : [] };
  };
  const MAX_TEXT = 2000;
  const changed = () => { if (opts.onChange) try { opts.onChange(info()); } catch (e) { /* UI errors never stop the server */ } };
  const send = (sock, obj) => { try { sock.write(JSON.stringify(obj) + '\n'); } catch (e) { /* closed */ } };
  const broadcast = (obj) => { for (const c of clients.keys()) send(c, obj); };

  function evalScript(code) {
    return new Promise((resolve) => opts.evalScript(code, (r) => resolve(r === undefined || r === null ? '' : String(r))));
  }

  async function pump() {
    if (busy) return;
    const job = queue.shift();
    if (!job) return;
    busy = true;
    if (!lastJobEnd || Date.now() - lastJobEnd >= WORKING_HOLD_MS) changed(); // the panel shows "working"
    const r = await evalScript(job.code);
    busy = false;
    lastJobEnd = Date.now();
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = setTimeout(() => { holdTimer = null; changed(); }, WORKING_HOLD_MS + 50);
    if (holdTimer.unref) holdTimer.unref();
    afterAgent = true;
    // CEP answers a script that threw with this literal string (no message, no line)
    if (r === 'EvalScript error.') send(job.sock, { id: job.id, ok: false, error: 'The script failed in Illustrator (no message from the panel engine).' });
    else send(job.sock, { id: job.id, ok: true, result: r });
    pump();
  }

  function retryAfterMouse(force) {
    if (stopped) return;
    mouseForce = mouseForce || force;
    if (mouseTimer) return;
    mouseTimer = setTimeout(() => {
      mouseTimer = null;
      const force = mouseForce;
      mouseForce = false;
      poll(force, true);
    }, 40);
  }

  // force: look even with no agent connected (start-up, host events) — only to know the document for the chat
  async function poll(force, mouseRetry) {
    const share = clients.size && sharing;
    if (stopped || !opts.snapshot || (!share && !force)) return;
    if (mouseTimer || (mouseRetry && (polling || busy || resizeTimer))) {
      retryAfterMouse(force);
      return;
    }
    if (polling || busy || resizeTimer) return;
    polling = true;
    try {
      if (opts.mousePressed && await opts.mousePressed()) {
        retryAfterMouse(force);
        return;
      }
      if (stopped || (!force && (!clients.size || !sharing))) return;
      if (busy || resizeTimer) {
        retryAfterMouse(force);
        return;
      }
      let cur;
      try { cur = JSON.parse(await evalScript(opts.snapshot)); } catch (e) { cur = { error: 'snapshot: ' + e.message }; }
      // A press can begin while Illustrator is returning a snapshot. Drop that result.
      if (!stopped && opts.mousePressed && await opts.mousePressed()) {
        retryAfterMouse(force);
        return;
      }
      if (stopped || resizeTimer) return;
      if (!cur.error && setDoc(cur)) changed();
      // checked again after the look: sharing paused (or the agent left) meanwhile → nothing goes out
      if (!share || !clients.size || !sharing) return;
      const events = diff(last, cur);
      // the first good snapshot (after a connect or a resume) is the baseline: send it as the current state
      const baseline = !last && !cur.error;
      if (!cur.error) last = cur;
      // the whole snapshot goes out first whenever something changed, so clients never patch state together
      if (baseline || events.length) broadcast({ state: cur });
      for (const e of events) {
        e.t = Date.now();
        if (afterAgent) e.after_agent = true;
        remember(e);
        broadcast({ event: e });
      }
      afterAgent = false;
      if (events.length) changed();
    } finally { polling = false; }
  }

  function onSocket(sock) {
    let buf = '', authed = false;
    sock.setEncoding('utf8');
    sock.setNoDelay(true);
    // nobody listening: forget the state, so the next agent starts from a fresh baseline instead of a stale diff
    const drop = () => { thinking.delete(sock); if (clients.delete(sock)) { if (!clients.size) last = null; changed(); } };
    sock.on('close', drop);
    sock.on('error', drop);
    sock.on('data', (d) => {
      buf += d;
      if (!authed && buf.length > 4096) { sock.destroy(); return; }
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        let m;
        try { m = JSON.parse(line); } catch (e) { if (!authed) { sock.destroy(); return; } continue; }
        if (!authed) {
          const ok = m && m.op === 'hello' && typeof m.token === 'string' && m.token.length === token.length &&
            crypto.timingSafeEqual(Buffer.from(m.token), Buffer.from(token));
          if (!ok) { send(sock, { id: 0, ok: false, error: 'bad token' }); sock.destroy(); return; }
          authed = true;
          clients.set(sock, knownAgent(m.agent) ? m.agent : null);
          send(sock, { id: 0, ok: true, result: 'ready', panel: { version: opts.version || '', protocol: PROTOCOL }, state: sharing ? last : null, chat: chatInfo() });
          changed();
          poll();
          continue;
        }
        if (m.op === 'js') { queue.push({ sock, id: m.id, code: String(m.code || '') }); pump(); }
        else if (m.op === 'ping') send(sock, { id: m.id, ok: true, result: 'pong' });
        else if (m.op === 'identify' && knownAgent(m.agent)) {
          if (clients.get(sock) !== m.agent) {
            clients.delete(sock);
            clients.set(sock, m.agent);
            changed();
          }
          send(sock, { id: m.id, ok: true, result: 'ok' });
        }
        else if (m.op === 'chat') send(sock, { id: m.id, ok: true, chat: chatInfo(m.key) });
        else if (m.op === 'chat_image') {
          const items = typeof m.chatKey === 'string' ? chats[m.chatKey]?.items : Object.keys(chats).flatMap((key) => chats[key].items);
          const item = typeof m.messageId === 'string' && IMAGE_ID.test(m.messageId) && items?.find((item) => item.messageId === m.messageId && item.image);
          try {
            if (!item) throw new Error('No matching attachment');
            const bytes = fs.readFileSync(imagePath(item.messageId));
            send(sock, { id: m.id, ok: true, image: { ...item.image, data: bytes.toString('base64') } });
          } catch (e) { send(sock, { id: m.id, ok: false, error: 'The chat image is not available.' }); }
        }
        else if (m.op === 'say') {
          // the agent's words for the designer: shown in the panel only
          const target = typeof m.chatKey === 'string' ? m.chatKey : (thinking.get(sock) ?? replyKey ?? activeKey());
          if (!chats[target] && target !== activeKey()) { send(sock, { id: m.id, ok: false, error: 'Conversation is not available.' }); continue; }
          talk(target, { type: 'agent', text: String(m.text || '').slice(0, MAX_TEXT), t: Date.now(),
            ...(typeof m.replyTo === 'string' ? { replyTo: m.replyTo } : {}) });
          if (unreadKey === target) unreadKey = null;
          thinking.delete(sock);
          changed();
          send(sock, { id: m.id, ok: true, result: 'shown' });
        } else if (m.op === 'activity') {
          if (m.state === 'thinking') {
            const key = typeof m.chatKey === 'string' ? m.chatKey : (replyKey ?? activeKey());
            thinking.set(sock, key);
            if (unreadKey === key) unreadKey = null;
          } else thinking.delete(sock);
          changed();
          send(sock, { id: m.id, ok: true, result: 'ok' });
        }
        else send(sock, { id: m.id, ok: false, error: 'The panel does not handle "' + m.op + '"' });
      }
    });
  }

  function writeDiscovery() {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify({ port, token, pid: process.pid, version: opts.version || '', protocol: PROTOCOL }), { mode: 0o600 });
  }

  return {
    token, file,
    start() {
      return new Promise((resolve, reject) => {
        server = net.createServer(onSocket);
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
          port = server.address().port;
          writeDiscovery();
          timer = setInterval(poll, pollMs);
          if (timer.unref) timer.unref();
          changed();
          poll(true); // which document is in front: its chat
          resolve({ port });
        });
      });
    },
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      if (pokeTimer) clearTimeout(pokeTimer);
      if (resizeTimer) clearTimeout(resizeTimer);
      if (mouseTimer) clearTimeout(mouseTimer);
      if (holdTimer) clearTimeout(holdTimer);
      if (saveTimer) flushChat();
      for (const c of clients.keys()) c.destroy();
      clients.clear();
      if (server) server.close();
      // remove the discovery file only if it is still ours (another panel may have replaced it)
      try { if (JSON.parse(fs.readFileSync(file, 'utf8')).token === token) fs.unlinkSync(file); } catch (e) { /* gone */ }
    },
    /** The designer wrote to the agent. False when disconnected or empty. Attachment errors leave the draft unsent. */
    message(text, attachment) {
      text = String(text || '').trim().slice(0, MAX_TEXT);
      const recipients = chatRecipients();
      if ((!text && !attachment) || !recipients.length) return false;
      const chatKey = activeKey();
      const e = { type: 'message', text, t: Date.now(), chatKey, messageId: crypto.randomBytes(12).toString('hex') };
      if (attachment) {
        if (attachment.bytes.length > MAX_IMAGE_BYTES) throw new Error('Image exceeds the attachment limit.');
        const mimeType = imageType(attachment.bytes);
        if (!mimeType) throw new Error('Unsupported attachment format.');
        const name = String(attachment.name || 'image').split(/[/\\]/).pop().slice(0, 160);
        fs.mkdirSync(imageDir, { recursive: true, mode: 0o700 });
        const dest = imagePath(e.messageId);
        try {
          fs.writeFileSync(dest, Buffer.from(attachment.bytes), { mode: 0o600, flag: 'wx' });
        } catch (error) {
          if (error.code !== 'EEXIST') try { fs.unlinkSync(dest); } catch (cleanup) {}
          throw error;
        }
        e.image = { name, mimeType };
      }
      replyKey = chatKey;
      unreadKey = chatKey;
      talk(chatKey, e);
      for (const recipient of recipients) send(recipient, { event: e });
      changed();
      return true;
    },
    imageURL(id) {
      return IMAGE_ID.test(id) ? require('url').pathToFileURL(imagePath(id)).href : '';
    },
    /** Something happened in Illustrator (a CSXS event): look now instead of at the next tick. */
    poke() {
      if (pokeTimer || resizeTimer) return;
      pokeTimer = setTimeout(() => { pokeTimer = null; poll(true); }, 30);
    },
    deferSnapshot() {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { resizeTimer = null; poll(true); }, 150);
    },
    newChat() {
      selected = 'session:' + crypto.randomBytes(16).toString('hex');
      chats[selected] = { docKey: doc.key, name: doc.name, t: Date.now(), items: [] };
      saveChat();
      changed();
      return selected;
    },
    selectChat(key) {
      if (key !== null && (typeof key !== 'string' || !chats[key])) return false;
      selected = key;
      saveChat();
      changed();
      return true;
    },
    setSharing(on) {
      sharing = !!on;
      if (!sharing) last = null; // resume starts from a fresh state, no stale diff
      broadcast({ event: { type: sharing ? 'resumed' : 'paused', t: Date.now() } });
      changed();
    },
    setAgent(next) {
      if (next !== 'auto' && !knownAgent(next)) return false;
      if (next !== agent) {
        agent = next;
        changed();
      }
      return true;
    },
    info,
  };
}

module.exports = { createPanel, diff, discoveryFile, imageType, MAX_IMAGE_BYTES, PROTOCOL };
