// 写しのまま残す esc が、app/common.js と app/pdf.js で同じ本文である事の検査（Q-1312、D1173 の (ウ)）。
// pdf/index.html に script の行を足さない（D1173 の (イ)）ので、pdf.js は common.js の esc を読まず、同じ本文を持つ。
// 関数の本文を字で取り出して比べる。取り出せない時は落ちる（黙って通さない）。  node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// `function esc(s) { ... }` を波括弧の対応で切って返す
function escBody(rel) {
  const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  const m = /function esc\(s\) \{/.exec(src);
  assert.ok(m, `${rel}: esc の定義が見つからない`);
  const open = m.index + m[0].length - 1;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(m.index, i + 1);
  }
  assert.fail(`${rel}: esc の本文の波括弧が閉じない`);
}

test('app/common.js と app/pdf.js の esc は同じ本文', () => {
  const a = escBody('app/common.js');
  const b = escBody('app/pdf.js');
  assert.ok(a.length > 40, `esc の本文が短すぎる（取り出せていない）: ${a}`);
  assert.equal(b, a);
});
