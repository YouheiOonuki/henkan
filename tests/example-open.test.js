// 開いた時点で例の結果が見える（diff・json・csv・zenkaku と 1 ファイル版。yorozu-plans Q-2247）。
// app/*.js を小さな偽の画面で動かし、例が欄の値・保存・ファイルに入らないことを見る。コピーは例のまま押せる（Q-2630）。
// 本物の画面（Chromium）で 1 ファイル版まで見る分は、Playwright があるときだけ:
//   NODE_PATH=<playwright を入れた node_modules> node --test tests/example-open.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { SAMPLES } = require('../constants.js');

let hasPw = true;
try { require.resolve('playwright'); } catch (e) { hasPw = false; }

const LIBS = ['constants.js', 'lib/kana.js', 'lib/diff.js', 'lib/json.js', 'lib/csv.js', 'lib/ops.js', 'app/common.js'];
const PAGES = {
  diff: { k: 'd', inputs: ['d-a', 'd-b'], ex: SAMPLES.diff, own: ['x', 'y'], big: '1か所が違います', ownBig: '1か所が違います', out: 'd-out', buttons: ['d-copy'] },
  json: { k: 'j', inputs: ['j-in'], ex: [SAMPLES.json], own: ['{"a":1}'], big: '正しい JSON です', ownBig: '正しい JSON です', out: 'j-out', buttons: ['j-copy', 'j-save'] },
  csv: { k: 'c', inputs: ['c-in'], ex: [SAMPLES.csv], own: ['a\tb'], big: '3行 × 3列', ownBig: '1行 × 2列', out: 'c-preview', buttons: ['c-copy', 'c-save'] },
  zenkaku: { k: 'k', inputs: ['k-in'], ex: [SAMPLES.zenkaku], own: ['Ｘ'], big: '10 か所を変換', ownBig: '1 か所を変換', out: 'k-out', buttons: ['k-copy', 'k-save'] },
};
const EX_WORDS = /りんご|みかん|ぶどう|なし|カタカナ|ｶﾀｶﾅ|ABC123|単価/;

/** app/<t>.js を動かす。restored: ブラウザが欄に戻した字 */
function open(t, { restored = [], settings = null } = {}) {
  const els = {}, copied = [], blobs = [], winOn = {}, store = settings ? { henkan_settings: JSON.stringify({ [t === 'zenkaku' ? 'kana' : t]: settings }) } : {};
  let used = 0, timers = [];
  const el = () => {
    const cls = new Set(), on = {}, attrs = {}, kids = {};
    let html = '';
    return {
      value: '', placeholder: '', hidden: false, checked: false, disabled: false, on, attrs, scrollTop: 0,
      get innerHTML() { return html; }, set innerHTML(v) { html = v; },
      get textContent() { return html.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }, set textContent(v) { html = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); },
      classList: { toggle: (c, f) => { if (f) cls.add(c); else cls.delete(c); }, contains: (c) => cls.has(c), add: (c) => cls.add(c), remove: (c) => cls.delete(c) },
      addEventListener: (y, f) => { (on[y] ||= []).push(f); }, dispatchEvent(e) { (on[e.type] || []).forEach((f) => f.call(this, { target: this })); },
      setAttribute: (a, v) => { attrs[a] = v; }, getAttribute: (a) => attrs[a] ?? null,
      querySelector: (s) => (kids[s] ||= el()), querySelectorAll: () => [], after() {}, appendChild() {}, click() {}, remove() {}, focus() {},
    };
  };
  const $ = (id) => (els[id] ||= el());
  const c = PAGES[t];
  c.inputs.forEach((id, i) => { $(id).value = restored[i] || ''; });
  const win = {
    innerWidth: 390, console, WeakMap, TextDecoder, Promise, yzUsed: () => { used++; }, addEventListener: (y, f) => { (winOn[y] ||= []).push(f); },
    document: { getElementById: (id) => (id === 'henkan-worker-src' ? null : $(id)), body: el(), createElement: el },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { clipboard: { writeText: (x) => { copied.push(x); return Promise.resolve(); } } },
    setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: (i) => { timers[i - 1] = null; },
    URL: { createObjectURL: () => '', revokeObjectURL() {} }, Blob: function (p) { blobs.push(p.join('')); }, Event: function (y) { this.type = y; },
  };
  win.window = win; win.self = win;
  vm.createContext(win);
  for (const f of LIBS.concat('app/' + t + '.js')) vm.runInContext(read(f), win, { filename: f });
  const settle = async () => { for (let i = 0; i < 6; i++) { const q = timers; timers = []; q.forEach((f) => f && f()); await new Promise((r) => setImmediate(r)); } };
  return {
    $, store, copied, blobs, settle, used: () => used, big: () => $(c.k + '-big').textContent, card: $(c.k + '-result'),
    live: () => $(c.k + '-result').querySelector('[aria-live]').attrs['aria-live'],
    type(vals) { c.inputs.forEach((id, i) => { $(id).value = vals[i]; $(id).dispatchEvent({ type: 'input' }); }); },
    click(id) { $(id).dispatchEvent({ type: 'click' }); },
    change(e) { ($(c.k + '-form').on.change || []).forEach((f) => f({ target: e })); },
    pageshow() { winOn.pageshow.forEach((f) => f()); },
  };
}
const isEx = (p) => p.card.classList.contains('is-example');

