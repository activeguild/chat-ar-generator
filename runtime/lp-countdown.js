const UNITS = [86_400, 3_600, 60, 1];

/** 残りの秒数を、日・時間・分・秒の表示にする */
export function countdownParts(seconds) {
  let rest = seconds;
  return UNITS.map((unit, i) => {
    const n = Math.floor(rest / unit);
    rest -= n * unit;
    return i === 0 ? `${n}` : `${n}`.padStart(2, '0');
  });
}

/**
 * LP のカウントダウンを動かす（docs/specs/lp-countdown.md）。360 度・画像トラッキングのどちらの生成ページも、
 * 編集画面のプレビューも呼ぶ
 */
export function startLpCountdown() {
  for (const part of document.querySelectorAll('.lp-countdown')) {
    part.dataset.ready = '';
    const at = Date.parse(part.dataset.at);
    // 編集画面で日時を消した途中。枠だけを出しておく
    if (Number.isNaN(at)) continue;
    const numbers = part.querySelectorAll('b');
    const update = () => {
      // 裏のタブや眠ったスマホではタイマーが遅れるので、毎回いまの時刻から数え直す
      const left = at - Date.now();
      if (left <= 0) {
        const done = document.createElement('p');
        done.textContent = part.dataset.done;
        part.replaceChildren(done);
        return;
      }
      for (const [i, text] of countdownParts(Math.ceil(left / 1000)).entries()) {
        numbers[i].textContent = text;
      }
      // 次に秒が変わる瞬間。残りの全部を待たせると、setTimeout の上限（約 24.8 日）を超えてすぐに呼ばれる
      setTimeout(update, left % 1000 || 1000);
    };
    update();
  }
}
