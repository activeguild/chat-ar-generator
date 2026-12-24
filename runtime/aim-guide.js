/** かざす案内を出してから、映し方のコツを出すまで（秒） */
const TIPS_AFTER = 8;

/** 画像を探している間の「画像にかざしてください」と、長く見つからないときのコツ（docs/specs/image-tracking-aim-tips.md） */
export function createAimGuide({ guide, tips }) {
  let aimedFor = 0;

  function showTips(shown) {
    guide.classList.toggle('with-tips', shown);
    tips.hidden = !shown;
  }

  return {
    show() {
      // 始められない理由を出した後に、カメラの映像が届くことがある
      if (document.body.classList.contains('it-error')) return;
      guide.hidden = false;
    },
    hide() {
      guide.hidden = true;
      aimedFor = 0;
      showTips(false);
    },
    update(elapsed) {
      if (guide.hidden || !tips.hidden) return;
      // 説明を読んでいる間・手に取っている間は、案内を CSS で隠している（image-tracking.css）
      const covered = getComputedStyle(guide).visibility === 'hidden';
      aimedFor = covered ? 0 : aimedFor + elapsed;
      if (aimedFor >= TIPS_AFTER) showTips(true);
    },
  };
}
