/**
 * 別のアプリ・電話に移って戻ったときに、体験を続きから動かす（docs/specs/ar-come-back.md）。
 * スマホのブラウザは、隠れたページの動画・声・音・カメラの映像を止め、戻っても自分では流し直さない
 */

/** ページが隠れて、戻ったときに呼ぶ。返した関数を呼ぶと、見るのをやめる */
export function onComeBack(back) {
  const update = () => {
    if (!document.hidden) back();
  };
  document.addEventListener('visibilitychange', update);
  return () => document.removeEventListener('visibilitychange', update);
}

/** 戻ったときと、画面を押したとき（端末が、押すまで音を戻させないことがある）に呼ぶ */
function onReturn(back) {
  const press = () => {
    if (!document.hidden) back();
  };
  const stopWatching = onComeBack(back);
  window.addEventListener('pointerup', press);
  return () => {
    stopWatching();
    window.removeEventListener('pointerup', press);
  };
}

/** 端末に止められた AudioContext を戻す */
export function keepSoundAwake(actx) {
  return onReturn(() => {
    // iOS の Safari は、電話などで止めると 'interrupted' にする
    if (actx.state !== 'running') actx.resume().catch((err) => console.warn(err));
  });
}

/** 音を鳴らせるか。止められている間は時計が進まず、その間に鳴らした音は、戻った瞬間にまとめて鳴る */
export const canSound = (actx) => actx?.state === 'running';

const LATE_MS = 1000;
/** 押した結果の音を鳴らす。止められていたら、戻してから鳴らす（戻るのが遅ければ、押したことと結び付かないので鳴らさない） */
export function soundWhenAwake(actx, play) {
  if (!actx) return;
  if (canSound(actx)) {
    play();
    return;
  }
  const asked = performance.now();
  actx.resume().then(
    () => {
      if (performance.now() - asked < LATE_MS) play();
    },
    (err) => console.warn(err),
  );
}

/**
 * 動画・声を流す。流れているはずのものを覚えておき、隠れている間は止めて、戻ったら続きから流す。
 * 端末は隠れたことを知らせる前に止めることがあるので、paused では見分けられない
 */
export function createPlayback(play) {
  const playing = new Set();
  const resume = () => {
    for (const el of playing) if (el.paused && !el.ended) play(el);
  };
  const pause = () => {
    if (document.hidden) for (const el of playing) el.pause();
  };
  document.addEventListener('visibilitychange', pause);
  const stopReturn = onReturn(resume);
  return {
    /** 終わり・失敗を見る。1 つの動画・声に 1 回だけ呼ぶ */
    watch(el) {
      for (const type of ['ended', 'error']) el.addEventListener(type, () => playing.delete(el));
    },
    start(el) {
      playing.add(el);
      if (!document.hidden) play(el);
    },
    /** 流れているはずのものを止めて返す。返したものは、start するまで流さない */
    cut() {
      const cut = [...playing].filter((el) => !el.ended);
      playing.clear();
      for (const el of cut) el.pause();
      return cut;
    },
    stop() {
      document.removeEventListener('visibilitychange', pause);
      stopReturn();
    },
  };
}
