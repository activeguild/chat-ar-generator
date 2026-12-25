import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playAmbientSound } from '../../../runtime/ambient-sound.js';
import { createClearSound } from '../../../runtime/clear-sound.js';
import { createTapSound } from '../../../runtime/tap-sound.js';
import {
  playClearSoundSample,
  playSoundSample,
  playTapSoundSample,
  stopSoundSample,
} from './soundSample';

vi.mock('../../../runtime/ambient-sound.js', () => ({ playAmbientSound: vi.fn() }));
const tap = vi.hoisted(() => vi.fn(() => 1.4));
const clear = vi.hoisted(() => ({ play: vi.fn(() => 2.4), stop: vi.fn() }));
vi.mock('../../../runtime/clear-sound.js', () => ({ createClearSound: vi.fn(() => clear) }));
vi.mock('../../../runtime/tap-sound.js', () => ({ createTapSound: vi.fn(() => tap) }));

type Gain = {
  gain: {
    value: number;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
};
let contexts: {
  gain: Gain;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  destination: object;
}[];
let closing: () => Promise<void>;
let resuming: () => Promise<void>;

class FakeAudioContext {
  currentTime = 3;
  destination = {};
  gain: Gain = {
    gain: { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  resume = vi.fn(() => resuming());
  close = vi.fn(() => closing());
  createGain = () => this.gain;
  constructor() {
    contexts.push(this);
  }
}

const context = (index: number) => contexts[index] as (typeof contexts)[number];

beforeEach(() => {
  contexts = [];
  closing = () => Promise.resolve();
  resuming = () => Promise.resolve();
  vi.useFakeTimers();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.mocked(playAmbientSound).mockClear();
  return () => {
    stopSoundSample();
    vi.runAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  };
});

describe('環境音の試し聞き（sound-choice-samples.md の R2・R3）', () => {
  it('生成ページと同じ大きさで鳴らし、12 秒で小さくして止める', () => {
    const onStop = vi.fn();
    expect(playSoundSample('waves', onStop)).toBe(true);
    const { gain, close, destination } = context(0);
    expect(gain.gain.value).toBe(0.7);
    expect(gain.connect).toHaveBeenCalledWith(destination);
    expect(playAmbientSound).toHaveBeenCalledWith(contexts[0], 'waves', gain);
    vi.advanceTimersByTime(11_999);
    expect(onStop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 3.15);
    expect(close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('別の音を鳴らすと、前の音は止まる。止めた後の時間切れは、次の音に効かない', () => {
    const first = vi.fn();
    const second = vi.fn();
    playSoundSample('waves', first);
    vi.advanceTimersByTime(5000);
    playSoundSample('fire', second);
    expect(first).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11_999);
    expect(second).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledTimes(1);
    stopSoundSample();
    expect(second).toHaveBeenCalledTimes(1);
    stopSoundSample();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('ページが隠れたら止める。見えている間の知らせでは止めない', () => {
    const onStop = vi.fn();
    playSoundSample('rain', onStop);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onStop).not.toHaveBeenCalled();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('プレビューを押してページから離れたら止める。止まった後に離れても、もう知らせない', () => {
    const onStop = vi.fn();
    playSoundSample('rain', onStop);
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('blur'));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('プレビューで流れている環境音を止める', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    const post = vi.spyOn(frame.contentWindow as Window, 'postMessage');
    playSoundSample('birds', vi.fn());
    expect(post).toHaveBeenCalledWith({ type: 'ar-quiet' }, window.location.origin);
    frame.remove();
  });

  it('音を作れない端末では false を返し、理由を残す', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('AudioContext', undefined);
    const onStop = vi.fn();
    expect(playSoundSample('waves', onStop)).toBe(false);
    expect(error).toHaveBeenCalledWith(expect.any(TypeError));
    expect(playAmbientSound).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
  });

  it('止まった状態で作られても鳴るよう、押した処理の中で動かし始める。断られたら理由を残す', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    playSoundSample('waves', vi.fn());
    expect(context(0).resume).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
    const failure = new Error('not allowed');
    resuming = () => Promise.reject(failure);
    playSoundSample('waves', vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(error).toHaveBeenCalledWith(failure);
  });

  it('閉じるのに失敗しても、理由を残すだけ', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('closed');
    closing = () => Promise.reject(failure);
    playSoundSample('waves', vi.fn());
    stopSoundSample();
    await vi.advanceTimersByTimeAsync(150);
    expect(error).toHaveBeenCalledWith(failure);
  });
});

describe('押したときの音の試し聞き（ar360-tap-sound.md の R8）', () => {
  it('1 回だけ鳴らし、鳴り終わったら止まったと知らせる', () => {
    const onStop = vi.fn();
    expect(playTapSoundSample('bell', onStop)).toBe(true);
    const { gain } = context(0);
    expect(gain.gain.value).toBe(0.7);
    expect(createTapSound).toHaveBeenCalledExactlyOnceWith(contexts[0], 'bell');
    expect(tap).toHaveBeenCalledExactlyOnceWith(gain, 0);
    expect(playAmbientSound).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1599);
    expect(onStop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('環境音を聞いている間に鳴らすと、環境音は止まる', () => {
    const waves = vi.fn();
    playSoundSample('waves', waves);
    playTapSoundSample('drum', vi.fn());
    expect(waves).toHaveBeenCalledTimes(1);
  });

  it('音の準備に失敗したら false を返し、理由を残して、作った物を閉じる', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('no buffer');
    vi.mocked(createTapSound).mockImplementationOnce(() => {
      throw failure;
    });
    const onStop = vi.fn();
    expect(playTapSoundSample('bell', onStop)).toBe(false);
    expect(error).toHaveBeenCalledWith(failure);
    expect(context(0).close).toHaveBeenCalledTimes(1);
    vi.runAllTimers();
    expect(onStop).not.toHaveBeenCalled();
  });
});

describe('クリアの音の試し聞き（find-game-clear-sound.md の R8）', () => {
  it('押したときの音を止めてすぐに 1 回鳴らし、鳴り終わったら止まったと知らせる', () => {
    const bell = vi.fn();
    const onStop = vi.fn();
    playTapSoundSample('bell', bell);
    expect(playClearSoundSample('fanfare', onStop)).toBe(true);
    expect(bell).toHaveBeenCalledTimes(1);
    expect(createClearSound).toHaveBeenCalledExactlyOnceWith(contexts[1], 'fanfare');
    expect(clear.play).toHaveBeenCalledExactlyOnceWith(context(1).gain);
    vi.advanceTimersByTime(2599);
    expect(onStop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('鳴らせなければ false を返し、作った物を閉じる', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('no source');
    clear.play.mockImplementationOnce(() => {
      throw failure;
    });
    expect(playClearSoundSample('fanfare', vi.fn())).toBe(false);
    expect(error).toHaveBeenCalledWith(failure);
    expect(context(0).close).toHaveBeenCalledTimes(1);
  });
});