for (const [t, c] of Object.entries(PAGES)) {
  test(t + ': 開いた時点で例の結果。欄の値・保存・ファイルに例は無い。読み上げと使った数の合図も無し', async () => {
    const p = open(t);
    assert.equal(p.big(), c.big);
    assert.equal(isEx(p), true);
    assert.equal(p.live(), 'off');
    c.inputs.forEach((id, i) => { assert.equal(p.$(id).value, ''); assert.equal(p.$(id).placeholder, '例：\n' + c.ex[i]); });
    assert.equal(p.$(c.k + '-out').value, '');
    c.buttons.forEach((b, i) => { assert.equal(p.$(b).disabled, i > 0); if (i > 0) p.click(b); });   // コピーだけ押せる
    if (t === 'diff') assert.equal(p.$('d-swap').disabled, true);
    await p.settle();
    assert.deepEqual([p.copied, p.blobs, p.used(), p.store], [[], [], 0, {}]);
    // 形を選ぶと、保存に入るのは設定だけ
    if (t === 'csv') { p.change({ name: 'c-mode', value: 'json' }); assert.match(p.$('c-out').placeholder, /"品名": "りんご"/); assert.equal(p.$('c-out').value, ''); }
    if (t === 'zenkaku') { p.change({ id: 'k-preset', value: 'allHalf' }); assert.equal(p.$('k-out').placeholder, 'ABC123 ｶﾀｶﾅ'); }
    if (t === 'json') p.change({ name: 'j-mode', value: 'min' });
    if (t === 'diff') p.change({ name: 'd-unit', value: 'char' });
    assert.ok(p.store.henkan_settings);
    assert.doesNotMatch(p.store.henkan_settings, EX_WORDS);
    assert.equal(p.used(), 0);
  });

  test(t + ': 自分の字を入れるとすぐ例が消えて自分の結果に替わり、欄を空にすると例に戻る', async () => {
    const p = open(t), first = p.$(c.out).innerHTML + p.$(c.out).placeholder;
    p.type(c.own);
    assert.equal(isEx(p), false);          // 計算の前に、もう例は無い
    assert.equal(p.big(), '—');
    assert.equal(p.live(), 'polite');
    await p.settle();
    assert.equal(p.big(), c.ownBig);
    for (const id of [c.k + '-out', c.k + '-err', c.k + '-preview']) assert.doesNotMatch(p.$(id).innerHTML + p.$(id).value + p.$(id).placeholder, EX_WORDS);
    assert.ok(p.used() > 0);
    for (const b of c.buttons) assert.equal(p.$(b).disabled, false);
    p.click(c.buttons[0]); await p.settle();   // diff は、押してから unified 形式を作る
    assert.equal(p.copied.length, 1); assert.doesNotMatch(p.copied[0], EX_WORDS);
    p.type(c.inputs.map(() => ''));
    await p.settle();
    assert.equal(isEx(p), true);
    assert.equal(p.$(c.out).innerHTML + p.$(c.out).placeholder, first);
  });

  test(t + ': ブラウザが前の入力を欄に戻したら、例を出さない（読み込みの前でも後でも）', async () => {
    const p = open(t, { restored: c.own });
    assert.equal(isEx(p), false);
    await p.settle();
    assert.equal(p.big(), c.ownBig);
    const q = open(t);
    c.inputs.forEach((id, i) => { q.$(id).value = c.own[i]; });
    q.pageshow();
    await q.settle();
    assert.equal(isEx(q), false);
    assert.equal(q.big(), c.ownBig);
  });
}

