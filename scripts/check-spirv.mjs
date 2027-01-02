// Checks that a committed SPIR-V header is what its shader source compiles to:
//   node scripts/check-spirv.mjs <shader.comp> <shader.spv.h> [...more pairs]
// Needs glslangValidator and spirv-dis. Compiler versions number their results differently and sign the
// header, so the comparison is of the disassembly with friendly names removed and ids renumbered in order
// of appearance. A different instruction, constant, decoration or order fails.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAGIC = 0x07230203;

export function wordsOfHeader(text) {
  const body = text.slice(text.indexOf('{') + 1, text.lastIndexOf('}'));
  const words = body.split(',').map((w) => w.trim()).filter(Boolean).map((w) => {
    if (!/^0x[0-9a-fA-F]{1,8}$/.test(w)) throw new Error(`not a SPIR-V word: ${w.slice(0, 40)}`);
    return Number.parseInt(w, 16);
  });
  if (words[0] !== MAGIC || words.length < 6) throw new Error('not a SPIR-V header file');
  return words;
}

export function normalized(assembly) {
  const ids = new Map();
  return assembly.split('\n').map((l) => l.trim())
    .filter((l) => l && !l.startsWith(';') && !/^Op(Source|SourceExtension|Name|MemberName|String|ModuleProcessed)\b/.test(l))
    .map((l) => l.replace(/%\w+/g, (id) => {
      if (!ids.has(id)) ids.set(id, `%${ids.size + 1}`);
      return ids.get(id);
    }));
}

function disassemble(file) {
  return normalized(execFileSync('spirv-dis', ['--raw-id', '--no-color', file], { encoding: 'utf8', maxBuffer: 1 << 26 }));
}

function check(source, header) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seek2mp4-spirv-'));
  try {
    const committed = path.join(dir, 'committed.spv'), built = path.join(dir, 'built.spv');
    fs.writeFileSync(committed, Buffer.from(Uint32Array.from(wordsOfHeader(fs.readFileSync(header, 'utf8'))).buffer));
    execFileSync('glslangValidator', ['-V', '--target-env', 'vulkan1.1', source, '-o', built], { stdio: ['ignore', 'ignore', 'inherit'] });
    execFileSync('spirv-val', ['--target-env', 'vulkan1.1', committed], { stdio: 'inherit' });
    const a = disassemble(committed), b = disassemble(built);
    const at = a.findIndex((l, i) => l !== b[i]);
    if (at === -1 && a.length === b.length) { console.log(`${header}: ${a.length} instructions, same as ${source}`); return true; }
    const i = at === -1 ? a.length : at;
    console.error(`${header} is not what ${source} compiles to. First difference, instruction ${i + 1}:\n  committed: ${a[i] ?? '(end)'}\n  source:    ${b[i] ?? '(end)'}`);
    return false;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) {
  const files = process.argv.slice(2);
  if (files.length === 0 || files.length % 2) { console.error('usage: node scripts/check-spirv.mjs <shader.comp> <shader.spv.h> [...]'); process.exit(2); }
  let ok = true;
  for (let i = 0; i < files.length; i += 2) ok = check(files[i], files[i + 1]) && ok;
  process.exit(ok ? 0 : 1);
}
