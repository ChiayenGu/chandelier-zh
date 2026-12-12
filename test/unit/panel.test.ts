// Phase 8 panel MVP: the CEP panel core (src/cep/panel-core.js) and PanelTransport talking over a real local socket,
// with a fake evalScript standing in for Illustrator. No Illustrator needed.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { PanelTransport, EventLog, panelFile, type PanelOptions } from '../../src/transport/panel.js';
import { createServer } from '../../src/server.js';

const require = createRequire(import.meta.url);
const { createPanel, diff } = require('../../src/cep/panel-core.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=', 'base64');
const FAKE_BRIDGE = fileURLToPath(new URL('./fake-bridge.mjs', import.meta.url));
const SNAP = '/*snapshot*/';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 2000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await sleep(10); return f(); };

type World = { doc: string | null; docs: number; saved: boolean; count: number; items: { uuid: string; type: string; name: string }[] };
let home: string, world: World, scripts: string[], panel: any, T: PanelTransport | null;

const fakeEval = (code: string, cb: (r: string) => void) => {
  setTimeout(() => {
    if (code === SNAP) return cb(JSON.stringify(world));
    scripts.push(code);
    if (code === 'throw') return cb('EvalScript error.');
    cb('ran:' + code);
  }, 2);
};
const makeT = () => (T = new PanelTransport({ file: panelFile(home), retryMs: 0, command: process.execPath, args: [FAKE_BRIDGE] }));

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'aia-panel-'));
  world = { doc: 'A.ai', docs: 1, saved: true, count: 0, items: [] };
  scripts = [];
  panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home, pollMs: 20, version: '9.9.9' });
  await panel.start();
  T = null;
});
afterEach(() => { T?.stop(); panel.stop(); rmSync(home, { recursive: true, force: true }); });

describe('panel diff', () => {
  const base = { doc: 'A.ai', docs: 1, saved: true, count: 0, items: [] };
  it('first snapshot is the baseline: no events', () => expect(diff(null, base)).toEqual([]));
  it('document switch, saved and edited', () => {
    expect(diff(base, { ...base, doc: 'B.ai', docs: 2 })[0]).toMatchObject({ type: 'document', doc: 'B.ai', previous: 'A.ai' });
    expect(diff(base, { ...base, saved: false })).toEqual([{ type: 'edited', doc: 'A.ai' }]);
    expect(diff({ ...base, saved: false }, base)).toEqual([{ type: 'saved', doc: 'A.ai' }]);
  });
  it('a document switch reports a selection only when something is selected there', () => {
    expect(diff(base, { ...base, doc: 'B.ai', docs: 2 }).map((e: any) => e.type)).toEqual(['document']);
    const sel = { ...base, doc: 'B.ai', docs: 2, count: 1, items: [{ uuid: '9', type: 'PathItem', name: '' }] };
    expect(diff(base, sel).map((e: any) => e.type)).toEqual(['document', 'selection']);
  });
  it('selection changes by uuid, and text cursor moves', () => {
    const one = { ...base, count: 1, items: [{ uuid: '7', type: 'PathItem', name: '' }] };
    expect(diff(base, one)).toEqual([{ type: 'selection', doc: 'A.ai', count: 1, items: one.items }]);
    expect(diff(one, { ...one })).toEqual([]);
    const t1 = { ...one, text: { uuid: '7', text: 'Hel' } };
    expect(diff(t1, { ...one, text: { uuid: '7', text: 'Hello' } })[0].type).toBe('selection');
  });
  it('a failed snapshot produces no events', () => expect(diff(base, { error: 'x' })).toEqual([]));
});

