/**
 * 体験の間、端末の画面を点けたままにする（docs/specs/ar-keep-screen-awake.md）。
 * 触らずに見回す・かざす体験なので、頼まないと自動ロックの時間で画面が消える
 */
export function keepScreenAwake() {
  // 古いブラウザと HTTPS でないページには無い
  if (!navigator.wakeLock) return;
  const ask = () => {
    // 電池の残りが少ないときなどは断られる。体験はそのまま続けられる
    navigator.wakeLock.request('screen').catch((err) => console.warn(err));
  };
  // タブが隠れるとブラウザが必ず外すので、戻ってきたら頼み直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') ask();
  });
  ask();
}
