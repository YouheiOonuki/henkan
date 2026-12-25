'use strict';
// 出力を作る画面の形（yorozu-plans Q-2527・D2191）: 面（1 行と主のボタン 1 つ）→ 主な入力 → 見本 → 折りたたみの設定
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
// 面の中・主な入力・見本の id（この順に並ぶ）
const PAGES = {
  zenkaku: ['k', ['k-what', 'k-big'], ['k-in', 'k-preset'], ['k-out']],
  csv: ['c', ['c-big', 'c-sub'], ['c-in', 'c-mode-h'], ['c-preview', 'c-out']],
  diff: ['d', ['d-big', 'd-sub'], ['d-a', 'd-b', 'd-swap'], ['d-notes', 'd-out']],
  json: ['j', ['j-big', 'j-sub'], ['j-in', 'j-mode-h'], ['j-err', 'j-preview', 'j-out']],
};

for (const [t, [k, face, input, out]] of Object.entries(PAGES)) {
  test(t + ': 面 → 主な入力 → 見本 → 折りたたみの設定 → そのほかの順。主のボタンは 1 つで面の中。h1 と JSON-LD の name が同じ', () => {
    const html = read(t + '/index.html'), id = (x) => 'id="' + x + '"';
    const at = ['<main class="v3-make', '<h1>', id(k + '-result'), ...face.map(id), 'class="btn-primary"', 'class="v3-set"', ...input.map(id), 'v3-sample"', ...out.map(id), 'class="v3-fold"', id(k + '-opt'), 'class="v3-rest"'].map((s) => html.indexOf(s));
    assert.ok(at.every((n) => n > 0));
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    assert.equal(html.split('btn-primary').length - 1, 1);
    assert.equal(html.match(/<h1>([^<]+)<\/h1>/)[1], html.match(/"name": "([^"]+)"/)[1]);
    assert.ok(html.indexOf('../skin-v3.css') > html.indexOf('../style.css'));
    assert.ok(html.indexOf('../screen.js') > 0 && html.indexOf('../screen.js') < html.indexOf('../app/' + t + '.js'));
    assert.doesNotMatch(html, /app-header|app-main|app-footer/);
  });
}

test('pdf: 切り替え → 面（1 行と主のボタン 1 つ）→ 選んだファイルと分け方 → 見本 → 折りたたみの設定 → そのほかの順。選ぶ前は見本を出さない', () => {
  const html = read('pdf/index.html');
  const at = ['<main class="v3-make', '<h1>', 'name="p-mode"', 'id="p-result"', 'id="p-big"', 'id="p-sub"', 'class="btn-primary" id="p-go">ファイルを選ぶ<', 'class="v3-set"', 'id="p-files"', 'id="p-range"', 'v3-sample" id="p-sample" aria-label="出来上がり" hidden>', 'id="p-grid"', 'id="p-docs"', 'class="v3-fold"', 'id="p-opt"', 'class="v3-rest"'].map((s) => html.indexOf(s));
  assert.ok(at.every((n) => n > 0), at.join());
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.equal(html.split('btn-primary').length - 1, 1);
  assert.equal(html.match(/<h1>([^<]+)<\/h1>/)[1], html.match(/"name": "([^"]+)"/)[1]);
  assert.ok(html.indexOf('../skin-v3.css') > html.indexOf('../style.css') && html.indexOf('./pdf.css') > html.indexOf('../skin-v3.css'));
  assert.ok(html.indexOf('../screen.js') > 0 && html.indexOf('../screen.js') < html.indexOf('../app/pdf.js'));
  assert.doesNotMatch(html, /app-header|app-main|app-footer/);
});