describe('panel socket', () => {
  it('writes a private discovery file and removes it on stop', () => {
    const f = panelFile(home);
    const info = JSON.parse(readFileSync(f, 'utf8'));
    expect(info.port).toBeGreaterThan(0);
    expect(info.token).toHaveLength(48);
    if (process.platform !== 'win32') expect(statSync(f).mode & 0o777).toBe(0o600);
    panel.stop();
    expect(existsSync(f)).toBe(false);
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home }); // afterEach stops it
  });

  it('runs scripts through the panel, one at a time, in order', async () => {
    makeT();
    const rs = await Promise.all([T!.js('a'), T!.js('b'), T!.js('Січень')]);
    // non-ASCII leaves as \uXXXX escapes, as with the OS bridges
    expect(rs.map((r) => r.result)).toEqual(['ran:a', 'ran:b', 'ran:\\u0421\\u0456\\u0447\\u0435\\u043d\\u044c']);
    expect(T!.connected).toBe(true);
    expect(T!.panelVersion).toBe('9.9.9');
    expect(T!.spawns).toBe(0); // the OS bridge was never started
  });

  it('sends new messages only to the selected assistant and one connection per explicit choice', async () => {
    const connect = (agent?: PanelOptions['agent']) => new PanelTransport({ file: panelFile(home), retryMs: 0, agent });
    const external = connect();
    const codex = connect('codex');
    const firstClaude = connect('claude');
    const lastClaude = connect('claude');
    const transports = [external, codex, firstClaude, lastClaude];
    try {
      await Promise.all([external.ensure(), codex.ensure()]);
      expect(panel.setAgent('claude')).toBe(true);
      expect(panel.info()).toMatchObject({ agent: 'claude', clients: 2, chatClients: 0, agentClients: { codex: 1, claude: 0 } });
      expect(panel.message('Wait for Claude')).toBe(false);
      expect(panel.info().chat).toEqual([]);

      await firstClaude.ensure();
      await lastClaude.ensure();
      expect(panel.info()).toMatchObject({ chatClients: 1, agentClients: { codex: 1, claude: 2 } });
      expect(panel.message('Claude only')).toBe(true);
      expect(panel.setAgent('codex')).toBe(true);
      expect(panel.message('Codex only')).toBe(true);
      expect(panel.setAgent('auto')).toBe(true);
      expect(panel.message('All connected clients')).toBe(true);
      await Promise.all(transports.map((transport) => transport.history()));
      expect(transports.map((transport) => transport.events.since(0, ['message']).map((event) => event.text))).toEqual([
        ['All connected clients'],
        ['Codex only', 'All connected clients'],
        ['All connected clients'],
        ['Claude only', 'All connected clients'],
      ]);

      lastClaude.stop();
      expect(await until(() => panel.info().agentClients.claude === 1)).toBe(true);
      panel.setAgent('claude');
      expect(panel.message('Claude fallback')).toBe(true);
      await firstClaude.history();
      expect(firstClaude.events.since(0, ['message']).at(-1)?.text).toBe('Claude fallback');
    } finally {
      for (const transport of transports) transport.stop();
    }
  });

  it('reports a script that threw in the panel engine', async () => {
    makeT();
    const r = await T!.js('throw');
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/failed in Illustrator/);
  });

  it('drops a client with a wrong token', async () => {
    const f = panelFile(home);
    const good = JSON.parse(readFileSync(f, 'utf8'));
    writeFileSync(f, JSON.stringify({ ...good, token: 'x'.repeat(48) }));
    makeT();
    expect(await T!.ensure()).toBe(false);
    expect(panel.info().clients).toBe(0);
  });

  it('falls back to the OS bridge when the panel is not open', async () => {
    panel.stop();
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home: join(home, 'other') });
    makeT();
    const r = await T!.js('echo:hi');
    expect(r).toMatchObject({ ok: true, result: 'hi' });
    expect(T!.connected).toBe(false);
    expect(T!.spawns).toBe(1);
  });

  it('pushes selection, edit and document events; marks changes right after an agent call', async () => {
    makeT();
    await T!.ensure();
    await until(() => panel.info().state !== null);
    world.count = 1; world.items = [{ uuid: '42', type: 'TextFrame', name: 'Headline' }];
    expect(await until(() => T!.events.since(0, ['selection']).length > 0)).toBe(true);
    const sel = T!.events.since(0, ['selection'])[0];
    expect(sel).toMatchObject({ type: 'selection', count: 1, items: [{ uuid: '42' }] });
    expect(sel.after_agent).toBeUndefined();
    expect(T!.state).toMatchObject({ doc: 'A.ai', count: 1 });

    await T!.js('modify');
    world.saved = false;
    expect(await until(() => T!.events.since(0, ['edited']).length > 0)).toBe(true);
    expect(T!.events.since(0, ['edited'])[0].after_agent).toBe(true);

    world.doc = 'B.ai'; world.docs = 2; world.count = 0; world.items = []; // B.ai has unsaved changes too
    expect(await until(() => T!.events.since(0, ['document']).length > 0)).toBe(true);
    expect(T!.events.since(0, ['document'])[0]).toMatchObject({ doc: 'B.ai', saved: false });
    expect(T!.state).toMatchObject({ doc: 'B.ai', saved: false, count: 0, items: [] });
  });

  it('sends the current state once the first snapshot arrives, before anything changes', async () => {
    makeT();
    await T!.ensure();
    expect(await until(() => T!.state !== null)).toBe(true);
    expect(T!.state).toMatchObject({ doc: 'A.ai', count: 0 });
    expect(T!.events.since(0, ['selection', 'document'])).toEqual([]);
  });

  it('defers both timed and host-triggered snapshots during resize, without holding up agent scripts', async () => {
    makeT();
    await T!.ensure();
    expect(await until(() => T!.state !== null)).toBe(true);
    for (const step of [1, 2, 3]) {
      panel.deferSnapshot();
      world.count = step;
      panel.poke();
      await sleep(35);
      expect(T!.events.since(0, ['selection'])).toEqual([]);
    }
    expect(await T!.js('during resize')).toMatchObject({ ok: true, result: 'ran:during resize' });
    expect(await until(() => (T!.state as any)?.count === 3)).toBe(true);
    expect(T!.events.since(0, ['selection']).map((event) => event.count)).toEqual([3]);
  });

  it('skips startup, connection, host, and timed snapshots while a button is held, then refreshes on release', async () => {
    panel.stop();
    let pressed = true;
    let snapshots = 0;
    panel = createPanel({
      home, snapshot: SNAP, pollMs: 800,
      mousePressed: async () => pressed,
      evalScript: (code: string, cb: (r: string) => void) => {
        if (code === SNAP) snapshots++;
        fakeEval(code, cb);
      },
    });
    await panel.start();
    makeT();
    await T!.ensure();
    panel.poke();
    await sleep(850); // Check beyond a full regular poll interval.
    expect(snapshots).toBe(0);
    expect(T!.state).toBeNull();
    expect(await T!.js('during drag')).toMatchObject({ ok: true, result: 'ran:during drag' });

    world.count = 1;
    pressed = false;
    expect(await until(() => (T!.state as any)?.count === 1, 400)).toBe(true);
    expect(snapshots).toBe(1);

    world.count = 2;
    expect(await until(() => (T!.state as any)?.count === 2)).toBe(true);
  });

  it('discards a snapshot when a button is pressed before Illustrator returns it', async () => {
    panel.stop();
    let pressed = false;
    let capture = false;
    let reply: ((r: string) => void) | undefined;
    panel = createPanel({
      home, snapshot: SNAP, pollMs: 800,
      mousePressed: async () => pressed,
      evalScript: (code: string, cb: (r: string) => void) => {
        if (code === SNAP && capture) { reply = cb; return; }
        fakeEval(code, cb);
      },
    });
    await panel.start();
    makeT();
    await T!.ensure();
    expect(await until(() => (T!.state as any)?.count === 0)).toBe(true);

    capture = true;
    panel.poke();
    expect(await until(() => Boolean(reply))).toBe(true);
    pressed = true;
    reply!(JSON.stringify({ ...world, count: 1 }));
    await sleep(100);
    expect((T!.state as any)?.count).toBe(0);
    expect(T!.events.since(0, ['selection'])).toEqual([]);

    capture = false;
    world.count = 2;
    pressed = false;
    expect(await until(() => (T!.state as any)?.count === 2, 400)).toBe(true);
    expect(T!.events.since(0, ['selection']).map((event) => event.count)).toEqual([2]);
  });

  it('keeps automatic snapshots out of a color picker after mouse release', async () => {
    panel.stop();
    let pressed = false;
    let dialogOpen = false;
    let snapshots = 0;
    panel = createPanel({
      home, snapshot: SNAP, pollMs: 50,
      mousePressed: async () => pressed || dialogOpen,
      evalScript: (code: string, cb: (r: string) => void) => {
        if (code === SNAP) snapshots++;
        fakeEval(code, cb);
      },
    });
    await panel.start();
    makeT();
    await T!.ensure();
    expect(await until(() => T!.state !== null)).toBe(true);

    const before = snapshots;
    pressed = true;
    dialogOpen = true;
    panel.poke();
    await sleep(75);
    pressed = false;
    panel.poke();
    await sleep(150);
    expect(snapshots).toBe(before);

    dialogOpen = false;
    world.saved = false;
    expect(await until(() => T!.events.since(0, ['edited']).length === 1)).toBe(true);
    expect(T!.state).toMatchObject({ saved: false });
  });

  it('pausing stops events; the designer decides', async () => {
    makeT();
    await T!.ensure();
    await until(() => panel.info().state !== null);
    panel.setSharing(false);
    expect(await until(() => T!.events.since(0, ['paused']).length > 0)).toBe(true);
    const n = T!.events.last;
    world.count = 3;
    await sleep(100);
    expect(T!.events.since(n)).toEqual([]);
    expect(T!.state).toBeNull();
  });

  it('a closed panel fails the pending call and is reported', async () => {
    makeT();
    await T!.ensure();
    const slow = T!.js('x');
    panel.stop();
    const r = await slow;
    // the call either got its answer before the socket closed, or fails with the panel message
    if (!r.ok) expect(r.error).toMatch(/panel closed/);
    expect(await until(() => T!.events.since(0, ['panel']).some((e) => e.connected === false))).toBe(true);
    expect(T!.connected).toBe(false);
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home });
  });
});

