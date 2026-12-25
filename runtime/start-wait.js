// 開始ボタンを押してからカメラの映像が届くまで、していることと次にすることを出す（docs/specs/image-tracking-start-wait.md）
// detail は、途中で折り返さない文のまとまり
const STEPS = {
  engine: {
    title: 'AR を準備しています',
    detail: ['電波の弱い場所では、', '少し時間がかかります'],
  },
  allow: {
    title: 'カメラを準備しています',
    detail: ['確認が出たら、', '「許可」を選んでください'],
  },
  camera: { title: 'カメラを準備しています', detail: [] },
};

/** slot は案内を出す空の要素。end() の後は、show() しても出さない（カメラは、戻ってきたときにも開き直される） */
export function createStartWait(slot) {
  let ended = false;
  let panel = null;
  let title;
  let detail;

  return {
    show(step) {
      if (ended || !slot) return;
      if (!panel) {
        panel = document.createElement('div');
        panel.className = 'aim-panel start-wait';
        panel.innerHTML =
          '<i aria-hidden="true"></i><div><p></p><p class="start-wait-detail"></p></div>';
        [title, detail] = panel.querySelectorAll('p');
        slot.append(panel);
      }
      title.textContent = STEPS[step].title;
      detail.hidden = STEPS[step].detail.length === 0;
      detail.replaceChildren(
        ...STEPS[step].detail.map((textContent) =>
          Object.assign(document.createElement('span'), { textContent }),
        ),
      );
    },
    end() {
      ended = true;
      panel?.remove();
    },
  };
}
