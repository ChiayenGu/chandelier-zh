// Builds the MCP server: one McpServer, tools from src/tools, a shared context (transport + runtime).
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { mkdtempSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Transport } from './transport/transport.js';
import { PanelTransport } from './transport/panel.js';
import { events } from './tools/events.js';
import { Runtime } from './runtime.js';
import { TOOLS } from './tools/index.js';
import { fail, ArgError, type Ctx, type ToolDef } from './tools/types.js';
import { respond, runStep } from './tools/respond.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { VERSION } from './version.js';
import { decodePng, encodePng, resize } from './image.js';
import { defaultSettings } from './settings.js';
import { profile, toolsTool } from './tools/tools_meta.js';
import { guideNames, guideText, guideSummary } from './skill.js';
import { staleSkills } from './install-skill.js';

export const INSTRUCTIONS = `chandelier drives Adobe Illustrator on this Mac (~5 ms per call).
Conventions: coordinates [x, y, w, h] from the top-left of the active artboard, y down, in points (configure: units mm/in/px, origin, artboard). Colours "cmyk(100,85,30,25)", "gray(60)", "#1e2a44", "swatch:Name", "swatch:Name@50", "gradient:Name@45", "none". Refs (one or a list): uuid, "selection", "name:Glob*", "layer:Name", "artboard:N", "@n" (an earlier batch step). Uuids change when a document is reopened.
Load only the tools a job needs (a build: documents, batch or run_script, preview). Fonts match fuzzily; call fonts only when unsure.
To look at an image or PDF file (pixel size, crop and zoom with a coordinate grid, colour samples, page box) use preview {image}, not Python/PIL, Swift or sips: nothing to install.
Build a document (aim for ~8 Illustrator calls; no status call first):
1. documents new (size, units — they become the session units, bleed, artboards, artboard_names, title).
2. One batch: swatches (global, one per colour role) + styles (one paragraph style per text role); give every text its paragraph_style, so the file can be restyled.
3. One batch of create_text / create_shape / create_path with items[] or grid (many objects per step; step artboard for other pages), duplicate_items to_artboards for repeated parts — or one run_script builder (.jsx file + args) when logic is easier in code; start it with AIA.fresh(layer) so a re-run replaces instead of adding.
4. One check call: preview {reference (when rebuilding from an image), more: [other artboards], preflight: true}; fix what content_box, differences and preflight show (one batch), check once more.
5. One finish call: documents save {path, export: [{format, path, …}]}.
Only touch documents you created or were asked to change. Leave a finished document open for the user to look at; close it only when asked or when a job opens many files (batch files closes each itself).
No Illustrator skill loaded? Read status {guide: "main"} once before a job (recreating from an image: also guide "recreate").`;

/** Run one tool: custom run(), or its runtime step. Never throws. */
export async function callTool(tool: ToolDef, args: any, ctx: Ctx): Promise<CallToolResult> {
  const t = performance.now();
  const r = await callToolInner(tool, args, ctx);
  // every positional reply says its units (a session left in pt while the agent thought mm cost a round), and the frame
  // when it isn't the default one
  const note = !r.isError && POSITIONAL.has(tool.name) && !(tool.name === 'preview' && args?.image) ? frameNote(ctx.settings, callFrames(tool.name, args)) ?? `units: ${ctx.settings.units}` : null;
  if (note) r.content.push({ type: 'text', text: note });
  const hint = longSessionHint(ctx);
  if (hint) r.content.push({ type: 'text', text: hint });
  fitImages(r);
  if (LOG) {
    // reply size: what the agent re-reads on every later request (text chars; images counted, not sized)
    const chars = r.content.reduce((n, c) => n + (c.type === 'text' ? c.text.length : 0), 0), images = r.content.filter((c) => c.type === 'image').length;
    log({ tool: tool.name, ...(typeof args?.action === 'string' ? { action: args.action } : {}), ms: Math.round((performance.now() - t) * 10) / 10, ok: !r.isError, chars, ...(images ? { images } : {}), reply: ctx.settings.reply, error: r.isError ? firstText(r).slice(0, 300) : undefined });
  }
  return r;
}