describe('panel chat', () => {
  it('sends and restores an image-only chat message and retrieves the original bytes by conversation', async () => {
    makeT();
    await T!.ensure();
    const key = panel.newChat();
    expect(() => panel.message('invalid draft', { name: 'invalid.png', bytes: Buffer.from('text') })).toThrow(/format/);
    expect(panel.info().chat).toEqual([]);
    expect(panel.message('', { name: '批注.png', bytes: PNG })).toBe(true);
    expect(await until(() => T!.events.since(0, ['message']).length > 0)).toBe(true);
    const event = T!.events.since(0, ['message'])[0];
    const id = String(event.messageId);
    expect(event).toMatchObject({ chatKey: key, text: '', image: { name: '批注.png', mimeType: 'image/png' } });
    expect(event.image).not.toHaveProperty('data');
    expect(panel.info().chatTitle).toBe('批注.png');
    expect(readFileSync(fileURLToPath(panel.imageURL(id)))).toEqual(PNG);
    expect(await T!.chatImage(id, panel.newChat())).toBeNull();

    T!.stop();
    panel.stop();
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home });
    await panel.start();
    makeT();
    const { server } = createServer({ transport: T! });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    try {
      expect((await T!.history(key))?.items[0]).toMatchObject({ messageId: id, image: event.image });
      expect(await client.callTool({ name: 'events', arguments: { image: id, chat_key: key } })).toMatchObject({
        content: [{ type: 'image', mimeType: 'image/png', data: PNG.toString('base64') }],
      });
    } finally { await client.close(); }
  });

  it('the designer writes from the panel; the agent gets a message event (UTF-8 intact)', async () => {
    await until(() => panel.info().doc === 'A.ai'); // the panel's first look at the document (start-up)
    expect(panel.message('make it bolder')).toBe(false); // no agent connected: nothing sent
    makeT();
    await T!.ensure();
    expect(panel.message('  ')).toBe(false);
    expect(panel.message('Зроби заголовок жирнішим')).toBe(true);
    expect(await until(() => T!.events.since(0, ['message']).length > 0)).toBe(true);
    expect(T!.events.since(0, ['message'])[0]).toMatchObject({ type: 'message', text: 'Зроби заголовок жирнішим' });
    expect(panel.info().chat.at(-1)).toMatchObject({ type: 'message' });
  });

  it("the agent's say shows in the panel only", async () => {
    await until(() => panel.info().doc === 'A.ai');
    makeT();
    expect(await T!.say('Done — the headline is bold. Ціль досягнута.')).toBe(true);
    expect(panel.info().chat.at(-1)).toMatchObject({ type: 'agent', text: 'Done — the headline is bold. Ціль досягнута.' });
    expect(panel.info().recent.some((e: any) => e.type === 'agent')).toBe(false); // chat stays out of the event list
    expect(T!.events.since(0, ['message'])).toEqual([]);
  });

  it('events {say, wait, types: [message]}: answer, then wait for the next request', async () => {
    makeT();
    const { server } = createServer({ transport: T! });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await T!.ensure();
    const cursor = T!.events.last;
    setTimeout(() => panel.message('now the sun'), 50);
    const r: any = await client.callTool({ name: 'events', arguments: { since: cursor, say: 'What next?', wait: 5, types: ['message'] } });
    const body = JSON.parse(r.content[0].text);
    expect(body.said).toBe(true);
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toMatchObject({ type: 'message', text: 'now the sun' });
    expect(panel.info().chat.map((e: any) => e.type)).toEqual(['agent', 'message']);
    await client.close();
  });
});

