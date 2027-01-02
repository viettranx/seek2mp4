// scripts/check-spirv.mjs: the parts that need no compiler. CI runs the whole check.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from './parts.mjs';
import { normalized, wordsOfHeader } from '../scripts/check-spirv.mjs';

describe('check-spirv', () => {
  it('reads the committed shader and refuses anything that is not a list of words', () => {
    const text = fs.readFileSync(path.join(import.meta.dirname, '..', 'native', 'arc', 'stillhash.spv.h'), 'utf8');
    assert.equal(wordsOfHeader(text)[0], 0x07230203);
    assert.throws(() => wordsOfHeader(text.replace('0x07230203,', '0x07230203,evil(),')), /not a SPIR-V word/);
    assert.throws(() => wordsOfHeader('const uint32_t x[] = { 0x1,0x2,0x3,0x4,0x5,0x6 };'), /not a SPIR-V header/);
  });

  it('ignores ids, names and comments, but not an instruction', () => {
    const a = '; Version: 1.3\nOpName %4 "main"\n%7 = OpTypeInt 32 0\n%9 = OpConstant %7 3';
    const b = '; Version: 1.3; other tool\nOpName %8 "m"\n%2 = OpTypeInt 32 0\n%3 = OpConstant %2 3';
    assert.deepEqual(normalized(a), normalized(b));
    assert.notDeepEqual(normalized(a), normalized(b.replace('%2 3', '%2 4')));
    assert.notDeepEqual(normalized(a), normalized(b.replace('OpConstant %2', 'OpConstant %3')));
  });
});
