import { playAmbientSound } from '../../../runtime/ambient-sound.js';
import { createClearSound } from '../../../runtime/clear-sound.js';
import { createTapSound } from '../../../runtime/tap-sound.js';
import { quietPreviews } from './quietPreviews';

const SAMPLE_MS = 12_000;
/** 動かし始めるまでの遅れの分、短い音の終わりが切れないように待つ */
const TAP_TAIL_MS = 200;
/** 生成ページの全体の音量（runtime/ar360.js）と同じ大きさで聞かせる */
const VOLUME = 0.7;
/** 急に切ると「プツッ」と鳴るので、小さくしてから閉じる（秒） */
const FADE_OUT = 0.15;

let stopCurrent: (() => void) | undefined;

/** 鳴っている試し聞きを止める。鳴っていなければ何もしない */
export function stopSoundSample() {
  stopCurrent?.();
}

/**
 * play で鳴らし始め、play の返したミリ秒がたつまで試し聞きさせる。鳴るのは 1 つだけで、前の音は止める。
 * 止まったら（時間切れ・別の音・ページが隠れた・プレビューを押した）onStop を呼ぶ。鳴らせなければ false
 */
function startSample(play: (actx: AudioContext, volume: GainNode) => number, onStop: () => void) {
  stopSoundSample();
  let actx: AudioContext;
  try {
    actx = new AudioContext();
  } catch (err) {
    console.error(err);
    return false;
  }
  const close = () => {
    actx.close().catch((err) => console.error(err));
  };
  // Safari は止まった状態で作ることがある。動かし始められるのは、押した処理の中だけ
  actx.resume().catch((err) => console.error(err));
  let volume: GainNode;
  let length: number;
  try {
    volume = actx.createGain();
    volume.gain.value = VOLUME;
    volume.connect(actx.destination);
    length = play(actx, volume);
  } catch (err) {
    console.error(err);
    close();
    return false;
  }
  quietPreviews();

  const onVisibility = () => {
    if (document.hidden) stop();
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', stop);
    stopCurrent = undefined;
    volume.gain.setValueAtTime(VOLUME, actx.currentTime);
    volume.gain.linearRampToValueAtTime(0, actx.currentTime + FADE_OUT);
    setTimeout(close, FADE_OUT * 1000);
    onStop();
  };
  const timer = setTimeout(stop, length);
  document.addEventListener('visibilitychange', onVisibility);
  // 別のウィンドウへ移った・プレビューを押した（指でなぞったときは PreviewPanel と EditorOverlay が止める）
  window.addEventListener('blur', stop);
  stopCurrent = stop;
  return true;
}

/** 環境音を 12 秒まで試し聞きさせる。onStop と戻り値は startSample と同じ */
export function playSoundSample(sound: string, onStop: () => void): boolean {
  return startSample((actx, volume) => {
    playAmbientSound(actx, sound, volume);
    return SAMPLE_MS;
  }, onStop);
}

/** 押したときの音を 1 回鳴らす。onStop と戻り値は startSample と同じ */
export function playTapSoundSample(sound: string, onStop: () => void): boolean {
  return startSample(
    (actx, volume) => createTapSound(actx, sound)(volume, 0) * 1000 + TAP_TAIL_MS,
    onStop,
  );
}

/** クリアの音を 1 回鳴らす。onStop と戻り値は startSample と同じ */
export function playClearSoundSample(sound: string, onStop: () => void): boolean {
  return startSample(
    (actx, volume) => createClearSound(actx, sound).play(volume) * 1000 + TAP_TAIL_MS,
    onStop,
  );
}