describe('chat history for the agent (sessions continue)', () => {
  it('a fresh agent session gets the conversation so far: handshake chat and events {history}', async () => {
    await until(() => panel.info().doc === 'A.ai');
    makeT();
    await T!.ensure();
    panel.message('make the headline serif');
    await T!.say('Done: Georgia.');
    expect(await until(() => panel.info().chat.length === 2)).toBe(true);
    T!.stop(); T = null;

    // a new server/agent session connects: the conversation comes with the handshake
    const T2 = (T = new PanelTransport({ file: panelFile(home), retryMs: 0, command: process.execPath, args: [FAKE_BRIDGE] }));
    expect(await T2.ensure()).toBe(true);
    expect(T2.chat).toMatchObject({ key: 'A.ai', name: 'A.ai' });
    expect(T2.chat!.items.map((e) => e.text)).toEqual(['make the headline serif', 'Done: Georgia.']);

    // and events {history: true} returns it on demand, with the document's name
    const { server } = createServer({ transport: T2 });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    const other = panel.newChat();
    const r: any = await client.callTool({ name: 'events', arguments: { history: true, chat_key: 'A.ai' } });
    const body = JSON.parse(r.content[0].text);
    expect(body.chat).toMatchObject({ key: 'A.ai', doc: 'A.ai' });
    expect(body.chat.items.map((e: any) => [e.type, e.text])).toEqual([['message', 'make the headline serif'], ['agent', 'Done: Georgia.']]);
    await client.callTool({ name: 'events', arguments: { say: 'Continue from Georgia.', chat_key: 'A.ai' } });
    expect(panel.info()).toMatchObject({ chatKey: other, chat: [] });
    expect((await T2.history('A.ai'))?.items.at(-1)?.text).toBe('Continue from Georgia.');
    const r2: any = await client.callTool({ name: 'events', arguments: {} });
    expect(JSON.parse(r2.content[0].text).chat).toBeUndefined(); // only on request
    await client.close();
  });

  it('creates multiple conversations in one document and routes replies to the originating conversation', async () => {
    await until(() => panel.info().doc === 'A.ai');
    makeT();
    await T!.ensure();
    const first = panel.newChat();
    panel.message('第一稿');
    const second = panel.newChat();
    panel.message('第二稿');
    expect(await until(() => T!.events.since(0, ['message']).length === 2)).toBe(true);
    const [original, current] = T!.events.since(0, ['message']);
    expect(original).toMatchObject({ chatKey: first, text: '第一稿' });
    expect(current).toMatchObject({ chatKey: second, text: '第二稿' });
    expect(original.messageId).not.toBe(current.messageId);
    await T!.activity('thinking', first);
    expect(panel.info().activity).toBe('unread');
    await T!.say('回复第一稿', first, String(original.messageId));
    expect(panel.info().chat.map((entry: any) => entry.text)).toEqual(['第二稿']);
    expect(panel.selectChat('missing')).toBe(false);
    expect(panel.selectChat(first)).toBe(true);
    expect(panel.info().chat.at(-1)).toMatchObject({ text: '回复第一稿', replyTo: original.messageId });
    expect(panel.info().sessions).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: first, name: 'A.ai', title: '第一稿' }),
      expect.objectContaining({ key: second, name: 'A.ai', title: '第二稿' }),
    ]));
  });

  it('loads legacy chat, restores the selected session after restart, and follows documents on demand', async () => {
    const file = join(home, '.chandelier', 'chats.json');
    panel.stop();
    writeFileSync(file, JSON.stringify({ 'A.ai': { name: 'A.ai', t: 42, items: [{ type: 'message', text: 'legacy', t: 42 }] } }));
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home });
    await panel.start();
    expect(await until(() => panel.info().chatTitle === 'legacy')).toBe(true);
    const extra = panel.newChat();
    panel.selectChat('A.ai');
    panel.stop();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ version: 2, selected: 'A.ai' });
    world.doc = 'B.ai';
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home });
    await panel.start();
    expect(await until(() => panel.info().doc === 'B.ai')).toBe(true);
    expect(panel.info()).toMatchObject({ chatKey: 'A.ai', chatTitle: 'legacy', otherDoc: true });
    expect(panel.info().sessions.map((session: any) => session.key)).toEqual([extra, 'A.ai']);
    panel.selectChat(null);
    expect(panel.info()).toMatchObject({ chatKey: 'B.ai', otherDoc: false, chat: [] });
  });
});

