// 2026-12-26 の見直しで直した所: 差分の patch、CSV ⇔ JSON の列、全角・半角の数、画面（CRLF の位置・失敗・空のファイル・PDF）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const D = require('../lib/diff.js'), V = require('../lib/csv.js'), J = require('../lib/json.js'), K = require('../lib/kana.js');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const NO = '\\ No newline at end of file';
const patch = (a, b, o) => D.unified(D.diffLines(a, b, o));

/** unified diff を決まりどおりに当てる（行の中身と、行末の改行の有無まで見る） */
function apply(a, u) {
  const src = a.match(/[^\n]*\n|[^\n]+$/g) || [], out = [], L = u.split('\n');
  let at = 0;
  assert.equal(L.pop(), '');
  for (let i = 2; i < L.length;) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@$/.exec(L[i++]);
    assert.ok(m, L[i - 1]);
    let na = +(m[2] ?? 1), nb = +(m[4] ?? 1);
    const from = na ? +m[1] - 1 : +m[1];
    while (at < from) out.push(src[at++]);
    while (na || nb) {
      const c = L[i][0], t = L[i].slice(1) + (L[i + 1] === NO ? '' : '\n');
      i += L[i + 1] === NO ? 2 : 1;
      if (c !== '+') { assert.equal(src[at++], t); na--; }
      if (c !== '-') { out.push(t); nb--; }
    }
  }
  return out.concat(src.slice(at)).join('');
}
let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
const text = () => { const t = Array.from({ length: rnd(9) }, () => ['a', 'b', 'c', 'd', ''][rnd(5)]).join('\n'); return t && rnd(2) ? t + '\n' : t; };

