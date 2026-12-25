// 見つけるゲームの「見つけた数」を押すと開く、見つけた物・まだの物の一覧（docs/specs/find-game-list.md）。
// 一覧の行と、見つけた後の名前（data-name）は src/lib/ar360/foundList.ts が書く

const ignoreHeldEnter = (e) => {
  if (e.repeat && e.key === 'Enter') e.preventDefault();
};

/**
 * isFound: 設定での番号の物を見つけたか。canOpen: いま開いてよいか。onOpen: 開くときに呼ぶ。heading: 見出しの文。
 * isStray: 画面が changedAt に切り替わった後の event が、切り替わる前に続けて押した分か
 * @param {{
 *   isFound: (index: number) => boolean,
 *   canOpen: () => boolean,
 *   onOpen: () => void,
 *   heading: () => string,
 *   isStray: (changedAt: number | null, event: any) => boolean,
 * }} options
 */
export function startFoundList({ isFound, canOpen, onOpen, heading, isStray }) {
  const button = document.getElementById('count');
  const dialog = /** @type {HTMLDialogElement | null} */ (document.getElementById('foundList'));
  if (!button || !dialog) {
    return { isOpen: () => false, close: () => {}, openAt: () => false, justClosed: () => false };
  }
  const rows = Array.from(dialog.querySelectorAll('li'), (row) => {
    const name = row.querySelector('.found-name');
    return { row, name, covered: name.textContent, state: row.querySelector('.found-state') };
  });
  const closeButton = document.getElementById('foundClose');
  const list = dialog.querySelector('ul');
  let openedAt = null;
  let closedAt = null;
  let lastKey = null; // 開いている間に、最後に押したキー

  function open() {
    if (dialog.open || !canOpen()) return;
    document.getElementById('foundHeading').textContent = heading();
    for (const { row, name, covered, state } of rows) {
      const found = isFound(Number(row.dataset.item));
      row.classList.toggle('found', found);
      name.textContent = found ? row.dataset.name : covered;
      state.textContent = found ? '見つけた' : 'まだ';
    }
    onOpen();
    openedAt = performance.now();
    dialog.showModal();
    list.scrollTop = 0;
    // Safari は、中に押せる物の無い所を Tab で選べず、キーだけではスクロールできない
    if (list.scrollHeight > list.clientHeight) list.tabIndex = 0;
    else list.removeAttribute('tabindex');
  }
  function close() {
    if (!dialog.open) return;
    // close イベントは後から届くので、詰まっている端末では続けて押した 2 回目に間に合わない
    closedAt = performance.now();
    dialog.close();
  }

  button.addEventListener('click', open);
  // 開閉でフォーカスがもう一方のボタンに移るので、Enter を押したままだと開閉をくり返す
  button.addEventListener('keydown', ignoreHeldEnter);
  closeButton.addEventListener('click', close);
  dialog.addEventListener('click', (e) => {
    // 中身が枠いっぱいに広がっているので、dialog 自身に当たるのは外側の幕だけ
    if (e.target === dialog) close();
  });
  // Android の「戻る」のように、ブラウザが閉じたときも通る
  dialog.addEventListener('close', () => {
    closedAt = performance.now();
  });
  // 3D の画面と同じく、トラックパッドのピンチ（Ctrl 付きのホイール。macOS の Safari は gesture イベント）でページを
  // 拡大させない。拡大されると、閉じた後は 3D の画面の上で元の大きさに戻せない
  dialog.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) e.preventDefault();
    },
    { passive: false },
  );
  for (const type of ['gesturestart', 'gesturechange']) {
    dialog.addEventListener(type, (e) => e.preventDefault());
  }
  window.addEventListener(
    'click',
    (e) => {
      const inside = dialog.contains(e.target);
      if (!isStray(inside ? openedAt : closedAt, e)) return;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  // 開いている間のキーは、裏の体験（見回し・移動・タイマー・クリアのカードを閉じる Esc）に届けない
  window.addEventListener(
    'keydown',
    (e) => {
      // ⌘ を押したことは、押したままのキーを忘れる処理（ar360.js の trackHeldKeys）に要る
      if (e.metaKey) return;
      const isEscape = e.key === 'Escape';
      if (!dialog.open && !e.repeat) lastKey = null;
      // 続けて押した 2 回目の Esc と、閉じた後も押し続けている分で、裏のクリアのカードを閉じたり、撮影のタイマーを
      // 止めたりしない
      const rest = (e.repeat && e.key === lastKey) || (isEscape && isStray(closedAt, e));
      if (!dialog.open && !rest) return;
      lastKey = e.key;
      e.stopImmediatePropagation();
      ignoreHeldEnter(e);
      if (!isEscape) return;
      e.preventDefault();
      if (!e.repeat) close();
    },
    true,
  );

  return {
    isOpen: () => dialog.open,
    close,
    /** (x, y) が見つけた数の上（margin px 広げて見る）なら一覧を開いて true を返す */
    openAt(x, y, margin) {
      const { left, right, top, bottom } = button.getBoundingClientRect();
      // 説明のカードの間は表示から外れ、位置が画面の左上（0, 0）になる
      if (right === left) return false;
      const inside =
        x >= left - margin && x <= right + margin && y >= top - margin && y <= bottom + margin;
      if (!inside || getComputedStyle(button).visibility !== 'visible') return false;
      open();
      return true;
    },
    justClosed: (event) => isStray(closedAt, event),
  };
}