describe('chat history, one per document', () => {
  it('each document has its own chat; the answer goes to the document it answers; kept across restarts', async () => {
    makeT();
    await T!.ensure();
    await until(() => panel.info().doc === 'A.ai');
    panel.message('make it red');                       // about A.ai
    world.doc = 'B.ai'; world.docs = 2;                 // the designer switches before the agent answers
    panel.poke();
    await until(() => panel.info().doc === 'B.ai');
    expect(panel.info().chat).toEqual([]);              // B.ai has its own (empty) chat
    await T!.say('Done: A is red.');                    // answers the message about A.ai
    expect(panel.info().chat).toEqual([]);
    panel.message('and here?');
    expect(panel.info().chat.map((e: any) => e.text)).toEqual(['and here?']);
    world.doc = 'A.ai'; panel.poke();
    await until(() => panel.info().doc === 'A.ai');
    expect(panel.info().chat.map((e: any) => e.text)).toEqual(['make it red', 'Done: A is red.']);

    const f = join(home, '.chandelier', 'chats.json');
    expect(await until(() => existsSync(f))).toBe(true);
    if (process.platform !== 'win32') expect(statSync(f).mode & 0o777).toBe(0o600);
    T!.stop(); T = null;
    panel.stop();
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home, pollMs: 20 });
    await panel.start();                                // looks at the document once, with no agent connected
    expect(await until(() => panel.info().doc === 'A.ai')).toBe(true);
    expect(panel.info().chat.map((e: any) => e.text)).toEqual(['make it red', 'Done: A is red.']);
  });

  it('a saved document is keyed by its file, so two files with the same name keep separate chats', async () => {
    (world as any).path = '/jobs/one/Poster.ai'; world.doc = 'Poster.ai';
    panel.poke();
    await until(() => panel.info().doc === 'Poster.ai');
    makeT(); await T!.ensure();
    panel.message('first poster');
    (world as any).path = '/jobs/two/Poster.ai';
    panel.poke();
    await until(() => panel.info().chat.length === 0);
    expect(panel.info().doc).toBe('Poster.ai');
    expect(panel.info().chat).toEqual([]);
  });
});

