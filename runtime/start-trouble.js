import { copyText } from './lp-share.js';

const COPY_AND_OPEN = 'リンクをコピーして、Safari や Chrome で開いてください';

/** 画像トラッキングを始められない理由ごとの、理由の文・次にすることの案内・ボタン（docs/specs/image-tracking-start-trouble.md） */
const TROUBLES = {
  camera: {
    reason:
      'カメラを使えないため、この AR は体験できません。カメラの使用を許可してから、もう一度開いてください',
    hint: `直らないときや、LINE などのアプリの中で開いているときは、${COPY_AND_OPEN}`,
    reload: true,
    copy: true,
  },
  noApi: { reason: 'このブラウザではカメラを使えません', hint: COPY_AND_OPEN, copy: true },
  noCamera: {
    reason: 'カメラが見つからないため、この AR は体験できません',
    hint: 'リンクをコピーして、カメラのあるスマホで開いてください',
    copy: true,
  },
  unsupported: {
    reason: 'この端末・ブラウザでは画像にかざす AR を使えません',
    hint: 'リンクをコピーして、別のブラウザかスマホで開いてください',
    copy: true,
  },
  load: { reason: 'AR のデータを読み込めませんでした。開き直してください', reload: true },
};

/** エンジンがカメラを開けなかったときに返す理由から、TROUBLES の名前を決める */
export function cameraTrouble(reason) {
  return reason === 'NO_CAMERA' ? 'noCamera' : 'camera';
}

function element(tag, props) {
  return Object.assign(document.createElement(tag), props);
}

/**
 * 始められない理由を note に、押せるボタンをその下に出す。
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
  if (preview) {
    note.textContent = trouble.reason;
    return;
  }
  note.replaceChildren(
    ...[trouble.reason, trouble.hint]
      .filter(Boolean)
      .map((textContent) => element('p', { textContent })),
  );
  const row = element('div', { className: 'row' });
  const copied = element('p', { className: 'trouble-copied' });
  copied.setAttribute('role', 'status');
  if (trouble.reload) {
    const again = element('button', { type: 'button', textContent: '開き直す' });
    again.addEventListener('click', () => reload());
    row.append(again);
  }
  if (trouble.copy) {
    const copy = element('button', { type: 'button', textContent: 'リンクをコピー' });
    copy.addEventListener('click', async () => {
      const url = window.location.href;
      copied.textContent = '';
      copied.textContent = (await copyText(url))
        ? 'リンクをコピーしました'
        : `このリンクをコピーして開いてください: ${url}`;
    });
    row.append(copy);
  }
  const box = element('div', { className: 'trouble' });
  box.append(row, copied);
  note.after(box);
}
