/**
 * 別のアプリ・電話に移って戻ったときに、体験を続きから動かす（docs/specs/ar-come-back.md）。
 * スマホのブラウザは、隠れたページの動画・声・音・カメラの映像を止め、戻っても自分では流し直さない
 */

/**
 * 戻ったときと、画面を押したとき（端末が、押すまで流させないことがある）に、back(押したか) を呼ぶ。
 * 返した関数を呼ぶと、見るのをやめる
 */
export function onReturn(back) {
  const update = () => {
    if (!document.hidden) back(false);
  };
  const press = () => {
    if (!document.hidden) back(true);
  };
  document.addEventListener('visibilitychange', update);
  window.addEventListener('pointerup', press);
  return () => {
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('pointerup', press);
  };
}

/** カメラの映像が、端末に切られていないか */
export const isLive = (stream) =>
  stream?.getVideoTracks().every((track) => track.readyState === 'live') ?? false;

// 許可された後、映像を待つ長さ。ほかのアプリがカメラを使っていると、play() が終わらない端末がある
const VIDEO_MS = 15000;

/**
 * カメラを開いて video に映す。映せる前に ready を呼ぶ。使えれば 'live'、許可を断られたら 'refused'、ほかは 'failed' を返す。
 * 映し始める前に端末に切られると、play() が終わらないことがあるので、切られたことも待つ。映像が届かないままなら failed にする
 */
export async function openCameraStream(video, ready) {
  let stream = null;
  let timer;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    const cut = new Promise((_, reject) => {
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => reject(new Error('camera was cut')));
      }
      const late = () => reject(new Error('camera video did not come'));
      // 隠れている間に諦めると、戻ったときの開き直し（ar360.js）が間に合わず、使えない案内が先に出る。
      // 戻ったことは、先に見ている onReturn に先に伝わる
      timer = setTimeout(() => {
        if (document.hidden) document.addEventListener('visibilitychange', late, { once: true });
        else late();
      }, VIDEO_MS);
    });
    // すでに切られている stream には、ended が来ない
    if (!isLive(stream)) throw new Error('camera was cut');
    ready();
    video.srcObject = stream;
    await Promise.race([video.play(), cut]);
    return 'live';
  } catch (err) {
    console.warn(err);
    // 開けたのに映せなかったカメラを、点けたままにしない
    for (const track of stream?.getTracks() ?? []) track.stop();
    video.srcObject = null;
    return stream === null && err?.name === 'NotAllowedError' ? 'refused' : 'failed';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 戻ったとき・画面を押したときに、背景のカメラをどうするか。play は止まった映像を流す、open は開き直す。
 * lost は、許可を断られたのではない理由で開けないままか。押すたびに許可を求めないよう、開き直すのは戻ったときだけ
 */
export function cameraOnReturn({ wants, stream, lost, pressed }) {
  if (!wants) return 'none';
  if (isLive(stream)) return 'play';
  return !pressed && (stream || lost) ? 'open' : 'none';
}

/** 音を出せる状態へ戻す。iOS の Safari は、電話などで止めると 'interrupted' にする */
export function wakeSound(actx) {
  if (actx.state !== 'running') actx.resume().catch((err) => console.warn(err));
}

/** 端末に止められた AudioContext を戻す */
export function keepSoundAwake(actx) {
  return onReturn(() => wakeSound(actx));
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
    /** 流れているはずのものから外す。戻っても押しても流さない */
    drop: (el) => playing.delete(el),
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