describe('panel activity (the "thinking" line)', () => {
  it('unread → thinking when the agent gets the message → cleared by its answer; working while scripts run', async () => {
    panel.stop();
    panel = createPanel({ evalScript: fakeEval, snapshot: SNAP, home, pollMs: 20, version: '9.9.9', workingHoldMs: 60 });
    await panel.start();
    makeT();
    const { server } = createServer({ transport: T! });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await T!.ensure();
    expect(panel.info().activity).toBe('');
    panel.message('make it red');
    expect(panel.info().activity).toBe('unread');
    await until(() => T!.events.since(0, ['message']).length > 0); // the message crossed the socket
    expect(panel.info().activity).toBe('unread'); // delivered, but not yet handed to the agent
    await client.callTool({ name: 'events', arguments: { since: 0, types: ['message'] } });
    expect(panel.info().activity).toBe('thinking');
    const run = T!.js('slow');
    expect(await until(() => panel.info().activity === 'working')).toBe(true);
    await run;
    await client.callTool({ name: 'events', arguments: { say: 'Done', since: T!.events.last } });
    expect(await until(() => panel.info().activity === '', 1000)).toBe(true); // the answer ended thinking, working hold expired
    await client.close();
  });
});

describe('unread messages are never skipped', () => {
  it('a message written before the agent first calls events is still returned (found in the fresh-agent trial)', async () => {
    makeT();
    const { server } = createServer({ transport: T! });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    await T!.ensure();
    panel.message('make this blue');
    await until(() => T!.events.since(0, ['message']).length > 0);
    world.count = 1; world.items = [{ uuid: '9', type: 'PathItem', name: 'Sun' }]; // a later selection event
    await until(() => T!.events.since(0, ['selection']).length > 0);
    const call = async (args: object) => JSON.parse(((await client.callTool({ name: 'events', arguments: args })) as any).content[0].text);
    const first = await call({ say: 'Hi, listening', wait: 5, types: ['message'] }); // no since: starts "now"
    expect(first.events.map((e: any) => e.text)).toEqual(['make this blue']);
    const again = await call({ since: first.next, wait: 0.1, types: ['message'] });
    expect(again.events).toEqual([]); // read once
    await client.close();
  });
});

