'use strict';
// 出力を作る画面の形（yorozu-plans Q-2527・D2191）: 面（1 行と主のボタン 1 つ）→ 主な入力 → 見本 → 折りたたみの設定
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('zenkaku/index.html');

test('zenkaku: 面 → 主な入力 → 見本 → 折りたたみの設定 → そのほかの順。主のボタンは 1 つで面の中。h1 と JSON-LD の name が同じ', () => {
  const at = ['<main class="v3-make">', '<h1>', 'id="k-result"', 'id="k-what"', 'id="k-big"', 'class="btn-primary"', 'class="v3-set"', 'id="k-in"', 'id="k-preset"', 'v3-sample"', 'id="k-out"', 'class="v3-fold"', 'id="k-opt"', 'class="v3-rest"'].map((s) => html.indexOf(s));
  assert.ok(at[0] > 0);
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  assert.equal(html.split('btn-primary').length - 1, 1);
  assert.equal(html.match(/<h1>([^<]+)<\/h1>/)[1], html.match(/"name": "([^"]+)"/)[1]);
  assert.ok(html.indexOf('../skin-v3.css') > html.indexOf('../style.css'));
  assert.ok(html.indexOf('../screen.js') > 0 && html.indexOf('../screen.js') < html.indexOf('../app/zenkaku.js'));
  assert.doesNotMatch(html, /app-header|app-main|app-footer/);
});
