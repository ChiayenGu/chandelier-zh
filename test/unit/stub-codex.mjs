// Stand-in for `codex exec` in the bridge test: reads the prompt from stdin, writes a final message to the -o file.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const outIdx = argv.indexOf('-o');
const out = outIdx >= 0 ? argv[outIdx + 1] : null;
const imageIdx = argv.indexOf('--image');
const image = imageIdx >= 0 ? readFileSync(argv[imageIdx + 1]).toString('base64') : '';

const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const prompt = Buffer.concat(chunks).toString('utf8');
const msg = (prompt.match(/"""\r?\n([\s\S]*?)\r?\n"""/) || [null, '(no message)'])[1].trim();
const history = prompt.match(/^HISTORY_JSON (.+)$/m);
const mode = argv.includes('--dangerously-bypass-approvals-and-sandbox') ? 'yolo' : argv.includes('--approve-for-me') ? 'approve' : 'none';

if (process.env.STUB_MODE_FILE) appendFileSync(process.env.STUB_MODE_FILE, mode + '\n');
await new Promise((r) => setTimeout(r, 150));
if (out) writeFileSync(out, `收到：${msg}${history ? '\n' + history[1] : ''}${image ? '\nIMAGE ' + image : ''}`, 'utf8');
process.exit(0);
