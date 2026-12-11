import { z } from 'zod';
import type { ToolDef } from './types.js';
import { text, fail } from './types.js';
import { PanelTransport } from '../transport/panel.js';

// Panel MVP (phase 8): only listed when CHANDELIER_TRANSPORT=panel, so the default tool list doesn't grow.
export const events: ToolDef = {
  name: 'events',
  description: `What the designer does in Illustrator, reported by the Chandelier panel: selection (count, first 10 items with uuids — usable as refs — names, text), document (active document changed, opened, closed), saved, edited, message (text the designer wrote to you in the panel: treat it as their request; "this"/"it" = the current selection), panel (connected/disconnected), paused/resumed (the designer stopped or resumed sharing).
Returns {events, next, state}: state = current document and selection. Pass since = the previous next to get only newer events; wait = seconds to block until one arrives (max 300) — e.g. "select the headline and I'll fix it". after_agent: true marks a change that followed your own call.
say = text shown to the designer in the panel (an answer, a question, "done"), sent before waiting. To work from the panel: loop events {since, wait: 300, types: ["message"]} → do the request → events {since, say: "…", wait: 300, types: ["message"]}.
history: true returns the selected panel conversation. Set chat_key to the message event's chatKey when reading history or replying, so you use the right conversation even if the designer switches.
If a message has an image, call events {image: messageId, chat_key: chatKey} to see the attached image before acting on its annotations.`,
  shape: {
    since: z.number().int().min(0).optional(),
    wait: z.number().min(0).max(300).optional(),
    types: z.array(z.enum(['selection', 'document', 'saved', 'edited', 'message', 'panel', 'paused', 'resumed'])).optional(),
    say: z.string().min(1).max(2000).optional(),
    history: z.boolean().optional(),
    chat_key: z.string().optional(),
    image: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  },
  async run(a, { T }) {
    if (!(T instanceof PanelTransport)) return fail('Events need the Chandelier panel: start the server with CHANDELIER_TRANSPORT=panel and open Window > Extensions > Chandelier in Illustrator.');
    if (a.image) {
      const image = await T.chatImage(a.image, a.chat_key);
      if (!image) return fail('The chat image is not available. Check the message ID, conversation, and panel connection.');
      return { content: [{ type: 'image', data: image.data, mimeType: image.mimeType }] };
    }
    await T.ensure();
    const said = a.say ? await T.say(a.say, a.chat_key) : undefined;
    // the panel's "thinking" line: waiting = listening; handing over the designer's message = thinking
    if (a.wait) await T.activity('listening');
    const since = a.since ?? T.events.last;
    // the designer's messages are never skipped: one written before this call (or before the first) is still returned
    const wantsMessages = !a.types?.length || a.types.includes('message');
    const unread = wantsMessages ? T.events.since(T.messagesRead, ['message']).filter((e) => e.seq <= since) : [];
    const evs = unread.length
      ? [...unread, ...T.events.since(since, a.types)]
      : await T.events.wait(since, (a.wait ?? 0) * 1000, a.types);
    const read = evs.filter((e) => e.type === 'message');
    if (read.length) {
      T.messagesRead = Math.max(T.messagesRead, ...read.map((e) => e.seq));
      const lastKey = read[read.length - 1].chatKey;
      await T.activity('thinking', typeof lastKey === 'string' ? lastKey : undefined);
    }
    const body: Record<string, unknown> = { ...(said === undefined ? {} : { said }), events: evs, next: evs.length ? Math.max(since, evs[evs.length - 1].seq) : Math.max(since, T.events.last), state: T.state, panel: T.connected ? 'connected' : 'not connected' };
    if (a.history) {
      const chat = await T.history(a.chat_key);
      if (chat) body.chat = { key: chat.key, title: chat.title, doc: chat.name, items: chat.items };
    }
    if (!T.connected) body.hint = 'Open Window > Extensions > Chandelier in Illustrator (install it once with node scripts/cep/install.mjs).';
    return text(body);
  },
};
