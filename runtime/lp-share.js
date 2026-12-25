import { shareOnClick } from './share-url.js';

// 名前は変えない（ブラウザに残った前の版の ar360.js・start-trouble.js が、この名前で読み込む）
export { copyUrl } from './share-url.js';

/** LP の共有ボタンを使えるようにする（docs/specs/lp-share-button.md）。360 度・画像トラッキングのどちらの生成ページも呼ぶ */
export function startLpShare() {
  for (const part of document.querySelectorAll('.lp-share')) {
    const button = part.querySelector('button');
    shareOnClick(button, part.querySelector('[role="status"]'));
    // 開始ボタンと同じく、HTML では押せない状態で出している
    button.disabled = false;
  }
}
