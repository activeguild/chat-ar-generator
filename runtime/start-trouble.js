import { copyUrl } from './lp-share.js';

const COPY_AND_OPEN = 'リンクをコピーして、Safari や Chrome で開いてください';

/**
 * 画像トラッキングを始められない理由ごとの、見出し・次にすること・ボタン（docs/specs/image-tracking-start-trouble.md）。
 * 見出しは「|」の所だけで行を変える。
 * ボタンは「開き直す」（reload）が先で、先のものだけを塗る
 */
const TROUBLES = {
  camera: {
    reason: 'カメラを使えません',
    hints: [
      'カメラの使用を許可してから、もう一度開いてください。',
      `直らないときや、LINE などのアプリの中で開いているときは、${COPY_AND_OPEN}。`,
    ],
    reload: true,
    copy: true,
  },
  noApi: {
    reason: 'このブラウザでは|カメラを使えません',
    hints: [`${COPY_AND_OPEN}。`],
    copy: true,
  },
  noCamera: {
    reason: 'カメラが見つかりません',
    hints: ['リンクをコピーして、カメラのあるスマホで開いてください。'],
    copy: true,
  },
  unsupported: {
    reason: 'この端末・ブラウザでは|使えません',
    hints: ['リンクをコピーして、別のブラウザかスマホで開いてください。'],
    copy: true,
  },
  load: {
    reason: 'AR のデータを|読み込めませんでした',
    hints: ['電波の良い場所で、開き直してください。'],
    reload: true,
  },
};

/** エンジンがカメラを開けなかったときに返す理由から、TROUBLES の名前を決める */
export function cameraTrouble(reason) {
  return reason === 'NO_CAMERA' ? 'noCamera' : 'camera';
}

function element(tag, props) {
  return Object.assign(document.createElement(tag), props);
}

/**
 * 始められない理由と、次にすること・ボタンを、note の中にカードで出す。
 * プレビューは編集画面・チャット画面の中に出るもので、開き直しもコピーも意味が無いので、理由だけにする
 */
export function showTrouble(
  note,
  kind,
  { preview = false, reload = () => window.location.reload() } = {},
) {
  // カメラを断った後に、エンジンの別の失敗が続けて届くことがある。初めの理由のほうが、次にすることが分かる
  if (note.dataset.trouble) return;
  note.dataset.trouble = kind;
  const trouble = TROUBLES[kind];
  const phrases = trouble.reason.split('|');
  if (preview) {
    note.textContent = phrases.join('');
    return;
  }
  const text = element('div', { className: 'trouble-text' });
  const actions = element('div', { className: 'trouble-actions' });
  const heading = element('h2', {});
  heading.append(...phrases.map((textContent) => element('span', { textContent })));
  text.append(
    element('span', {
      className: 'trouble-mark',
      innerHTML: '<i class="icon icon-alert" aria-hidden="true"></i>',
    }),
    heading,
    ...trouble.hints.map((textContent) => element('p', { textContent })),
  );
  if (trouble.reload) {
    const again = element('button', {
      type: 'button',
      className: 'btn btn-main',
      textContent: '開き直す',
    });
    again.addEventListener('click', () => reload());
    actions.append(again);
  }
  if (trouble.copy) {
    const copied = element('p', { className: 'trouble-copied' });
    copied.setAttribute('role', 'status');
    const copy = element('button', {
      type: 'button',
      className: `btn ${trouble.reload ? 'btn-line' : 'btn-main'}`,
      innerHTML: '<i class="icon icon-link" aria-hidden="true"></i><span>リンクをコピー</span>',
    });
    copy.addEventListener('click', async () => {
      const url = window.location.href;
      copied.textContent = '';
      copied.textContent = (await copyUrl(url))
        ? 'リンクをコピーしました'
        : `このリンクをコピーして開いてください: ${url}`;
      // 低い画面ではカードがスクロールするので、結果が隠れて無反応に見えないようにする
      copied.scrollIntoView({ block: 'nearest' });
    });
    actions.append(copy, copied);
  }
  note.classList.add('has-trouble');
  const panel = element('div', { className: 'panel trouble' });
  panel.append(text, actions);
  note.replaceChildren(panel);
}
