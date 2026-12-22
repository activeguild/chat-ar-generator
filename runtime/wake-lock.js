/**
 * 体験の間、端末の画面を点けたままにする（docs/specs/ar-keep-screen-awake.md）。
 * 触らずに見回す・かざす体験なので、頼まないと自動ロックの時間で画面が消える。
 * iOS の Safari は、画面を押してから約 5 秒を過ぎると断る。ボタンを押した処理の中で、何も待たずに呼ぶこと
 * @returns {() => void} やめるときに呼ぶ
 */
export function keepScreenAwake() {
  // 古いブラウザと HTTPS でないページには無い
  if (!navigator.wakeLock) return () => {};
  let lock = null;
  let stopped = false;
  const ask = async () => {
    if (stopped || (lock && !lock.released)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      if (stopped) await lock.release();
    } catch (err) {
      // 電池の残りが少ないときや、押してから時間がたったとき。体験はそのまま続けられる
      console.warn(err);
      document.addEventListener('click', ask, { once: true });
    }
  };
  // タブが隠れるとブラウザが必ず外すので、戻ってきたら頼み直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void ask();
  });
  void ask();
  return () => {
    stopped = true;
    lock?.release().catch((err) => console.warn(err));
  };
}