/** Long Illustrator sessions crash more often (quirks C30 on Windows, C35 on macOS; bug #33 lost a user's work after
 * 5 and 15 hours): past LONG_SESSION, suggest saving and status {restart} — at most every 30 minutes. */
export const LONG_SESSION = { min: 240, calls: 1000, every: 30 };

export function longSessionHint(ctx: Pick<Ctx, 'rt'>, now = Date.now()): string | null {
  const s = ctx.rt.session;
  if (!s || (s.min < LONG_SESSION.min && s.calls < LONG_SESSION.calls)) return null;
  const rt = ctx.rt as typeof ctx.rt & { hintAt?: number };
  if (rt.hintAt && now - rt.hintAt < LONG_SESSION.every * 60_000) return null;
  rt.hintAt = now;
  return `Illustrator has taken scripts for ${(s.min / 60).toFixed(1)} h (${s.calls} calls) since it started: long sessions crash more often, and a crash loses unsaved work. At the next pause: save the documents, then status {restart} (it reopens them).`;
}

/** Image budget of one reply (base64 characters). Claude Code drops a server that writes 16 MB without a message
 * boundary (bug #28: preview with 5 regions at 1400 px + a reference), and the API takes images up to 5 MB each. */
export const REPLY_IMAGES = { total: 6_000_000, each: 3_700_000 };

/** Shrink a reply's PNG images, all by one factor, when they pass the budget; say so in a note. */
export function fitImages(r: CallToolResult, budget = REPLY_IMAGES): void {
  const imgs = r.content.filter((c) => c.type === 'image' && c.mimeType === 'image/png') as { type: 'image'; data: string; mimeType: string }[];
  const total = imgs.reduce((n, c) => n + c.data.length, 0), biggest = Math.max(0, ...imgs.map((c) => c.data.length));
  if (!imgs.length || (total <= budget.total && biggest <= budget.each)) return;
  // PNG size goes roughly with the pixel count: scale sides by the square root, with a margin; recheck once
  let k = 0.95 * Math.sqrt(Math.min(budget.total / total, budget.each / biggest));
  for (let pass = 0; pass < 6; pass++) {
    const out = imgs.map((c) => {
      const im = decodePng(Buffer.from(c.data, 'base64'));
      return encodePng(resize(im, Math.max(16, Math.round(im.w * k)), Math.max(16, Math.round(im.h * k)))).toString('base64');
    });
    const t2 = out.reduce((n, d) => n + d.length, 0), b2 = Math.max(...out.map((d) => d.length));
    if ((t2 <= budget.total && b2 <= budget.each) || pass === 5) {
      imgs.forEach((c, i) => { c.data = out[i]; });
      r.content.push({ type: 'text', text: `images shrunk ×${k.toFixed(2)} to fit one reply (${(total / 1e6).toFixed(1)} M base64 chars over the ${(budget.total / 1e6).toFixed(0)} M budget): fewer regions or a smaller max_px per call for full size` });
      return;
    }
    k *= 0.75;
  }
}

// Tools whose arguments or results are positions in the session frame.
const POSITIONAL = new Set(['create_shape', 'create_path', 'create_text', 'artboards', 'transform_items', 'modify_items', 'get_items', 'find_items', 'place', 'batch', 'align_items', 'duplicate_items', 'get_tree', 'preview']);

/** Artboards a call measures from instead of the session frame: batch steps with artboard (step index → artboard),
 * preview of an artboard ([-1, k]: the whole call). */
export function callFrames(tool: string, args: any): [number, number][] {
  if (tool === 'batch') {
    let steps = args?.steps;
    if (!steps && typeof args?.steps_file === 'string') {
      try { const f = JSON.parse(readFileSync(resolve(args.steps_file), 'utf8')); steps = Array.isArray(f) ? f : f?.steps; } catch { /* the batch reported it */ }
    }
    return Array.isArray(steps) ? steps.flatMap((st: any, i: number) => (typeof st?.artboard === 'number' ? [[i, st.artboard] as [number, number]] : [])) : [];
  }
  if (tool === 'preview' && typeof args?.artboard === 'number' && !args.image) return [[-1, args.artboard]];
  return [];
}