describe('channel mode (Claude Code channels)', () => {
  it('pushes panel messages into the session with the selection, not into events; next call = thinking', async () => {
    makeT();
    await T!.ensure();
    const { server } = createServer({ transport: T!, channel: true });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    const pushed: any[] = [];
    client.fallbackNotificationHandler = async (n: any) => { if (n.method === 'notifications/claude/channel') pushed.push(n.params); };
    await client.connect(b);
    expect((client.getServerCapabilities() as any).experimental).toEqual({ 'claude/channel': {} });
    expect(client.getInstructions()).toMatch(/<channel source=/);
    panel.setAgent('claude');
    expect(await until(() => panel.info().chatClients === 1)).toBe(true);
    world.count = 1; world.items = [{ uuid: '683', type: 'TextFrame', name: 'Headline' }];
    await until(() => (T!.state as any)?.count === 1);
    panel.message('make this red');
    expect(await until(() => pushed.length > 0)).toBe(true);
    expect(pushed[0]).toEqual({ content: 'make this red', meta: { doc: 'A.ai', selection: '1: Headline (TextFrame, uuid 683)', chat_key: 'A.ai' } });
    panel.message('', { name: 'Screenshot', bytes: PNG });
    expect(await until(() => pushed.length === 2)).toBe(true);
    expect(pushed[1]).toMatchObject({ content: '[Image attached]', meta: { image_message_id: panel.info().chat.at(-1).messageId } });
    expect(T!.events.since(0, ['message'])).toEqual([]); // delivered once, through the channel
    expect(panel.info().activity).toBe('unread'); // no proof yet that a session got it
    await client.callTool({ name: 'events', arguments: { say: 'Done: it is red.' } });
    expect(await until(() => panel.info().chat.at(-1)?.type === 'agent')).toBe(true);
    await client.close();
  });

  it('is off without the flag: no channel capability, messages stay in events', async () => {
    makeT();
    const { server } = createServer({ transport: T!, channel: false });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    expect((client.getServerCapabilities() as any).experimental).toBeUndefined();
    await client.close();
  });
});

