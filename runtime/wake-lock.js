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
  let asking = false; // 返事を待つ間に重ねて頼むと、2 つ取れて片方を外せなくなる
  let again = false; // 返事を待つ間に頼まれた。待つ間に隠れて戻ると、届いた返事はもう外れている
  let refused = false;
  let stopped = false;
  const ask = async () => {
    if (asking) again = true;
    if (stopped || asking || (lock && !lock.released)) return;
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      refused = false;
      if (stopped) await lock.release();
    } catch (err) {
      // 電池の残りが少ないときや、押してから時間がたったとき。体験はそのまま続けられる
      console.warn(err);
      refused = true;
    } finally {
      asking = false;
    }
    if (again) {
      again = false;
      void ask();
    }
  };
  // タブが隠れるとブラウザが必ず外すので、戻ってきたら頼み直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void ask();
  });
  // click は、見回しのドラッグの後や、iOS の Safari で canvas を押したときに出ないことがある
  document.addEventListener('pointerup', () => {
    if (refused) void ask();
  });
  void ask();
  return () => {
    stopped = true;
    lock?.release().catch((err) => console.warn(err));
  };
}