/** The frame of a positional result's coordinates. A pinned configure frame is said in every positional result: agents
 * in one session share one server, so one agent's configure {artboard: 2} silently moved everyone's coordinates (bug #9).
 * A call or step with its own artboard says that one (bug #22: "frame: artboard 0" on steps measured from artboard 3).
 * Default frame and no own artboard: no note. */
export function frameNote(s: Ctx['settings'], own: [number, number][] = []): string | null {
  const pinned = !(s.artboard === null && s.origin === 'artboard');
  if (!pinned && !own.length) return null;
  const shared = '(session configure, shared by every agent on this server)';
  if (s.origin === 'document') return `frame: document origin (y up), ${s.units} ${shared}`;
  if (own.length === 1 && own[0][0] === -1) return `frame: artboard ${own[0][1]}, ${s.units}`;
  if (!own.length) return `frame: artboard ${s.artboard}, ${s.units} ${shared}`;
  const by = new Map<number, number[]>();
  for (const [i, k] of own) by.set(k, [...(by.get(k) ?? []), i]);
  const span = (l: number[]) => l.reduce<number[][]>((r, i) => { const last = r[r.length - 1]; if (last && i === last[1] + 1) last[1] = i; else r.push([i, i]); return r; }, [])
    .map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(', ');
  const parts = [...by].map(([k, steps]) => `step${steps.length > 1 ? 's' : ''} ${span(steps)}: artboard ${k}`);
  return `frame (${s.units}): ${parts.join('; ')}; other steps: ${pinned ? `artboard ${s.artboard} ${shared}` : 'the active artboard'}`;
}

/** Arguments agents guess (seen in suite runs) → the real ones. */
// keys lower case without _ and -: fontSize, font_size and fontsize are one guess
const ALIASES: Record<string, string> = { move: 'dx, dy', offset: 'dx, dy', translate: 'dx, dy', angle: 'rotate', rotation: 'rotate', degrees: 'rotate', ref: 'refs', itemsref: 'refs', id: 'refs', uuid: 'refs', uuids: 'refs', items: 'refs', color: 'fill', colour: 'fill', fillcolor: 'fill', text: 'contents', fontsize: 'size', fontfamily: 'font', strokecolor: 'stroke', strokewidth: 'stroke_width', width: 'w', height: 'h', artboardindex: 'artboard', mode: 'action', op: 'action' };

/** keys a tool doesn't take → an error naming the closest ones (null when all are known) */
export function unknownArgs(tool: ToolDef, args: Record<string, unknown>): string | null {
  const known = Object.keys(tool.shape);
  const bad = Object.keys(args ?? {}).filter((k) => !known.includes(k));
  if (!bad.length) return null;
  const dist = (a: string, b: string) => {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  };
  const hint = (k: string) => {
    const al = ALIASES[k.toLowerCase().replace(/[_-]/g, '')];
    if (al && al.split(', ').every((x) => known.includes(x))) return al;
    const near = known.map((x) => [x, dist(k.toLowerCase(), x)] as const).filter(([x, d]) => d <= Math.max(2, Math.floor(x.length / 3))).sort((a, b) => a[1] - b[1]);
    return near.length ? near[0][0] : null;
  };
  return bad.map((k) => { const h = hint(k); return `unknown argument "${k}"${h ? ` (did you mean ${h}?)` : ''}`; }).join('; ') + `. ${tool.name} takes: ${known.join(', ')}.`;
}

async function callToolInner(tool: ToolDef, args: any, ctx: Ctx): Promise<CallToolResult> {
  try {
    const bad = tool.name === 'tools' ? null : unknownArgs(tool, args);
    if (bad) return fail(bad);
    if (tool.run) return await tool.run(args, ctx);
    if (!tool.step) return fail(`tool ${tool.name} has no implementation`);
    return respond(await runStep(tool, args, ctx));
  } catch (e) {
    return fail(e instanceof ArgError ? e.message : String((e as Error)?.message ?? e));
  }
}