test('unified: 最後の行の改行の有無だけが違えば、同じ字でも - と + の 2 行に分ける', () => {
  assert.equal(patch('x\nb', 'y\nb\n'), `--- A\n+++ B\n@@ -1,2 +1,2 @@\n-x\n-b\n${NO}\n+y\n+b\n`);
  assert.equal(patch('a\nb', 'a\nb\nc\n'), `--- A\n+++ B\n@@ -1,2 +1,3 @@\n a\n-b\n${NO}\n+b\n+c\n`);
  assert.equal(patch('x\nb', 'y\nb'), `--- A\n+++ B\n@@ -1,2 +1,2 @@\n-x\n+y\n b\n${NO}\n`);
});
test('unified: 当てると新しい方の字にぴったり戻る（乱数 3,000 組）', () => {
  for (let i = 0; i < 3000; i++) { const a = text(), b = text(); assert.equal(apply(a, patch(a, b) || `--- A\n+++ B\n`), b, JSON.stringify([a, b])); }
});
test('unified: GNU patch でも同じ（patch が在るときだけ。147 組）', { skip: spawnSync('patch', ['--version']).status === 0 ? false : 'patch が無い' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'henkan-patch-'));
  try {
    for (let n = 0; n < 147;) {
      const a = text(), b = text(), u = patch(a, b);
      if (!u) { assert.equal(a, b); continue; }
      n++;
      fs.writeFileSync(path.join(dir, 'A'), a); fs.writeFileSync(path.join(dir, 'p'), u); fs.rmSync(path.join(dir, 'O'), { force: true });
      const r = spawnSync('patch', ['--binary', '-s', '-f', '-o', 'O', 'A', 'p'], { cwd: dir, encoding: 'utf8' });
      const o = path.join(dir, 'O');
      assert.equal(fs.existsSync(o) ? fs.readFileSync(o, 'utf8') : '', b, JSON.stringify([a, b, r.stdout + r.stderr]));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('CSV → JSON: __proto__ の列・数字の見出しの順・はみ出した列', () => {
  const f = (rows, o) => V.toJson(rows, Object.assign({ header: true, indent: 0 }, o));
  assert.equal(f([['__proto__', 'a'], ['1', '2']]), '[{"__proto__":"1","a":"2"}]');
  assert.equal(f([['id', '2024', '2023'], ['x', '1', '2']]), '[{"id":"x","2024":"1","2023":"2"}]');
  assert.equal(f([['列2'], ['a', 'b']]), '[{"列2":"a","列2_2":"b"}]');
  const rows = [['a', 'b"\n'], ['1', '日本'], ['0.10'], ['-0', '3', '4']], obj = [{ a: 1, 'b"\n': '日本' }, { a: '0.10', 'b"\n': '' }, { a: -0, 'b"\n': 3, 列3: 4 }];
  for (const indent of [0, 2, 4, '\t']) assert.equal(f(rows, { indent, numbers: true }), JSON.stringify(obj, null, indent));
  assert.equal(f([['a']], { indent: 2 }), '[]');
});
test('JSON → CSV: 列の名前が重なったら別の列にする', () => {
  const t = (s) => J.toRows(J.parse(s).value).rows;
  assert.deepEqual(t('[{"a.b":1,"a":{"b":2}}]'), [['a.b', 'a.b (2)'], ['1', '2']]);
  assert.deepEqual(t('[{"a":{"b":2}},{"a.b":1},{"a.b (2)":3}]'), [['a.b', 'a.b (2)', 'a.b (2) (2)'], ['2', '', ''], ['', '1', ''], ['', '', '3']]);
  assert.deepEqual(t('[{"a":1,"a":2}]'), [['a'], ['2']]);   // 同じ名前の重なりは今までどおり後ろの値
});

test('全角・半角: 元の字ごとに 1 回だけ数える。NFKC も数える', () => {
  const N = { alnum: 'none', symbol: 'none', space: 'none', kana: 'none', hira: 'none' }, c = (t, o) => K.convert(t, Object.assign({}, N, o));
  let r = c('ｶﾞｯｺｳ', { kana: 'full', hira: 'hira' });
  assert.deepEqual([r.text, r.changed, r.pairs], ['がっこう', 4, { 'ｶﾞ→が': 1, 'ｯ→っ': 1, 'ｺ→こ': 1, 'ｳ→う': 1 }]);
  r = c('がっこうカ', { kana: 'half', hira: 'kata' });
  assert.deepEqual([r.text, r.changed, r.pairs['が→ｶﾞ']], ['ｶﾞｯｺｳｶ', 5, 1]);
  r = c('①㈱a', { nfkc: true });
  assert.deepEqual([r.text, r.changed, r.pairs['①→1'], r.pairs['㈱→(株)']], ['1(株)a', 2, 1, 1]);
  r = c('ｶﾞ𝐀が', { nfkc: true });
  assert.deepEqual([r.text, r.changed], ['ガAが', 3]);
  r = c('ＡＢ', { alnum: 'half', nfkc: true });
  assert.deepEqual([r.text, r.changed], ['AB', 2]);
  assert.deepEqual([c('ア', { kana: 'half', nfkc: true }).text, c('ア', { kana: 'half', nfkc: true }).changed], ['ア', 0]);   // 元に戻る字は数えない
});

// --- 画面（app/*.js を小さな偽の画面で） ---
function dom() {
  const els = {}, timers = [];
  const el = () => {
    const cls = new Set(), on = {}, attrs = {}, kids = {};
    let html = '';
    return {
      value: '', placeholder: '', hidden: false, checked: false, disabled: false, on, scrollTop: 0, files: null, style: {}, sel: null, made: [],
      get innerHTML() { return html; }, set innerHTML(v) { html = v; },
      get textContent() { return html.replace(/<[^>]*>/g, ''); }, set textContent(v) { html = String(v); },
      classList: { toggle: (c, f) => { if (f) cls.add(c); else cls.delete(c); }, contains: (c) => cls.has(c), add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
      addEventListener: (y, f) => { (on[y] ||= []).push(f); }, dispatchEvent(e) { (on[e.type] || []).forEach((f) => f.call(this, Object.assign({ target: this }, e))); },
      setAttribute: (a, v) => { attrs[a] = String(v); }, getAttribute: (a) => attrs[a] ?? null, hasAttribute: (a) => a in attrs,
      querySelector: (s) => (kids[s] ||= el()), querySelectorAll: () => [], after(x) { this.made.push(x); }, appendChild() {}, click() {}, remove() {}, focus() {},
      setSelectionRange(a, b) { this.sel = [a, b]; },
    };
  };
  return { els, el, timers, $: (id) => (els[id] ||= el()) };
}
function win(d, extra) {
  const w = Object.assign({
    console, WeakMap, TextDecoder, Promise, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, navigator: {},
    document: { getElementById: (id) => (id === 'henkan-worker-src' ? null : d.$(id)), body: d.el(), createElement: d.el },
    setTimeout: (f) => { d.timers.push(f); return d.timers.length; }, clearTimeout: (i) => { d.timers[i - 1] = null; },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: function () {}, Event: function (y) { this.type = y; },
    getComputedStyle: () => ({ lineHeight: '20px' }),
  }, extra);
  w.window = w; w.self = w;
  return vm.createContext(w);
}
const tick = async (d) => { for (let i = 0; i < 12; i++) { d.timers.splice(0).forEach((f) => f && f()); await new Promise((r) => setImmediate(r)); } };
function tool(name) {
  const d = dom(), w = win(d);
  for (const f of ['constants.js', 'lib/kana.js', 'lib/diff.js', 'lib/json.js', 'lib/csv.js', 'lib/ops.js', 'app/common.js', 'app/' + name + '.js']) vm.runInContext(read(f), w, { filename: f });
  return { d, w, $: d.$, tick: () => tick(d), type: async (id, v) => { d.$(id).value = v; d.$(id).dispatchEvent({ type: 'input' }); await tick(d); },
    open: async (btn, fname, bytes) => { const i = d.$(btn).made[0]; i.files = [{ name: fname, arrayBuffer: () => (bytes === null ? Promise.reject(new Error('NotReadableError')) : Promise.resolve(Uint8Array.from(Buffer.from(bytes)).buffer)) }]; i.dispatchEvent({ type: 'change' }); await tick(d); } };
}

test('json: CRLF のファイルでも「入力欄のその位置へ」が誤りの字を選ぶ', async () => {
  const p = tool('json'), body = '{\r\n  "a": 1,\r\n  "b": 2,\r\n  "d": x\r\n}\r\n';
  await p.open('j-file', 'a.json', body);
  Object.assign(p.$('j-in'), { value: body.replace(/\r\n/g, '\n') });   // 本物の textarea は LF にそろえる
  p.$('j-err').dispatchEvent({ type: 'click', target: { id: 'j-goto' } });
  const [a, b] = p.$('j-in').sel;
  assert.equal(p.$('j-in').value.slice(a, b), 'x');
});
for (const [name, k, own] of [['csv', 'c', 'a,b\n1,2'], ['zenkaku', 'k', 'ＡＢ']]) {
  test(name + ': 処理に失敗したら、前の結果を出力の欄に残さない', async () => {
    const p = tool(name), op = name === 'csv' ? 'csv' : 'kana';
    await p.type(k + '-in', own);
    assert.notEqual(p.$(k + '-out').value, '');
    p.w.HenkanOps[op] = () => { throw new RangeError('Invalid string length'); };
    await p.type(k + '-in', own + 'x');
    assert.match(p.$(k + '-sub').textContent, /Invalid string length/);
    assert.equal(p.$(k + '-out').value, '');
  });
}
for (const [name, k, btn] of [['csv', 'c', 'c-file'], ['json', 'j', 'j-file'], ['zenkaku', 'k', 'k-file'], ['diff', 'd', 'd-a-file']]) {
  test(name + ': 空のファイルを開いたら、空だと知らせる', async () => {
    const p = tool(name);
    await p.open(btn, 'e.txt', '');
    assert.equal(p.$(k + '-msg').textContent, 'e.txt は空のファイルです。');
    if (name === 'csv') assert.doesNotMatch(p.$('c-sub').textContent, /UTF-8/);
    await p.open(btn, 'f.txt', '[1]');
    assert.doesNotMatch(p.$(k + '-msg').textContent, /空/);
  });
}
for (const [name, k, btn, inp] of [['csv', 'c', 'c-file', 'c-in'], ['json', 'j', 'j-file', 'j-in'], ['zenkaku', 'k', 'k-file', 'k-in'], ['diff', 'd', 'd-a-file', 'd-a'], ['diff', 'd', 'd-b-file', 'd-b']]) {
  test(name + '（' + btn + '）: ファイルを読めなかった時は「開きました」と出さず、前の字と結果を残す', async () => {
    const p = tool(name);
    await p.open(btn, 'f.txt', '[1]');
    const s = () => [p.$(inp).value, p.$(k + '-out').value, p.$(k + '-big').textContent, p.$(k + '-sub').textContent], before = s();
    await p.open(btn, 'g.txt', null);
    assert.equal(p.$(k + '-msg').textContent, 'g.txt を読めませんでした。');
    assert.deepEqual(s(), before);
  });
}

function pdf(sizes) {
  const d = dom(), radios = ['merge', 'split', 'pages'].map((v) => Object.assign(d.el(), { value: v, checked: v === 'merge' })), tools = d.el();
  const w = win(d);
  w.document.querySelector = (s) => (s === '.p-tools' ? tools : radios.find((r) => r.checked));
  w.document.querySelectorAll = () => radios;
  w.document.addEventListener = () => {};
  w.document.head = d.el(); w.document.documentElement = d.el();
  d.$('p-how').value = 'ranges';
  w.PDFLib = {};
  vm.runInContext(read('lib/pdf.js'), w);
  const made = [];
  w.HenkanPdf.createEngine = () => ({ add: (id, buf) => Promise.resolve({ ok: true, pages: Array.from({ length: buf.byteLength }, () => ({ w: 1, h: 1, rot: 0 })) }), drop() {}, compose: () => Promise.resolve(new Uint8Array(1)), split: (l) => Promise.resolve(l.map(() => new Uint8Array(1))) });
  const zip = w.HenkanPdf.zip; w.HenkanPdf.zip = (l) => { made.push(l.map((x) => x.name)); return zip(l); };
  vm.runInContext(read('app/pdf.js'), w);
  const btn = (a) => ({ target: { closest: () => ({ hasAttribute: (k) => k in a, getAttribute: (k) => (k in a ? String(a[k]) : null) }) } });
  return { $: d.$, made, tick: () => tick(d),
    mode(v) { radios.forEach((r) => { r.checked = r.value === v; }); radios[0].dispatchEvent({ type: 'change' }); },
    async add(name, n) { const f = d.$('p-file'); f.files = [{ name, type: 'application/pdf', size: n, arrayBuffer: () => Promise.resolve(new ArrayBuffer(n)) }]; f.dispatchEvent({ type: 'change' }); await tick(d); },
    page(k, shiftKey) { d.$('p-grid').dispatchEvent(Object.assign({ type: 'click', shiftKey }, btn({ 'data-k': k }))); },
    file(a) { d.$('p-files').dispatchEvent(Object.assign({ type: 'click' }, btn(a))); },
    tool(act) { tools.dispatchEvent(Object.assign({ type: 'click' }, btn({ 'data-act': act }))); },
    async go() { d.$('p-go').dispatchEvent({ type: 'click' }); await tick(d); } };
}
test('pdf: 外したファイルのページの番号を、Shift の範囲に使わない', async () => {
  const p = pdf(); await p.add('ten.pdf', 10); p.mode('pages');
  p.page(9); p.file({ 'data-rm': 1 }); await p.add('three.pdf', 3);
  p.page(0, true);
  assert.equal(p.$('p-sel').textContent, '1 ページを選んでいます。');
  p.page(2, true);
  assert.equal(p.$('p-sel').textContent, '3 ページを選んでいます。');
});
test('pdf: 保存した後にファイルやページを替えたら、前に作った物を消す', async () => {
  for (const f of [(p) => p.file({ 'data-rm': 1 }), (p) => p.file({ 'data-down': 0 }), (p) => { p.page(0); p.tool('right'); }, (p) => { p.page(0); p.tool('del'); }, (p) => { p.page(0); p.tool('fwd'); }]) {
    const p = pdf(); await p.add('a.pdf', 3); await p.add('b.pdf', 2); p.mode('pages'); await p.go();
    assert.match(p.$('p-msg').textContent, /^保存しました/);
    f(p);
    assert.deepEqual([p.$('p-outs').innerHTML, p.$('p-msg').textContent], ['', ''], String(f));
  }
  const p = pdf(); await p.add('a.pdf', 3); p.mode('pages'); await p.go(); p.page(1); p.tool('all');   // 選ぶだけなら残す
  assert.match(p.$('p-msg').textContent, /^保存しました/);
});
test('pdf: 同じ範囲を 2 回書いたら、2 つ目の名前に (2) を付ける', async () => {
  const p = pdf(); await p.add('資料.pdf', 5); p.mode('split'); p.$('p-range').value = '1-2, 1-2, 3, 1-2'; await p.go();
  assert.deepEqual(p.made.map((x) => [...x]), [['資料_p1-2.pdf', '資料_p1-2 (2).pdf', '資料_p3.pdf', '資料_p1-2 (3).pdf']]);
});
