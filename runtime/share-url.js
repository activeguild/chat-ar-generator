// 共有シートを閉じただけ・前に押したシートがまだ開いているときは、代わりの手段に移らない
const DISMISSED = ['AbortError', 'InvalidStateError'];

/** 共有できたか、利用者が自分で閉じたら true。共有シートを使えなければ false */
async function shareSheet(url) {
  if (!navigator.share) return false;
  try {
    await navigator.share({ title: document.title, url });
    return true;
  } catch (err) {
    if (DISMISSED.includes(err?.name)) return true;
    console.warn(err);
    return false;
  }
}

/**
 * URL などの文字をコピーできたら true。
 */
export async function copyUrl(url) {
  // HTTPS でないページには無い
  if (!navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch (err) {
    console.warn(err);
    return false;
  }
}

/**
 * 押すとページの URL を送れるボタンにする。shown は、案内が出入りして高さが変わるたびに呼ぶ（見える所へ動かす前）
 */
export function shareOnClick(button, note, shown = () => undefined) {
  button.addEventListener('click', async () => {
    const url = window.location.href;
    note.textContent = '';
    shown();
    if (await shareSheet(url)) return;
    note.textContent = (await copyUrl(url))
      ? 'URLをコピーしました'
      : `このURLを送ってください: ${url}`;
    shown();
    // 画面の下の端のボタンを押したとき、案内がその下に隠れて無反応に見えないようにする
    note.scrollIntoView({ block: 'nearest' });
  });
}