// Debug log (phase 5): CHANDELIER_LOG=debug writes one JSON line per tool call to stderr (MCP clients keep the
// server's stderr in their logs); CHANDELIER_LOG_FILE=<path> appends the lines to that file instead.
const LOG = process.env.CHANDELIER_LOG === 'debug' || !!process.env.CHANDELIER_LOG_FILE;
const firstText = (r: CallToolResult): string => String((r.content?.find((c) => c.type === 'text') as { text?: string } | undefined)?.text ?? '');
function log(entry: Record<string, unknown>): void {
  const line = JSON.stringify({ t: new Date().toISOString(), ...entry }) + '\n';
  try {
    if (process.env.CHANDELIER_LOG_FILE) appendFileSync(process.env.CHANDELIER_LOG_FILE, line);
    else process.stderr.write(line);
  } catch { /* logging never breaks a call */ }
}

/**
 * Every request of an agent re-reads the tool list, so trim what the SDK adds to each tool and nobody reads:
 * the JSON-Schema "$schema" URL and "execution" (~3 KB over 32 tools). Wraps the SDK's own tools/list handler.
 */
function slimToolList(server: McpServer): void {
  const handlers = (server.server as unknown as { _requestHandlers?: Map<string, (req: unknown, extra: unknown) => Promise<any>> })._requestHandlers;
  const original = handlers?.get('tools/list');
  if (!handlers || !original) return;
  handlers.set('tools/list', async (req, extra) => {
    const res = await original(req, extra);
    for (const t of res?.tools ?? []) {
      if (t.inputSchema) { delete t.inputSchema.$schema; delete t.inputSchema.additionalProperties; dropNoOps(t.inputSchema); }
      delete t.execution;
    }
    return res;
  });
}

/** Keywords that allow anything and so say nothing (z.record and z.any emit them): JSON object keys are always strings,
 * `additionalProperties: {}` and `items: {}` are the defaults. Validation stays in zod. */
export function dropNoOps(s: any): void {
  if (!s || typeof s !== 'object') return;
  if (Array.isArray(s)) { for (const x of s) dropNoOps(x); return; }
  const empty = (v: any) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0;
  if (s.propertyNames && Object.keys(s.propertyNames).length === 1 && s.propertyNames.type === 'string') delete s.propertyNames;
  if (empty(s.additionalProperties)) delete s.additionalProperties;
  if (empty(s.items)) delete s.items;
  for (const k of Object.keys(s)) if (k !== 'properties') dropNoOps(s[k]); else for (const p of Object.values(s.properties)) dropNoOps(p);
}

/** The Illustrator skill as resources (chandelier://skill/<name>), for clients whose agents read resources; the same
 * text as status {guide}. */
function registerSkill(server: McpServer): void {
  for (const name of guideNames()) {
    const uri = `chandelier://skill/${name}`;
    server.registerResource(`skill-${name}`, uri, {
      title: name === 'main' ? 'Illustrator skill' : `Illustrator skill: ${name}`,
      description: name === 'main' ? guideSummary() : `Part of the Illustrator skill (linked from main or recreate as ${name}.md)`,
      mimeType: 'text/markdown',
    }, () => ({ contents: [{ uri, mimeType: 'text/markdown', text: guideText(name) ?? '' }] }));
  }
}

/** A copy of the skill installed by install-skill for another server version: say so (its advice may not fit the
 * tools), and where the current text is. */
export function staleNote(stale: { path: string; version: string }[]): string {
  if (!stale.length) return '';
  return `\nThe Illustrator skill at ${stale.map((s) => `${s.path} (${s.version})`).join(', ')} is from another Chandelier version than this server (${VERSION}): where it differs, status {guide} is current. Tell the user once: npx chandelier-mcp install-skill updates it.`;
}

