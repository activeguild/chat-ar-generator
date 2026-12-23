import { describe, expect, it, vi } from 'vitest';
import { createFramePace } from '../../../runtime/frame-pace.js';

/** 細かさを変えた記録を取る、にせの renderer と時計。cost は細かさごとの 1 コマの秒数 */
function setup(full: number, cost: (ratio: number) => number) {
  let ratio = full;
  let now = 1000;
  const changes: number[] = [];
  const renderer = {
    getPixelRatio: () => ratio,
    setPixelRatio: vi.fn((next: number) => {
      ratio = next;
      changes.push(next);
    }),
  };
  const pace = createFramePace(renderer);
  return {
    pace,
    renderer,
    changes,
    ratio: () => ratio,
    /** seconds 秒のあいだ描き続ける */
    run(seconds: number, watching = true) {
      const end = now + seconds * 1000;
      while (now < end) {
        pace.tick(now, watching);
        now += cost(ratio) * 1000;
      }
    },
    stop(seconds: number) {
      now += seconds * 1000;
    },
  };
}

describe('createFramePace（docs/specs/ar360-smooth-on-slow-device.md）', () => {
  it('間に合わない端末では、2 → 1.5 → 1 の順に下げ、1 より下げない（R1・R2）', () => {
    const { run, changes } = setup(2, (ratio) => 0.02 + 0.03 * ratio);
    run(60);
    expect(changes).toEqual([1.5, 1]);
  });

  it('始めの 3 秒は下げず、2 秒続いてから下げる（決定 2・3）', () => {
    const { run, changes } = setup(2, () => 0.05);
    run(4.9);
    expect(changes).toEqual([]);
    run(0.3);
    expect(changes).toEqual([1.5]);
  });

  it('1.5 で間に合えば、そこで止まる（R1）', () => {
    const { run, changes } = setup(2, (ratio) => (ratio > 1.5 ? 0.05 : 0.03));
    run(60);
    expect(changes).toEqual([1.5]);
  });

  it('1.5 で間に合った後にまた重くなれば、1 まで下げる（R1）', () => {
    let heavy = false;
    const { run, changes } = setup(2, (ratio) =>
      ratio > 1.5 || (heavy && ratio > 1) ? 0.05 : 0.03,
    );
    run(20);
    heavy = true;
    run(20);
    expect(changes).toEqual([1.5, 1]);
  });

  it.each([
    ['1/60 秒', 1 / 60],
    ['1/30 秒（省電力）', 1 / 30],
    ['ちょうど 0.04 秒', 0.04],
  ])('1 コマ %s なら変えない（R4・決定 1）', (_name, seconds) => {
    const { run, changes } = setup(2, () => seconds);
    run(60);
    expect(changes).toEqual([]);
  });

  it('1 コマ 0.041 秒なら下げる（決定 1）', () => {
    const { run, changes } = setup(2, (ratio) => 0.0205 * ratio);
    run(20);
    expect(changes).toEqual([1.5]);
  });

  it('下げても 1 割以上速くならなければ、始めの値に戻して以後は変えない（R3）', () => {
    const { run, changes } = setup(2, () => 0.06);
    run(120);
    expect(changes).toEqual([1.5, 1, 2]);
  });

  it('ちょうど 1 割速くなったら、下げたままにする（R3）', () => {
    const { run, changes } = setup(2, (ratio) => (ratio === 1 ? 0.054 : 0.06));
    run(120);
    expect(changes).toEqual([1.5, 1]);
  });

  it('1 割に届かなければ戻す（R3）', () => {
    const { run, changes } = setup(2, (ratio) => (ratio === 1 ? 0.055 : 0.06));
    run(120);
    expect(changes).toEqual([1.5, 1, 2]);
  });

  it('1 まで下げて軽くなった後に、負荷そのものが増えても戻さない（R3）', () => {
    let load = 1;
    const cost: Record<number, number> = { 2: 0.045, 1.5: 0.042, 1: 0.025 };
    const { run, changes } = setup(2, (ratio) => (cost[ratio] as number) * load);
    run(60);
    load = 1.8;
    run(60);
    expect(changes).toEqual([1.5, 1]);
  });

  it('1.5 で間に合った後に負荷が増えて 1 へ下げたときは、その直前と比べる（R3）', () => {
    let load = 1;
    const cost: Record<number, number> = { 2: 0.045, 1.5: 0.03, 1: 0.02 };
    const { run, changes } = setup(2, (ratio) => (cost[ratio] as number) * load);
    run(30);
    load = 2.2;
    run(60);
    expect(changes).toEqual([1.5, 1]);
  });

  it('1.5 で間に合った後に、画素の数と関係なく重くなったら、1.5 に戻す（R3）', () => {
    let stuck = false;
    const { run, changes } = setup(2, (ratio) => (stuck ? 0.07 : ratio > 1.5 ? 0.05 : 0.03));
    run(30);
    stuck = true;
    run(60);
    expect(changes).toEqual([1.5, 1, 1.5]);
  });

  it.each([
    ['1.5 で', (ratio: number) => (ratio > 1.5 ? 0.041 : 0.0395), [1.5, 2]],
    ['1 で', (ratio: number) => (ratio > 1 ? 0.041 : 0.0395), [1.5, 1, 2]],
  ])('%s境目をわずかに下回っても、1 割速くなっていなければ戻す（R3）', (_name, cost, expected) => {
    const { run, changes } = setup(2, cost);
    run(60);
    expect(changes).toEqual(expected);
  });

  it('下げた後は 0.5 秒待ってから 2 秒測る（決定 3）', () => {
    const { run, changes } = setup(2, (ratio) => 0.02 + 0.03 * ratio);
    run(5.2);
    expect(changes).toEqual([1.5]);
    run(2.1);
    expect(changes).toEqual([1.5]);
    run(0.6);
    expect(changes).toEqual([1.5, 1]);
  });

  it.each([
    [0.999, [1.5]],
    [1, []],
  ])('途中で %f 秒空いたとき（決定 2 の境界）', (gap, expected) => {
    const { pace, changes } = setup(2, () => 0.05);
    let now = 0;
    const tick = (ms: number) => {
      now += ms;
      pace.tick(now, true);
    };
    pace.tick(now, true);
    // 3 秒の様子見の後、1 秒測ったところで空く
    for (let i = 0; i < 80; i += 1) tick(50);
    tick(gap * 1000);
    tick(50);
    expect(changes).toEqual(expected);
  });

  it.each([
    [1, []],
    [1.25, [1]],
    [1.5, [1]],
    [1.75, [1.5, 1]],
  ])('始めの値 %f からは %j と下げる（R2）', (full, expected) => {
    const { run, changes } = setup(full, (ratio) => 0.02 + 0.04 * ratio);
    run(60);
    expect(changes).toEqual(expected);
  });

  it('ときどき 0.5 秒止まるだけでは下げない（R1 異常・決定 2）', () => {
    const { run, stop, changes } = setup(2, () => 1 / 60);
    for (let i = 0; i < 20; i++) {
      run(1.5);
      stop(0.5);
    }
    expect(changes).toEqual([]);
  });

  it('1 秒以上空いたら、画面が隠れていたとみなして測り直す（決定 2）', () => {
    const { run, stop, changes } = setup(2, () => 0.05);
    run(4.5);
    stop(1.2);
    run(1.8);
    expect(changes).toEqual([]);
    run(0.4);
    expect(changes).toEqual([1.5]);
  });

  it('見なくてよい間（写真のプレビューなど）は測らず、その後に測り直す（決定 6）', () => {
    const { run, changes } = setup(2, () => 0.05);
    run(4.5);
    run(30, false);
    expect(changes).toEqual([]);
    run(1.8);
    expect(changes).toEqual([]);
    run(0.4);
    expect(changes).toEqual([1.5]);
  });

  it('atFull は、始めの値にして呼び、いまの値に戻す（R5）', () => {
    const { pace, run, changes, ratio } = setup(2, (r) => 0.05 + 0.02 * r);
    run(60);
    changes.length = 0;
    const seen: number[] = [];
    expect(pace.atFull(() => seen.push(ratio()))).toBe(true);
    expect(seen).toEqual([2]);
    expect(changes).toEqual([2, 1]);
  });

  it('atFull は、下げていなければ細かさに触らない（触ると画面が消える）', () => {
    const { pace, changes } = setup(2, () => 1 / 60);
    const draw = vi.fn();
    expect(pace.atFull(draw)).toBe(false);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(changes).toEqual([]);
  });

  it('atFull の中で失敗しても、いまの値に戻して失敗を伝える', () => {
    const { pace, run, ratio } = setup(2, (r) => 0.05 + 0.02 * r);
    run(60);
    expect(() =>
      pace.atFull(() => {
        throw new Error('描けない');
      }),
    ).toThrow('描けない');
    expect(ratio()).toBe(1);
  });
});
