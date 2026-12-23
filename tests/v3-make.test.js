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