/** Ready-made task prompts (MCP prompts) for the two most common jobs. */
function registerPrompts(server: McpServer): void {
  server.registerPrompt('recreate_design', {
    title: 'Recreate a design from an image',
    description: 'Rebuild a flat design (poster, calendar, price list…) from a screenshot or photo as an editable, print-ready Illustrator file.',
    argsSchema: { image: z.string().describe('path of the image'), output: z.string().describe('path of the .ai to save'), notes: z.string().optional() },
  }, ({ image, output, notes }) => ({ messages: [{ role: 'user', content: { type: 'text', text:
`Recreate the design in ${image} in Illustrator as an editable CMYK document and save it as ${output}.
1. Look at the image with preview {image: "${image}", grid: true} (pixel size, content_box = the page's pixel box). Find the page format from its aspect ratio (1.414 A-series, 1.294 US Letter, 1.25 8×10 in, 1.0 square).
2. List the parts (titles, rules, grids, repeated blocks, photo areas) and the colour and text roles. Copy the structure, not the artwork: leave photos, logos and brand names out (named placeholder boxes instead) and fix obvious mistakes in the reference.
3. Measure in image pixels (preview {image, region, grid} zooms a part with labelled lines; sample: [[x, y]] gives colours) and convert with one factor (page width in points ÷ page width in pixels). Font size ≈ cap height in px ÷ 0.7 × factor.
4. documents new; one batch of global swatches (one per colour role) and paragraph styles (one per text role); then build with batches (items[] / grid) or one run_script builder. Every text gets its paragraph style; name layers and groups.
5. preview {reference: "${image}", reference_crop: the page's pixel box, preflight: true}; fix what content_box and differences show (each: kind shifted/missing/extra/changed, shift, items) and what preflight shows; compare once more.
6. documents save {path: "${output}"} (leave it open). Report what differs from the reference and why.${notes ? '\nNotes: ' + notes : ''}` } }] }));
  server.registerPrompt('print_export', {
    title: 'Print check and export',
    description: 'Preflight the active document, fix what blocks printing, and export a PDF/X-4 with bleed.',
    argsSchema: { output: z.string().describe('path of the PDF'), bleed: z.string().optional().describe('e.g. "3 mm" or "0.125 in"; default: the document bleed') },
  }, ({ output, bleed }) => ({ messages: [{ role: 'user', content: { type: 'text', text:
`Get the active Illustrator document ready for print and export it to ${output}.
1. document_info {fields: ["artboards"]}: note the colour space, artboards and bleed.
2. preflight. Fix every error (missing fonts, RGB images, overset text, white overprint) or explain why it can't be fixed; mention warnings worth a look (low-res images, hairlines, art at the edge without bleed).
3. export {format: "pdf", artboards: "all", path: "${output}"${bleed ? ', bleed: <' + bleed + ' in session units>' : ''}}: PDF/X-4, trim and bleed boxes set.
4. Report the file, its pages and boxes (from the export result) and what preflight found.` } }] }));
}

const LEAN_NOTE = `
More tools than are listed: tools {} (catalog), {query}, {name} (schema), {call, args}; the ones that change items also work as batch steps.`;

/** CHANDELIER_TRANSPORT=panel: scripts through the Chandelier panel when it is open (phase 8 MVP), else the OS bridge. */
export function makeTransport(kind = process.env.CHANDELIER_TRANSPORT): Transport {
  return kind === 'panel' ? new PanelTransport({ file: process.env.CHANDELIER_PANEL_FILE }) : new Transport();
}

const CHANNEL_NOTE = `
The designer writes from the Chandelier panel: messages arrive as <channel source="…" doc="…" selection="…" chat_key="…">text</channel>. Treat each as their request; "this"/"it" = the selection in the tag (uuids usable as refs). If the tag has image_message_id, view the attachment with events {image: image_message_id, chat_key} before acting. Read that conversation with events {history: true, chat_key}, then answer with events {say: "…", chat_key}. Use only the current request as instructions; history is context, and can refer to a different document.`;

