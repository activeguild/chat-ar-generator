import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLookHint } from '../../../runtime/look-hint.js';

const DEG = Math.PI / 180;
/** 方角（度。右が正）・見上げる角度（度）を向いたときの、見ている向き */
const facing = (azimuth: number, up = 0) => ({
  x: Math.sin(azimuth * DEG) * Math.cos(up * DEG),
  y: Math.sin(up * DEG),
  z: -Math.cos(azimuth * DEG) * Math.cos(up * DEG),
});

let slot: HTMLElement;
let hint: ReturnType<typeof createLookHint>;
beforeEach(() => {
  document.body.innerHTML =
    '<div class="hud-top"><i></i></div><div class="hud-bottom"><p id="slot"></p><i></i></div>';
  slot = document.getElementById('slot') as HTMLElement;
  hint = createLookHint(slot, ['スマホをぐるっと動かして、', 'まわりを見てみましょう']);
});
afterEach(() => hint.end());
const shown = () => slot.childElementCount > 0;
/** 1 コマ（0.02 秒）ずつ、その方角を順に向く */
const look = (...azimuths: number[]) => {
  for (const azimuth of azimuths) hint.update(0.02, facing(azimuth));
};

describe('createLookHint（始めた直後の、見回せることの案内。ar360-look-hint.md）', () => {
  it('出すまでは空で、出すと文と絵が入る（R1）', () => {
    look(0, 90);
    expect(shown()).toBe(false);
    hint.show();
    expect(slot.textContent).toBe('スマホをぐるっと動かして、まわりを見てみましょう');
    expect([...slot.querySelectorAll('span')].map((span) => span.textContent)).toEqual([
      'スマホをぐるっと動かして、',
      'まわりを見てみましょう',
    ]);
    expect(slot.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it.each([
    ['右へ 44 度', [0, 20, 44], true],
    ['右へ 46 度', [0, 20, 46], false],
    ['左へ 46 度', [0, -20, -46], false],
    ['左右に 23 度ずつ', [0, 23, 0, -23], false],
    ['左右に 10 度ずつ、何度も', [0, 10, -10, 10, -10, 10, -10], true],
    ['真後ろをまたいで 20 度', [170, 180, 190], true],
    ['真後ろをまたいで 46 度', [160, 180, 206], false],
  ])('%s見回すと、出ているか: %s', (_name, azimuths, expected) => {
    hint.show();
    look(...azimuths);
    expect(shown()).toBe(expected);
  });

  it('始めに真横を向いていても、そこから数える（R2）', () => {
    hint.show();
    look(90);
    expect(shown()).toBe(true);
    look(134);
    expect(shown()).toBe(true);
    look(136);
    expect(shown()).toBe(false);
  });

  it('スマホを起こすだけでは消えない。足元を向いている間の方角の揺れは数えない（R2）', () => {
    hint.show();
    for (const [azimuth, up] of [
      [0, -80],
      [170, -75],
      [40, -65],
      [5, -50],
      [0, 0],
      [0, 60],
    ] as const)
      hint.update(0.02, facing(azimuth, up));
    expect(shown()).toBe(true);
  });

  it('見回さなくても 12 秒で消える（R2）', () => {
    hint.show();
    hint.update(11.9, facing(0));
    expect(shown()).toBe(true);
    hint.update(0.1, facing(0));
    expect(shown()).toBe(false);
  });

  it('消すとすぐ空になり、もう出ない（R3）', () => {
    hint.show();
    hint.end();
    expect(shown()).toBe(false);
    hint.show();
    expect(shown()).toBe(false);
  });

  it('出す前に消したら、この後も出ない（R3）', () => {
    hint.end();
    hint.show();
    expect(shown()).toBe(false);
  });

  it('出ている間にもう一度出しても、時間は数え直さない（R2）', () => {
    hint.show();
    hint.update(7, facing(0));
    hint.show();
    hint.update(5, facing(0));
    expect(shown()).toBe(false);
  });

  it('案内を出す所の無いページ（前に書き出した index.html）でも、止まらない（R7）', () => {
    const none = createLookHint(null, ['スマホをぐるっと動かして、']);
    none.show();
    none.update(20, facing(0));
    none.end();
    expect(document.body.textContent).toBe('');
  });
});

describe('案内を出す段（R1・R4）', () => {
  /** 高さ 400（中央は 200）の画面で、案内が下の段なら上端 top、上の段なら下端 bottom に来ることにする */
  const place = (top: number, bottom: number) => {
    window.innerHeight = 400;
    slot.getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  };
  const row = () => slot.parentElement?.className;

  it('中央から 32px 離れていれば、下の段の先頭', () => {
    place(232, 100);
    hint.show();
    expect(row()).toBe('hud-bottom');
    expect(slot.previousSibling).toBeNull();
  });

  it('中央にかかり、上の段のほうが離れるなら、上の段の終わり', () => {
    place(231, 168);
    hint.show();
    expect(row()).toBe('hud-top');
    expect(slot.nextSibling).toBeNull();
  });

  it('上の段のほうが中央に深くかかるなら、下の段のまま', () => {
    place(222, 179);
    hint.show();
    expect(row()).toBe('hud-bottom');
    expect(slot.previousSibling).toBeNull();
  });

  it('スマホの向きを変えたら選び直し、消えた後は動かさない', () => {
    place(231, 100);
    hint.show();
    expect(row()).toBe('hud-top');
    place(300, 100);
    window.dispatchEvent(new Event('resize'));
    expect(row()).toBe('hud-bottom');
    hint.end();
    place(231, 100);
    window.dispatchEvent(new Event('resize'));
    expect(row()).toBe('hud-bottom');
  });
});
