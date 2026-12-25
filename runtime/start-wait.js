// 開始ボタンを押してからカメラの映像が届くまで、していることと次にすることを出す（docs/specs/image-tracking-start-wait.md）
// title と detail は、途中で折り返さない文のまとまり。late は、ms たっても進まないときに替える文（打ち切らずに待ち続ける）
const STEPS = {
  engine: {
    title: ['AR を準備しています'],
    detail: ['電波の弱い場所では、', '少し時間がかかります'],
  },
  allow: {
    title: ['カメラを準備しています'],
    detail: ['確認が出たら、', '「許可」を選んでください'],
    late: {
      ms: 15000,
      title: ['カメラを準備しています'],
      detail: ['確認が出ないときは、', '開き直すか、', 'Safari や Chrome で', '開いてください'],
    },
  },
  camera: {
    title: ['カメラを準備しています'],
    detail: [],
    late: {
      ms: 8000,
      title: ['カメラの映像が', '届いていません'],
      detail: ['ほかのアプリがカメラを', '使っていたら、', '閉じてから', '開き直してください'],
    },
  },
};

/** slot は案内を出す空の要素。end() の後は、show() しても出さない（カメラは、戻ってきたときにも開き直される） */
export function createStartWait(slot, { reload = () => window.location.reload() } = {}) {
  let ended = false;
  let panel = null;
  let title;
  let detail;
  let again;
  let timer;

  const say = (text) => {
    detail.hidden = text.detail.length === 0;
    for (const [line, phrases] of [
      [title, text.title],
      [detail, text.detail],
    ]) {
      line.replaceChildren(
        ...phrases.map((textContent) =>
          Object.assign(document.createElement('span'), { textContent }),
        ),
      );
    }
  };

  return {
    show(step) {
      if (ended || !slot) return;
      if (!panel) {
        panel = document.createElement('div');
        panel.className = 'aim-panel start-wait';
        panel.innerHTML =
          '<i aria-hidden="true"></i><div><p></p><p class="start-wait-detail"></p><button type="button" class="btn btn-line">開き直す</button></div>';
        [title, detail] = panel.querySelectorAll('p');
        again = panel.querySelector('button');
        again.addEventListener('click', () => reload());
        slot.append(panel);
      }
      clearTimeout(timer);
      say(STEPS[step]);
      again.hidden = true;
      const { late } = STEPS[step];
      if (!late) return;
      timer = setTimeout(() => {
        say(late);
        again.hidden = false;
      }, late.ms);
    },
    end() {
      ended = true;
      clearTimeout(timer);
      panel?.remove();
    },
  };
}
