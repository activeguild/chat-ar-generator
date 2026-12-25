import { playAmbientSound } from '../../../runtime/ambient-sound.js';
import { quietPreviews } from './quietPreviews';

const SAMPLE_MS = 12_000;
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
 * 環境音を 12 秒まで試し聞きさせる。鳴るのは 1 つだけで、前の音は止める。
 * 止まったら（時間切れ・別の音・ページが隠れた・プレビューを押した）onStop を呼ぶ。鳴らせなければ false
 */
export function playSoundSample(sound: string, onStop: () => void): boolean {
  stopSoundSample();
  let actx: AudioContext;
  let volume: GainNode;
  try {
    actx = new AudioContext();
    volume = actx.createGain();
  } catch (err) {
    console.error(err);
    return false;
  }
  // Safari は止まった状態で作ることがある。動かし始められるのは、押した処理の中だけ
  actx.resume().catch((err) => console.error(err));
  quietPreviews();
  volume.gain.value = VOLUME;
  volume.connect(actx.destination);
  playAmbientSound(actx, sound, volume);

  // プレビューは同じオリジンのページ
  const previews = [...document.querySelectorAll('iframe')];
  const onVisibility = () => {
    if (document.hidden) stop();
  };
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', stop);
    for (const frame of previews) frame.contentWindow?.removeEventListener('pointerdown', stop);
    stopCurrent = undefined;
    volume.gain.setValueAtTime(VOLUME, actx.currentTime);
    volume.gain.linearRampToValueAtTime(0, actx.currentTime + FADE_OUT);
    setTimeout(() => {
      actx.close().catch((err) => console.error(err));
    }, FADE_OUT * 1000);
    onStop();
  };
  const timer = setTimeout(stop, SAMPLE_MS);
  document.addEventListener('visibilitychange', onVisibility);
  // プレビューに触れると、その環境音が戻るので、重ねて鳴らさない。指でなぞるだけでは blur にならない
  window.addEventListener('blur', stop);
  for (const frame of previews) frame.contentWindow?.addEventListener('pointerdown', stop);
  stopCurrent = stop;
  return true;
}
