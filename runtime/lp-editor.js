// チャット画面の編集画面の LP のキャンバスで使う処理。360 度・画像トラッキングの生成ページが、
// 編集のプレビュー（config.editor.mode === 'lp'）のときだけ読み込む（書き出したページでは読まない）。
// 部品を押して選び、選んだ部品の文字はその場で書き換え、
// 左のつまみをドラッグして並べ替える。変更はチャット画面に知らせるだけで、ページは組み直さない
export function startLpEditor(editor) {
  // srcdoc のプレビューは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
  const tellEditor = (message) =>
    window.parent.postMessage(
      { source: 'ar360-editor', revision: editor.revision, ...message },
      window.origin,
    );
  const intro = document.querySelector('#start .intro');
  const parts = intro ? Array.from(intro.children) : [];
  const index = editor.selected ?? -1;
  const part = parts[index];
  // 押せない状態のボタンはクリックが届かないので、押せるようにしておく（体験は始めない）
  for (const button of document.querySelectorAll('#go, .lp-share button')) button.disabled = false;
  document.addEventListener(
    'click',
    (e) => {
      // 書き換え中の文字を押したときはカーソルを置くだけ（開始ボタンでも体験は始めない）
      e.stopPropagation();
      if (e.target instanceof Element && e.target.closest('[contenteditable]')) return;
      e.preventDefault();
      // つまみ（部品の外に置いている）を押しても選択は外さない
      if (e.target instanceof Element && e.target.closest('.editing-grip')) return;
      const hit = parts.findIndex((el) => el.contains(e.target));
      tellEditor({ type: 'select', index: hit < 0 ? null : hit });
    },
    true,
  );
  if (part === undefined) return;
  part.classList.add('editing-selected');
  // よくある質問は、選んでいる間だけ答えも見せる（書き換えは設定欄で行う）
  for (const item of part.querySelectorAll('.lp-faq > details')) item.open = true;

  // 文字を書き換えられる部品: 見出し・文・注意書き・開始ボタンはその要素、共有ボタンは中のボタン、箇条書きは各行
  const multiline = part.matches('p.lead, p.lp-note');
  const list = part.matches('ul.lp-list');
  const editable = part.matches('h1, h2, h3, p.lead, p.lp-note, #go')
    ? [part]
    : list
      ? Array.from(part.children)
      : Array.from(part.querySelectorAll('.lp-share button'));
  for (const el of editable) {
    el.contentEditable = 'plaintext-only';
    el.spellcheck = false;
    el.addEventListener('input', () => {
      if (list) tellEditor({ type: 'items', index, items: editable.map((li) => li.textContent) });
      else tellEditor({ type: 'text', index, text: el.textContent });
    });
    el.addEventListener('keydown', (e) => {
      // 日本語入力の変換を確定する Enter（Safari は key が Enter のまま来る）では入力を終えない
      if (e.isComposing || e.keyCode === 229) return;
      // 改行できるのは文と注意書きだけ（箇条書きの行は設定欄で足す）
      if (e.key === 'Enter' && !multiline) {
        e.preventDefault();
        el.blur();
      }
      // 開始ボタンの上で空白を打っても押したことにしない。ボタンは空白を押下として扱い文字を入れないので、自分で入れる
      if (e.key === ' ') {
        e.stopPropagation();
        if (el.matches('button')) {
          e.preventDefault();
          document.execCommand('insertText', false, ' ');
        }
      }
    });
  }
  if (editor.focus && editable[0]) {
    const el = editable[0];
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // 並べ替えのつまみ。ドラッグすると入る場所に線を出し、離したら知らせる
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'editing-grip';
  grip.setAttribute('aria-label', 'ドラッグして並べ替え');
  grip.textContent = '⋮⋮';
  // 部品そのものが書き換えられる要素のこともあるので、文字に混ざらないよう部品の外（body）に置く
  document.body.append(grip);
  function placeGrip() {
    const r = part.getBoundingClientRect();
    // 画面より高い部品（答えを全部開いたよくある質問など）でもつかめるよう、見えている範囲の中央に置く
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, window.innerHeight);
    grip.style.top = `${top < bottom ? (top + bottom) / 2 : r.top + r.height / 2}px`;
    // 部品が左端まで広がっているときは、画面の外に切れないよう左端に寄せる（部品に少し重なる）
    grip.style.left = `${Math.max(2, r.left - 36)}px`;
  }
  // 組み直すと先頭までスクロールが戻る。下のほうの部品を選んだ・動かしたときに、見失わないようにする
  let revealing = true;
  function reveal() {
    part.scrollIntoView({ block: 'nearest' });
    // 幅からはみ出す長い語があると横にも動き、書き出したページと違う見え方になる
    document.getElementById('start').scrollLeft = 0;
  }
  reveal();
  placeGrip();
  // 上にある画像が後から読めると部品が下へずれるので、見る人が自分で動かすまでは出し直す
  new ResizeObserver(() => {
    if (revealing) reveal();
    placeGrip();
  }).observe(intro);
  for (const type of ['wheel', 'pointerdown', 'keydown']) {
    window.addEventListener(
      type,
      () => {
        revealing = false;
      },
      { capture: true, passive: true },
    );
  }
  // 「スマホ」「PC」を切り替えると並びが変わって見失うので、触った後でも出し直す。
  // resize はブラウザの拡大・縮小でも届き、端数の丸めで幅が数 px 変わるので、大きく変わったときだけにする
  let width = window.innerWidth;
  window.addEventListener('resize', () => {
    if (Math.abs(window.innerWidth - width) > 100) {
      width = window.innerWidth;
      revealing = true;
      reveal();
    }
    placeGrip();
  });
  window.addEventListener('scroll', placeGrip, true);
  part.addEventListener('input', placeGrip);
  const line = document.createElement('div');
  line.className = 'editing-drop';
  document.body.append(line);
  let pressedAt = null;
  let slot = null;
  function slotAt(y) {
    const k = parts.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return k < 0 ? parts.length : k;
  }
  function showLine(k) {
    const ref = parts[Math.min(k, parts.length - 1)].getBoundingClientRect();
    const y = k < parts.length ? ref.top - 4 : ref.bottom + 4;
    const box = intro.getBoundingClientRect();
    line.style.cssText = `display:block;top:${y}px;left:${box.left}px;width:${box.width}px`;
  }
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    pressedAt = e.screenY;
  });
  grip.addEventListener('pointermove', (e) => {
    if (pressedAt === null) return;
    // つまみは部品の端からはみ出すことがある。押しただけ・手ぶれだけでは並べ替えない。
    // キャンバスは縮めて出すことがあり、clientY だと縮めた分だけ小さな手ぶれで動くので、画面での動きで測る
    if (slot === null && Math.abs(e.screenY - pressedAt) < 4) return;
    slot = slotAt(e.clientY);
    showLine(slot);
  });
  const release = () => {
    pressedAt = null;
    slot = null;
    line.style.display = 'none';
  };
  grip.addEventListener('pointerup', () => {
    const dropped = slot;
    release();
    if (dropped === null) return;
    const to = dropped > index ? dropped - 1 : dropped;
    if (to !== index) tellEditor({ type: 'reorder', from: index, to });
  });
  // 通知や OS のジェスチャーで中断されると pointerup は来ない。途中の行き先を次に押したときへ残さない
  grip.addEventListener('pointercancel', release);
}