test('zenkaku: 「変換のしかた」を選ぶと、その選び方の結果がすぐ出る', async () => {
  const p = open('zenkaku');
  p.type(['ＡＢＣ　カナ']); await p.settle();
  for (const [v, out] of [['allHalf', 'ABC ｶﾅ'], ['toHira', 'ＡＢＣ　かな'], ['std', 'ABC　カナ']]) {
    p.change({ id: 'k-preset', value: v }); await p.settle();
    assert.equal(p.$('k-out').value, out, v);
  }
});

test('zenkaku: 面の上の行は、何を何に替えるか。設定を替えるとすぐ替わる', () => {
  const p = open('zenkaku'), what = () => p.$('k-what').textContent;
  assert.equal(what(), '英数字 → 半角、カナ → 全角');
  for (const [v, t] of [['stdAll', '英数字・記号・空白 → 半角、カナ → 全角'], ['allFull', 'すべて → 全角'], ['allHalf', 'すべて → 半角'], ['toKata', 'ひらがな → カタカナ'], ['toHira', 'カタカナ → ひらがな'], ['kanaFull', 'カナ → 全角']]) {
    p.change({ id: 'k-preset', value: v }); assert.equal(what(), t, v);
  }
  p.change({ id: 'k-kana', value: 'none' }); assert.equal(what(), '変換なし');
  p.change({ id: 'k-trimend', checked: true }); assert.equal(what(), '空白・改行の整理');
});

test('json: 誤りの時は、面に行と列、見本の所に理由・直し方・場所。出力が無いのでコピーと保存は押せない', async () => {
  const p = open('json');
  p.type([SAMPLES.jsonError]); await p.settle();
  assert.equal(p.big(), '3行 21文字目に誤り');
  assert.match(p.$('j-sub').textContent, /余分な/);
  assert.match(p.$('j-err').innerHTML, /余分な[\s\S]*カンマを書けません[\s\S]*<pre>[\s\S]*\^<\/pre>[\s\S]*j-goto/);
  assert.deepEqual([p.$('j-copy').disabled, p.$('j-save').disabled], [true, true]);
  assert.equal(p.$('j-outbox').hidden, true);
  p.type(['[1]']); await p.settle();
  assert.equal(p.$('j-outbox').hidden, false);
  assert.deepEqual([p.$('j-copy').disabled, p.$('j-save').disabled], [false, false]);
});

for (const [t, c] of Object.entries(PAGES)) {
  test(t + ': 例のまま主のボタンを押すと、例の結果がコピーされる。例の印は残り、欄・保存・ファイル・使った数の合図は無い', async () => {
    const p = open(t);
    p.click(c.buttons[0]); await p.settle();
    assert.equal(p.copied.length, 1);
    if (t === 'diff') {
      assert.match(p.copied[0], /^--- A\n\+\+\+ B\n@@ /);
      for (const [i, mark] of [[0, '-'], [1, '+']]) for (const l of c.ex[i].split('\n')) if (!c.ex[1 - i].split('\n').includes(l)) assert.ok(p.copied[0].split('\n').includes(mark + l), mark + l);
    } else assert.equal(p.copied[0], p.$(c.k + '-out').placeholder);
    assert.match(p.copied[0], EX_WORDS);
    assert.equal(isEx(p), true);
    c.inputs.forEach((id) => assert.equal(p.$(id).value, ''));
    assert.deepEqual([p.blobs, p.used(), p.store], [[], 0, {}]);
  });
}