describe('event log', () => {
  it('long-polls until an event arrives, or times out empty', async () => {
    const log = new EventLog();
    const t0 = Date.now();
    setTimeout(() => log.push({ type: 'selection', count: 1 }), 50);
    const got = await log.wait(0, 2000);
    expect(got).toHaveLength(1);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await log.wait(log.last, 30)).toEqual([]);
  });
  it('filters by type and keeps the newest 200', () => {
    const log = new EventLog();
    for (let i = 0; i < 250; i++) log.push({ type: i % 2 ? 'selection' : 'edited' });
    expect(log.since(0)).toHaveLength(200);
    expect(log.since(240, ['edited']).map((e) => e.seq)).toEqual([241, 243, 245, 247, 249]);
  });
});

describe('events tool', () => {
  it('is listed only with the panel transport and returns events with a cursor', async () => {
    makeT();
    const { server } = createServer({ transport: T! });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(b);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain('events');

    await T!.ensure();
    await until(() => panel.info().state !== null);
    const first: any = await client.callTool({ name: 'events', arguments: {} });
    const cursor = JSON.parse(first.content[0].text).next;
    setTimeout(() => { world.count = 1; world.items = [{ uuid: '5', type: 'PathItem', name: 'Logo' }]; }, 50);
    const r: any = await client.callTool({ name: 'events', arguments: { since: cursor, wait: 5, types: ['selection'] } });
    const body = JSON.parse(r.content[0].text);
    expect(body.events[0]).toMatchObject({ type: 'selection', items: [{ uuid: '5', name: 'Logo' }] });
    expect(body.next).toBe(body.events[0].seq);
    expect(body.panel).toBe('connected');
    await client.close();

    const plain = createServer({ transport: new (await import('../../src/transport/transport.js')).Transport() });
    expect([...plain.ctx.tools.keys()]).not.toContain('events');
  });
});

describe('snapshot.jsx (runs inside Illustrator every poll tick)', () => {
  const src = readFileSync(fileURLToPath(new URL('../../src/cep/host/snapshot.jsx', import.meta.url)), 'utf8');
  const run = (app: object) => JSON.parse(require('node:vm').runInNewContext(src, { app }));
  it('no document', () => expect(run({ documents: { length: 0 } })).toEqual({ doc: null, path: '', docs: 0, saved: true, count: 0, items: [] }));
  it('selected items: first 10, with uuids, names and text', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ uuid: String(100 + i), typename: i ? 'PathItem' : 'TextFrame', name: i ? '' : 'Заголовок "1"', contents: 'Hello\nworld' }));
    const s = run({ documents: { length: 2 }, activeDocument: { name: 'Poster.ai', saved: false, selection: items } });
    expect(s).toMatchObject({ doc: 'Poster.ai', docs: 2, saved: false, count: 12 });
    expect(s.items).toHaveLength(10);
    expect(s.items[0]).toEqual({ uuid: '100', type: 'TextFrame', name: 'Заголовок "1"', text: 'Hello\nworld' });
  });
  it('text cursor inside a frame', () => {
    const frame = { uuid: '7', name: 'Title' };
    const s = run({ documents: { length: 1 }, activeDocument: { name: 'A.ai', saved: true, selection: { typename: 'TextRange', contents: 'abc', story: { textFrames: [frame] } } } });
    expect(s).toMatchObject({ count: 1, items: [{ uuid: '7', type: 'TextFrame', name: 'Title' }], text: { uuid: '7', text: 'abc' } });
  });
  it('an error becomes {error}', () => expect(run({ get documents(): never { throw new Error('busy'); } })).toEqual({ error: 'busy' }));
});
