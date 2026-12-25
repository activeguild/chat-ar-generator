import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cameraOnReturn,
  canSound,
  createPlayback,
  keepSoundAwake,
  onReturn,
  openCameraStream,
  soundWhenAwake,
} from '../../../runtime/come-back.js';

let stops: (() => void)[] = [];
let hidden = false;
beforeEach(() => {
  stops = [];
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  for (const stop of stops) stop();
});

const setHidden = (value: boolean) => {
  hidden = value;
  document.dispatchEvent(new Event('visibilitychange'));
};
const press = () => window.dispatchEvent(new Event('pointerup'));

/** 動画・声の代わり。paused と ended を、ブラウザと同じように変える */
class FakeMedia extends EventTarget {
  paused = true;
  ended = false;
  currentTime = 0;
  play = vi.fn(async () => {
    this.paused = false;
    this.ended = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
  finish() {
    this.paused = true;
    this.ended = true;
    this.dispatchEvent(new Event('ended'));
  }
}

function open() {
  const el = new FakeMedia();
  const play = vi.fn((target: FakeMedia) => void target.play());
  const playback = createPlayback(play);
  playback.watch(el);
  stops.push(playback.stop);
  return { el, play, playback };
}

describe('動画・声（ar-come-back.md の R1〜R3）', () => {
  it('隠れている間は止め、戻ったら流す', () => {
    const { el, play, playback } = open();
    playback.start(el);
    expect(play.mock.calls).toEqual([[el]]);
    el.currentTime = 3;
    setHidden(true);
    expect(el.paused).toBe(true);
    press();
    expect(el.paused).toBe(true);
    setHidden(false);
    expect(el.paused).toBe(false);
    expect(el.currentTime).toBe(3);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('drop したものは、戻っても押しても流さない', () => {
    const { el, play, playback } = open();
    playback.start(el);
    el.paused = true;
    playback.drop(el);
    setHidden(true);
    setHidden(false);
    press();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('隠れる前に端末が止めていても、戻ったら流す', () => {
    const { el, playback } = open();
    playback.start(el);
    el.paused = true;
    setHidden(true);
    setHidden(false);
    expect(el.paused).toBe(false);
  });

  it('流し直しを断られたら、次に画面を押したときに流す', () => {
    const { el, play, playback } = open();
    playback.start(el);
    setHidden(true);
    play.mockImplementationOnce(() => undefined);
    setHidden(false);
    expect(el.paused).toBe(true);
    press();
    expect(el.paused).toBe(false);
    // 流れているものは、押しても流し直さない
    press();
    expect(play).toHaveBeenCalledTimes(3);
  });

  it('終わりまで流れたもの・読めなかったもの・まだ流していないものは、流さない', () => {
    const { el, play, playback } = open();
    setHidden(true);
    setHidden(false);
    press();
    expect(play).not.toHaveBeenCalled();
    playback.start(el);
    el.finish();
    setHidden(true);
    setHidden(false);
    press();
    expect(play).toHaveBeenCalledTimes(1);
    playback.start(el);
    el.paused = true;
    el.dispatchEvent(new Event('error'));
    press();
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('終わった知らせが届く前でも、終わったものは頭から流し直さない', () => {
    const { el, play, playback } = open();
    playback.start(el);
    el.paused = true;
    el.ended = true;
    press();
    expect(play).toHaveBeenCalledTimes(1);
    expect(playback.cut()).toEqual([]);
  });

  it('cut は、流れるはずだったもの（端末が止めたものも）を止めて返し、その後は戻っても流さない', () => {
    const { el, play, playback } = open();
    const voice = new FakeMedia();
    playback.watch(voice);
    playback.start(el);
    playback.start(voice);
    voice.paused = true;
    expect(playback.cut()).toEqual([el, voice]);
    expect(el.paused).toBe(true);
    setHidden(true);
    setHidden(false);
    press();
    expect(play).toHaveBeenCalledTimes(2);
    expect(playback.cut()).toEqual([]);
  });

  it('隠れている間に始めたものは、戻ってから流す', () => {
    const { el, play, playback } = open();
    setHidden(true);
    playback.start(el);
    expect(play).not.toHaveBeenCalled();
    setHidden(false);
    expect(play.mock.calls).toEqual([[el]]);
  });
});

describe('360 度の音（R4）', () => {
  function wake(state: string) {
    const actx = { state, resume: vi.fn(() => Promise.resolve()) };
    stops.push(keepSoundAwake(actx));
    return actx;
  }

  it('止められた音を、戻ったときと、次に画面を押したときに戻す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refused = new Error('refused');
    const actx = wake('interrupted');
    actx.resume.mockRejectedValueOnce(refused);
    setHidden(true);
    press();
    expect(actx.resume).not.toHaveBeenCalled();
    setHidden(false);
    expect(actx.resume).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(refused));
    press();
    expect(actx.resume).toHaveBeenCalledTimes(2);
  });

  it('止められていなければ、何もしない', () => {
    const actx = wake('running');
    setHidden(true);
    setHidden(false);
    press();
    expect(actx.resume).not.toHaveBeenCalled();
  });
});

describe('canSound（戻った瞬間に、たまった音をまとめて鳴らさない）', () => {
  it('音が動いている間だけ鳴らせる', () => {
    expect(canSound({ state: 'running' })).toBe(true);
    expect(canSound({ state: 'suspended' })).toBe(false);
    expect(canSound({ state: 'interrupted' })).toBe(false);
    expect(canSound(null)).toBe(false);
  });
});

describe('soundWhenAwake（押した結果の音）', () => {
  it('音が動いていれば、すぐに鳴らす。音を作れない端末では何もしない', () => {
    const play = vi.fn();
    const actx = { state: 'running', resume: vi.fn() };
    soundWhenAwake(actx, play);
    expect(play).toHaveBeenCalledTimes(1);
    expect(actx.resume).not.toHaveBeenCalled();
    soundWhenAwake(null, play);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it.each([
    [999, 1],
    [1000, 0],
  ])('止められていたら、戻してから鳴らす（%i ms 後に戻ったら %i 回）', async (ms, times) => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const play = vi.fn();
    let awake = () => {};
    const back = new Promise<void>((resolve) => {
      awake = resolve;
    });
    soundWhenAwake({ state: 'interrupted', resume: () => back }, play);
    expect(play).not.toHaveBeenCalled();
    now.mockReturnValue(5000 + ms);
    awake();
    await back;
    expect(play).toHaveBeenCalledTimes(times);
  });

  it('戻すのを断られたら鳴らさず、理由を残す', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refused = new Error('refused');
    const play = vi.fn();
    soundWhenAwake({ state: 'suspended', resume: () => Promise.reject(refused) }, play);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(refused));
    expect(play).not.toHaveBeenCalled();
  });
});

describe('360 度のカメラ（R5）', () => {
  const stream = (...states: string[]) => ({
    getVideoTracks: () => states.map((readyState) => ({ readyState })),
  });
  const live = stream('live');
  const dead = stream('ended');
  it.each([
    ['「360度画像」にしている', { wants: false, stream: dead, lost: true, pressed: false }, 'none'],
    ['映像があり、戻った', { wants: true, stream: live, lost: false, pressed: false }, 'play'],
    ['映像があり、押した', { wants: true, stream: live, lost: false, pressed: true }, 'play'],
    ['切られていて、戻った', { wants: true, stream: dead, lost: false, pressed: false }, 'open'],
    ['切られていて、押した', { wants: true, stream: dead, lost: false, pressed: true }, 'none'],
    ['開き直せずに、また戻った', { wants: true, stream: null, lost: true, pressed: false }, 'open'],
    ['初めの許可を断った', { wants: true, stream: null, lost: false, pressed: false }, 'none'],
  ])('%s', (_, now, next) => {
    expect(cameraOnReturn(now)).toBe(next);
  });
});

describe('カメラを開く（R5）', () => {
  class FakeTrack extends EventTarget {
    readyState = 'live';
    stop = vi.fn();
  }
  const camera = (track: FakeTrack) => ({
    getVideoTracks: () => [track],
    getTracks: () => [track],
  });
  const setCamera = (getUserMedia: unknown) =>
    Object.defineProperty(navigator, 'mediaDevices', {
      value: getUserMedia && { getUserMedia },
      configurable: true,
    });
  const makeVideo = (play: () => Promise<void> = () => Promise.resolve()) => ({
    srcObject: null as unknown,
    play: vi.fn(play),
  });
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('外側のカメラを映す', async () => {
    const stream = camera(new FakeTrack());
    const getUserMedia = vi.fn(async () => stream);
    setCamera(getUserMedia);
    const video = makeVideo();
    const ready = vi.fn();
    expect(await openCameraStream(video, ready)).toBe('live');
    expect(video.srcObject).toBe(stream);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: 'environment' },
      audio: false,
    });
  });

  it.each([
    ['許可を断られた', new DOMException('', 'NotAllowedError'), 'refused'],
    ['ほかのアプリが使っている', new DOMException('', 'NotReadableError'), 'failed'],
  ])('%s', async (_, err, result) => {
    setCamera(() => Promise.reject(err));
    const video = makeVideo();
    expect(await openCameraStream(video, vi.fn())).toBe(result);
    expect(video.play).not.toHaveBeenCalled();
  });

  it('カメラを使う機能が無いブラウザでは failed', async () => {
    setCamera(undefined);
    expect(await openCameraStream(makeVideo(), vi.fn())).toBe('failed');
  });

  it('映し始める前に切られたら、play() が終わらなくても failed で抜ける', async () => {
    const track = new FakeTrack();
    setCamera(async () => camera(track));
    const video = makeVideo(() => {
      queueMicrotask(() => track.dispatchEvent(new Event('ended')));
      return new Promise(() => {});
    });
    expect(await openCameraStream(video, vi.fn())).toBe('failed');
    expect(video.srcObject).toBe(null);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  describe('許可の後、映像がいつまでも届かないとき（scene-background.md の R8）', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('15 秒で failed にして、カメラを消す', async () => {
      const track = new FakeTrack();
      setCamera(async () => camera(track));
      const video = makeVideo(() => new Promise(() => {}));
      const done = vi.fn();
      void openCameraStream(video, vi.fn()).then(done);
      await vi.advanceTimersByTimeAsync(14_999);
      expect(done).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(done).toHaveBeenCalledExactlyOnceWith('failed');
      expect(video.srcObject).toBe(null);
      expect(track.stop).toHaveBeenCalledTimes(1);
    });

    it('隠れている間に 15 秒たったら、戻るまで待つ。戻ったことは、failed より先に伝わる', async () => {
      const track = new FakeTrack();
      setCamera(async () => camera(track));
      const order: string[] = [];
      stops.push(onReturn(() => order.push('戻った')));
      void openCameraStream(
        makeVideo(() => new Promise(() => {})),
        vi.fn(),
      ).then((result) => order.push(result));
      await vi.advanceTimersByTimeAsync(5000);
      setHidden(true);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(order).toEqual([]);
      expect(track.stop).not.toHaveBeenCalled();
      setHidden(false);
      await vi.advanceTimersByTimeAsync(0);
      expect(order).toEqual(['戻った', 'failed']);
    });

    it('許可の答えは、いつまでも待つ', async () => {
      setCamera(() => new Promise(() => {}));
      const done = vi.fn();
      void openCameraStream(makeVideo(), vi.fn()).then(done);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(done).not.toHaveBeenCalled();
    });

    it('映ったら、時計を残さない', async () => {
      setCamera(async () => camera(new FakeTrack()));
      expect(await openCameraStream(makeVideo(), vi.fn())).toBe('live');
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it('すでに切られたカメラを渡されたら failed。映せなかった（許可の誤りでも）ときも failed で、カメラを消す', async () => {
    const dead = new FakeTrack();
    dead.readyState = 'ended';
    setCamera(async () => camera(dead));
    const video = makeVideo(() => Promise.reject(new DOMException('', 'NotAllowedError')));
    expect(await openCameraStream(video, vi.fn())).toBe('failed');
    expect(video.play).not.toHaveBeenCalled();
    const track = new FakeTrack();
    setCamera(async () => camera(track));
    expect(await openCameraStream(video, vi.fn())).toBe('failed');
    expect(track.stop).toHaveBeenCalledTimes(1);
  });
});

describe('onReturn', () => {
  it('戻ったときと押したときに、押したかを渡して呼ぶ。やめると呼ばない', () => {
    const back = vi.fn();
    const stop = onReturn(back);
    setHidden(true);
    press();
    expect(back).not.toHaveBeenCalled();
    setHidden(false);
    press();
    expect(back.mock.calls).toEqual([[false], [true]]);
    stop();
    setHidden(true);
    setHidden(false);
    press();
    expect(back).toHaveBeenCalledTimes(2);
  });
});