let hasPw = true;
try { require.resolve('playwright'); } catch (e) { hasPw = false; }
test('pdf: 本物の画面で、選ぶ → 1 行とボタンが替わる → 保存した PDF・ZIP の中身が 1 行と同じ', { skip: hasPw ? false : 'playwright が無い', timeout: 60000 }, async () => {
  const { chromium } = require('playwright'), http = require('node:http'), PDFLib = require('../vendor/pdf-lib/pdf-lib.min.js');
  const ROOT = path.join(__dirname, '..');
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launch();
  try {
    const page = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage(), errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.route(/^https:/, (r) => r.abort());
    await page.goto('http://127.0.0.1:' + srv.address().port + '/pdf/');
    const face = (big, btn) => page.waitForFunction(([x, y]) => document.getElementById('p-big').textContent === x && document.getElementById('p-go').textContent === y, [big, btn]);
    const pdf = async (name, n) => { const d = await PDFLib.PDFDocument.create(); for (let i = 0; i < n; i++) d.addPage([300, 400]); return { name, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }; };
    const save = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#p-go')]); return [d.suggestedFilename(), fs.readFileSync(await d.path())]; };
    await face('複数の PDF を 1つに', 'ファイルを選ぶ');
    assert.equal(await page.isVisible('#p-sample'), false);
    const y = await page.evaluate(() => document.getElementById('p-go').getBoundingClientRect().top);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#p-go')]);
    await fc.setFiles([await pdf('a.pdf', 2), await pdf('b.pdf', 3)]);
    await face('2つを 1つに。5ページ', '保存する');
    assert.equal(await page.evaluate(() => document.getElementById('p-go').getBoundingClientRect().top), y);
    const [n1, f1] = await save();
    assert.equal(n1, 'a_merged.pdf'); assert.equal((await PDFLib.PDFDocument.load(f1)).getPageCount(), 5);
    await page.check('input[value=split]');
    await face('5ページ', '保存する'); assert.equal(await page.isDisabled('#p-go'), true);
    assert.equal(await page.locator('#p-outs li').count(), 0);   // 前に作った物は残さない
    await page.fill('#p-range', '1-9'); assert.match(await page.textContent('#p-range-err'), /5 ページまで/);
    await page.fill('#p-range', '1-2, 4'); await face('5ページを 2つに', '保存する');
    assert.deepEqual(await page.locator('#p-docs .p-no').allTextContents(), ['1', '2', '4']);
    const [n2, f2] = await save();
    assert.equal(n2, 'a_split.zip'); assert.equal(f2.readUInt16LE(f2.length - 12), 2);   // ZIP の末尾の記録のファイル数
    // 分けた PDF の名前は「元の名前_p1-3.pdf」。10 ページ以上でも 0 を足さない
    await page.reload(); await page.check('input[value=split]');
    await page.setInputFiles('#p-file', await pdf('見積書 12月.pdf', 12));
    await page.fill('#p-range', '1-3'); await face('12ページを 1つに', '保存する');
    const [n3, f3] = await save();
    assert.equal(n3, '見積書 12月_p1-3.pdf'); assert.equal((await PDFLib.PDFDocument.load(f3)).getPageCount(), 3);
    const names = () => page.locator('#p-docs .p-docname b').allTextContents();
    await page.selectOption('#p-how', 'n'); await page.fill('#p-n', '5');
    assert.deepEqual(await names(), ['見積書 12月_p1-5.pdf', '見積書 12月_p6-10.pdf', '見積書 12月_p11-12.pdf']);
    await page.selectOption('#p-how', 'each'); assert.equal((await names())[0], '見積書 12月_p1.pdf');
    await page.selectOption('#p-how', 'extract'); await page.fill('#p-range', '1-3, 5'); assert.deepEqual(await names(), ['見積書 12月_p1-3_5.pdf']);
    // 2 つ入れて分ける: 元の名前は、そのページのファイルの名前。またがる時は 1 つ目
    await page.reload(); await page.check('input[value=split]');
    await page.setInputFiles('#p-file', [await pdf('契約書.pdf', 2), await pdf('b.pdf', 3)]);
    await page.selectOption('#p-how', 'ranges'); await page.fill('#p-range', '1-2, 3-5, 2-3');
    assert.deepEqual(await names(), ['契約書_p1-2.pdf', 'b_p3-5.pdf', '契約書_p2-3.pdf']);
    assert.equal((await save())[0], '契約書_split.zip');
    await page.selectOption('#p-how', 'each'); assert.deepEqual(await names(), ['契約書_p1.pdf', '契約書_p2.pdf', 'b_p3.pdf', 'b_p4.pdf', 'b_p5.pdf']);
    assert.equal((await save())[0], '契約書_split.zip');
    const [d6] = await Promise.all([page.waitForEvent('download'), page.click('#p-outs a[download="b_p3.pdf"]')]);
    assert.equal(d6.suggestedFilename(), 'b_p3.pdf');
    assert.deepEqual(errs, []);
  } finally { await b.close(); srv.close(); }
});

test('csv: 表は折らず、表の枠の中だけ横に動く。ページは横に動かない（ページと 1 ファイル版）', { skip: hasPw ? false : 'playwright が無い', timeout: 60000 }, async () => {
  const { pathToFileURL } = require('node:url'), b = await require('playwright').chromium.launch();
  try {
    for (const f of ['csv/index.html', 'henkan.html']) for (const width of [320, 390, 1280]) {
      const p = await b.newPage({ viewport: { width, height: 844 } });
      await p.route(/^https?:/, (r) => r.abort());
      await p.goto(pathToFileURL(path.join(__dirname, '..', f)).href + (f === 'henkan.html' ? '#csv' : ''));
      const row = '東京都千代田区丸の内一丁目 1 番 1 号,'.repeat(6) + 'おわり';
      await p.fill('#c-in', 'a,b,c,d,e,f,g\n' + row);
      await p.waitForFunction(() => document.getElementById('c-big').textContent === '2行 × 7列');
      const m = await p.evaluate(() => { const e = document.querySelector('.preview'), h = [...e.querySelectorAll('tr')].map((r) => r.getBoundingClientRect().height); e.scrollLeft = 200; return { over: e.scrollWidth > e.clientWidth, left: e.scrollLeft, h, page: document.documentElement.scrollWidth <= innerWidth }; });
      assert.deepEqual([m.over, m.left, m.page], [true, 200, true], f + ' ' + width);
      assert.ok(Math.abs(m.h[0] - m.h[1]) < 1, f + ' ' + width + ': 折れている ' + m.h);
      await p.close();
    }
  } finally { await b.close(); }
});