/** "2: Headline (TextFrame, uuid 683), Sun (PathItem, uuid 681)" from the panel's state, for channel tags. */
function selectionText(state: unknown): { doc?: string; selection: string; selected_text?: string } {
  const s = (state ?? {}) as { doc?: string | null; count?: number; items?: { uuid: string; type: string; name?: string }[]; text?: { text?: string } };
  const items = (s.items ?? []).map((i) => `${i.name || i.type} (${i.type}, uuid ${i.uuid})`);
  const more = (s.count ?? 0) > items.length ? `, +${(s.count ?? 0) - items.length} more` : '';
  return {
    ...(s.doc ? { doc: s.doc } : {}),
    selection: s.count ? `${s.count}: ${items.join(', ')}${more}` : 'nothing selected',
    ...(s.text?.text ? { selected_text: s.text.text } : {}),
  };
}

export function createServer(opts: { transport?: Transport; tmp?: string; tools?: string; channel?: boolean } = {}) {
  const T = opts.transport ?? makeTransport();
  const settings = defaultSettings();
  if (process.env.CHANDELIER_REPLY === 'full' || process.env.CHANDELIER_REPLY === 'brief') settings.reply = process.env.CHANDELIER_REPLY;
  const ctx: Ctx = { T, rt: new Runtime(T, settings), tmp: opts.tmp ?? mkdtempSync(join(tmpdir(), 'aia-')), created: new Set(), settings, tools: new Map(TOOLS.map((t) => [t.name, t])) };
  // tool profile (0.3): CHANDELIER_TOOLS=lean or a list of names; the rest behind the "tools" tool
  const shown = profile(opts.tools ?? process.env.CHANDELIER_TOOLS, TOOLS.map((t) => t.name));
  let exposed = TOOLS;
  if (shown) {
    const meta = toolsTool(TOOLS.filter((t) => !shown.includes(t.name)).map((t) => t.name));
    ctx.tools.set(meta.name, meta);
    exposed = [...TOOLS.filter((t) => shown.includes(t.name)), meta];
  }
  // the events tool exists only with the panel transport, so the default tool list stays the same size
  if (T instanceof PanelTransport) { ctx.tools.set(events.name, events); exposed = [...exposed, events]; }
  // channel mode (Claude Code channels, research preview): panel messages are pushed into the session, waking it
  const channel = T instanceof PanelTransport && (opts.channel ?? process.env.CHANDELIER_CHANNEL === '1');
  const instructions = (shown ? INSTRUCTIONS + LEAN_NOTE : INSTRUCTIONS) + (channel ? CHANNEL_NOTE : '') + staleNote(staleSkills());
  const server = new McpServer({ name: 'chandelier', version: VERSION },
    { instructions, ...(channel ? { capabilities: { experimental: { 'claude/channel': {} } } } : {}) });
  if (channel) {
    const P = T as PanelTransport;
    P.setAgent('claude');
    P.messageSink = (m) => {
      // no acknowledgement exists: a session started without the channel flag drops this silently
      const meta = { ...selectionText(P.state), ...(m.chatKey === undefined ? {} : { chat_key: m.chatKey }),
        ...(m.image && m.messageId ? { image_message_id: m.messageId } : {}) };
      void server.server.notification({ method: 'notifications/claude/channel', params: { content: m.text || '[Image attached]', meta } } as never).catch(() => {});
    };
  }
  for (const tool of exposed) {
    // passthrough: unknown keys reach callTool, which refuses them with a hint (the SDK would drop them silently, and a
    // guessed name — transform_items {move} — then did nothing and cost a round to notice)
    server.registerTool(tool.name, { description: tool.description, inputSchema: z.object(tool.shape).passthrough() }, (args: unknown) => {
      if (T instanceof PanelTransport) T.noteAgentCall();
      return callTool(tool, args ?? {}, ctx);
    });
  }
  registerPrompts(server);
  registerSkill(server);
  slimToolList(server);
  return { server, ctx };
}
