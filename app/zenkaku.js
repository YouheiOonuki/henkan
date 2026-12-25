// ===========================
// 全角・半角・かな変換の画面（計算は lib/kana.js を Worker で）
// ===========================
(function () {
  'use strict';
  var form = document.getElementById('k-form');
  if (!form) return;
  var H = window.Henkan, $ = function (id) { return document.getElementById(id); };
  var el = { input: $('k-in'), out: $('k-out'), what: $('k-what'), big: $('k-big'), sub: $('k-sub'), msg: $('k-msg'), pairs: $('k-pairs'), pairsBox: $('k-pairs-box') };
  // 変換のしかた（上の選択）と、くわしい設定の中身
  var PRESETS = {
    std: { alnum: 'half', symbol: 'none', space: 'none', kana: 'full', hira: 'none' },
    stdAll: { alnum: 'half', symbol: 'half', space: 'half', kana: 'full', hira: 'none' },
    kanaFull: { alnum: 'none', symbol: 'none', space: 'none', kana: 'full', hira: 'none' },
    alnumHalf: { alnum: 'half', symbol: 'none', space: 'none', kana: 'none', hira: 'none' },
    allFull: { alnum: 'full', symbol: 'full', space: 'full', kana: 'full', hira: 'none' },
    allHalf: { alnum: 'half', symbol: 'half', space: 'half', kana: 'half', hira: 'none' },
    toKata: { alnum: 'none', symbol: 'none', space: 'none', kana: 'none', hira: 'kata' },
    toHira: { alnum: 'none', symbol: 'none', space: 'none', kana: 'full', hira: 'hira' },
  };
  var FIELDS = ['alnum', 'symbol', 'space', 'kana', 'hira'];
  var S = H.settings('kana', { preset: 'std', alnum: 'half', symbol: 'none', space: 'none', kana: 'full', hira: 'none',
    trimEnd: false, collapse: false, edges: false, blank: 'keep', eol: 'keep', nfkc: false });
  // 出力は textarea ではなく結果の文字列から取る（textarea の value は CRLF を LF にしてしまう）
  function rawOut() { return last && typeof last.text === 'string' ? last.text : ''; }
  // コピーは例のままでもできる。ファイルに保存と固定バーは、本人の字の時だけ
  function ownOut() { return last && last.example ? '' : rawOut(); }
  var run = H.runner(), last = null;
  var ex = H.example({ inputs: [el.input], texts: [window.Constants.SAMPLES.zenkaku], card: $('k-result'), update: update });
  var NAME = { half: '半角', full: '全角', none: '', kata: 'カタカナに', hira: 'ひらがなに' };

  // 面の上の行: 何を何に替えるか（英数字 → 半角、カナ → 全角）
  function whatText(s) {
    var by = { half: [], full: [] }, out = [];
    [['alnum', '英数字'], ['symbol', '記号'], ['space', '空白'], ['kana', 'カナ']].forEach(function (x) {
      if (s[x[0]] !== 'none' && !(x[0] === 'kana' && s.hira === 'hira')) by[s[x[0]]].push(x[1]);
    });
    ['half', 'full'].forEach(function (k) { if (by[k].length) out.push((by[k].length === 4 ? 'すべて' : by[k].join('・')) + ' → ' + NAME[k]); });
    if (s.hira !== 'none') out.push(s.hira === 'kata' ? 'ひらがな → カタカナ' : 'カタカナ → ひらがな');
    if (tidies(s)) out.push('空白・改行の整理');
    if (s.nfkc) out.push('NFKC 正規化');
    return out.join('、') || '変換なし';
  }
  function tidies(s) { return s.trimEnd || s.collapse || s.edges || s.blank !== 'keep' || s.eol !== 'keep'; }
  // 上端の固定バー（ページの版だけ。面が画面の外にある間、結果の 1 行とコピー）
  var bar = window.YorozuScreen ? window.YorozuScreen.fixedBar({ bar: 'fixbar', watch: 'k-copy', jump: 'k-result', text: 'fixbar-text', onClick: copy }) : null;
  // コピーの知らせは、結果の欄の下と、押したボタンの字の両方に出す
  var copied = {
    set textContent(t) {
      el.msg.textContent = t;
      var label = t ? t.split('。')[0] : 'コピーする';
      $('k-copy').textContent = label;
      if (bar) $('fixbar-do').textContent = label;
    },
  };
  function copy() { if (rawOut()) H.copy(rawOut(), copied); }

  function applySettings() {
    var s = S.get();
    if (!PRESETS[s.preset] && s.preset !== 'custom') s.preset = 'std';
    if (PRESETS[s.preset]) Object.assign(s, PRESETS[s.preset]);
    $('k-preset').value = s.preset;
    FIELDS.forEach(function (f) { $('k-' + f).value = s[f]; });
    $('k-trimend').checked = s.trimEnd; $('k-collapse').checked = s.collapse; $('k-edges').checked = s.edges;
    $('k-blank').value = s.blank; $('k-eol').value = s.eol; $('k-nfkc').checked = s.nfkc;
    var parts = [];
    if (s.alnum !== 'none') parts.push('英数字' + NAME[s.alnum]);
    if (s.symbol !== 'none') parts.push('記号' + NAME[s.symbol]);
    if (s.space !== 'none') parts.push('空白' + NAME[s.space]);
    if (s.kana !== 'none') parts.push('カナ' + NAME[s.kana]);
    if (s.hira !== 'none') parts.push(NAME[s.hira]);
    if (tidies(s)) parts.push('空白の整理');
    if (s.nfkc) parts.push('NFKC');
    $('k-opt').querySelector('.opt-state').textContent = parts.join('・') || '何も変えない';
    var what = whatText(s), w = what.replace(/[ -~]/g, '').length + what.replace(/[^ -~]/g, '').length * 0.4;   // 全角 1、半角 0.4 と数えた幅
    el.what.textContent = what;
    el.what.setAttribute('data-len', w > 14 ? 'l' : w > 11 ? 'm' : 's');
  }

  function opts() {
    var s = S.get(), o = {};
    FIELDS.forEach(function (f) { o[f] = s[f]; });
    var tidy = { trimEnd: s.trimEnd, collapseSpaces: s.collapse, trimEdges: s.edges, blankLines: s.blank, eol: s.eol };
    if (tidies(s)) o.tidy = tidy;
    o.nfkc = s.nfkc;
    return o;
  }

  // 例を出している間に本人の字が入ったら、例をすぐ消す
  function leave() { if (last && last.example && !ex.view().example) { last = null; render(); } }
  function update() {
    applySettings();   // 「変換のしかた」の中身（PRESETS）を入れてから計算する
    var v = ex.view(), text = v.texts[0];
    leave();
    if (v.example) { last = ex.run('kana', [text, opts()]); render(); return; }
    run.run('kana', [text, opts()]).then(function (r) { if (ex.view().example) return; last = r; render(); }, function (e) { if (e && e.cancelled) return; last = { fail: String(e && e.message || e) }; render(); });
  }
  var later = H.debounce(update, function () { return H.waitFor(H.val(el.input).length); });

  function render() { draw(); if (bar) bar.set(ownOut() ? el.big.textContent : ''); }
  function draw() {
    applySettings();
    ex.mark(!!(last && last.example));
    $('k-save').disabled = !!(last && last.example);
    el.msg.textContent = ''; el.pairs.innerHTML = ''; el.pairsBox.hidden = true;
    if (!last) { el.big.textContent = '—'; el.sub.textContent = ''; H.showOut(el.out, ''); return; }
    if (last.fail) { H.showOut(el.out, ''); el.big.textContent = '—'; el.sub.textContent = '変換できませんでした（' + last.fail + '）。'; return; }
    var input = ex.view().texts[0], same = last.text === input;
    el.big.textContent = last.changed ? H.num(last.changed) + ' か所を変換' : same ? '変換する文字はありませんでした' : '空白・改行を整理しました';
    var sub = [];
    var keys = Object.keys(last.pairs);
    if (keys.indexOf('NFKC 正規化') >= 0) sub.push('NFKC で変わった字があります');
    var kept = Object.keys(last.kept);
    if (kept.length) sub.push('半角の字が無いため残した字: ' + kept.map(function (k) { return k + '（' + last.kept[k] + '）'; }).join('・'));
    var linesIn = input.split(/\r\n|\n|\r/).length, linesOut = last.text.split(/\r\n|\n|\r/).length;
    if (linesIn !== linesOut) sub.push('行の数 ' + H.num(linesIn) + ' → ' + H.num(linesOut));
    el.sub.textContent = sub.join('。');
    H.showOut(el.out, last.text, last.example);
    var list = keys.filter(function (k) { return k !== 'NFKC 正規化'; }).sort(function (a, b) { return last.pairs[b] - last.pairs[a]; });
    if (list.length) {
      el.pairsBox.hidden = false;
      el.pairs.innerHTML = list.slice(0, 60).map(function (k) { return '<li>' + H.esc(k) + ' ×' + H.num(last.pairs[k]) + '</li>'; }).join('') + (list.length > 60 ? '<li>ほか ' + (list.length - 60) + ' 種類</li>' : '');
    }
    if (!last.example) window.yzUsed?.();
  }

  H.attachFile(el.input, $('k-file'), function (name, enc, empty) { if (enc !== null) update(); el.msg.textContent = H.opened(name, enc, empty); });
  el.input.addEventListener('input', leave);
  el.input.addEventListener('input', later);
  H.sample($('k-sample'), [el.input], [window.Constants.SAMPLES.zenkaku]);
  form.addEventListener('change', function (e) {
    var t = e.target, id = t.id.replace(/^k-/, '');
    if (t.id === 'k-preset') S.set({ preset: t.value });
    else if (FIELDS.indexOf(id) >= 0) { var p = { preset: 'custom' }; p[id] = t.value; S.set(p); }
    else if (t.id === 'k-trimend') S.set({ trimEnd: t.checked });
    else if (t.id === 'k-collapse') S.set({ collapse: t.checked });
    else if (t.id === 'k-edges') S.set({ edges: t.checked });
    else if (t.id === 'k-blank') S.set({ blank: t.value });
    else if (t.id === 'k-eol') S.set({ eol: t.value });
    else if (t.id === 'k-nfkc') S.set({ nfkc: t.checked });
    else return;
    if (t.id === 'k-preset' && t.value === 'custom') $('k-opt').open = true;
    update();
  });
  $('k-copy').addEventListener('click', copy);
  $('k-save').addEventListener('click', function () { if (ownOut()) { H.download(rawOut(), 'henkan.txt', 'text/plain'); el.msg.textContent = 'UTF-8 で保存しました。'; } });
  update();   // 欄が空なら例
})();