test('diff: コピーは unified 形式。違いが無い時と、比べられない時は押せない。気づきは違いの上に', async () => {
  const p = open('diff');
  assert.equal(p.$('d-sub').textContent, '削除 1行・追加 1行・同じ 2行');
  p.type(['a\nb', 'a\nc\n']); await p.settle();
  p.click('d-copy'); await p.settle();
  assert.match(p.copied[0], /^--- A\n\+\+\+ B\n@@ [\s\S]*\n-b\n[\s\S]*\n?\+c\n/);
  assert.match(p.$('d-notes').textContent, /改行が、A にはありません/);
  p.change({ name: 'd-unit', value: 'char' }); await p.settle();
  assert.match(p.big(), /^削除 1字・追加 \d字$/); assert.equal(p.$('d-copy').disabled, false);
  p.type(['a', 'a']); await p.settle();
  assert.deepEqual([p.big(), p.$('d-copy').disabled], ['違いはありません', true]);
  p.type(['あ'.repeat(200001), 'い']); await p.settle();
  assert.deepEqual([p.big(), p.$('d-sub').textContent, p.$('d-copy').disabled], ['—', '文字単位は 1つ 20万字までです', true]);
  assert.match(p.$('d-notes').textContent, /行単位/);
});

test('例の中身: 違いの色・誤りの場所・表・変換した字', () => {
  const d = open('diff').$('d-out').innerHTML;
  assert.match(d, /class="c del"/); assert.match(d, /class="c ins"/); assert.match(d, /りんご/); assert.match(d, /ぶどう/);
  const j = open('json');
  assert.deepEqual(JSON.parse(j.$('j-out').placeholder), JSON.parse(SAMPLES.json)); assert.equal(j.$('j-err').innerHTML, '');
  assert.equal(j.$('j-sub').textContent, 'オブジェクト・値 6個・入れ子 2段');
  assert.match(open('csv').$('c-preview').innerHTML, /<td>みかん, 小<\/td>/);
  assert.equal(open('zenkaku').$('k-out').placeholder, 'ABC123　カタカナ');
  for (const w of ['diff', 'csv', 'zenkaku', 'json']) assert.ok(!/<textarea[^>]*placeholder/.test(read(w + '/index.html')), w + ': placeholder は app が見本から入れる');
});

test('本物の画面: 4 画面と 1 ファイル版の 4 タブで、例 → 自分の字 → 空で例。欄・保存・通信に例は無い', { skip: hasPw ? false : 'playwright が無い', timeout: 60000 }, async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  try {
    const run = async (t, c, single) => {
      const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      const page = await ctx.newPage(), errs = [], sent = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.route(/^https?:/, (r) => { if (r.request().method() !== 'GET') sent.push(r.request().url()); return r.abort(); });
      await page.goto(pathToFileURL(path.join(ROOT, single ? 'henkan.html' : t + '/index.html')).href);
      if (single) await page.click('#tabbtn-' + t);
      const big = (x, ex) => page.waitForFunction(([k, v, e]) => document.getElementById(k + '-big').textContent === v && document.getElementById(k + '-result').classList.contains('is-example') === e, [c.k, x, ex]);
      const st = () => page.evaluate((k) => {
        const s = document.getElementById(k + '-result');
        return { ex: s.classList.contains('is-example'), tag: getComputedStyle(document.getElementById(k + '-big'), '::before').content, live: s.querySelector('[aria-live]').getAttribute('aria-live'), ls: JSON.stringify(localStorage), vals: [...document.querySelectorAll('#' + k + '-form textarea')].map((e) => e.value).join('') };
      }, c.k);
      await big(c.big, true);
      assert.deepEqual(await st(), { ex: true, tag: '"例"', live: 'off', ls: '{}', vals: '' }, t);
      for (let i = 0; i < c.inputs.length; i++) await page.fill('#' + c.inputs[i], c.own[i]);
      await big(c.ownBig, false);
      const s = await st();
      assert.deepEqual([s.ex, s.tag, s.live, s.ls], [false, 'none', 'polite', '{}'], t);
      assert.doesNotMatch(s.vals, EX_WORDS);
      for (const id of c.inputs) await page.fill('#' + id, '');
      await big(c.big, true);
      assert.equal((await st()).ex, true);
      assert.deepEqual([errs, sent], [[], []], t);
      await ctx.close();
    };
    await Promise.all(Object.entries(PAGES).flatMap(([t, c]) => [run(t, c, false), run(t, c, true)]));
  } finally { await b.close(); }
});
