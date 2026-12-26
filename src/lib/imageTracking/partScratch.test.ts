import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPartScratch } from '../../../runtime/part-scratch.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

type Pen = Record<
  'fillText' | 'moveTo' | 'lineTo' | 'stroke' | 'drawImage',
  ReturnType<typeof vi.fn>
> & {
  font: string;
  globalAlpha: number;
};
/** canvas ごとの描いた記録。1 つの部品につき、重ねた絵・面の順に作られる */
let pens: Pen[];
const penAt = (index: number) => pens[index] as Pen;
const makePen = (): Pen =>
  ({
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    fillText: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    drawImage: vi.fn(),
    font: '',
    globalAlpha: 1,
  }) as unknown as Pen;

type Part = { covered: boolean; seen: boolean };
type Material = { map: { image: { width: number; height: number } } };

function setup({ reduceMotion = false } = {}) {
  document.body.innerHTML = '<canvas id="gl"></canvas><div id="dock"><p>音</p></div>';
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  canvas.setPointerCapture = vi.fn();
  let front: Part | null = null;
  let spot: { x: number; y: number } | null = { x: 0, y: 0 };
  let busy = false;
  const onReveal = vi.fn();
  const scratch = createPartScratch(THREE, {
    canvas,
    dock: document.getElementById('dock') as HTMLElement,
    reduceMotion,
    dragPx: 8,
    coveredAt: () => (front?.covered ? front : null),
    spotOn: () => spot,
    isSeen: (part: Part) => part.seen,
    isBusy: () => busy,
    onReveal,
  });
  const passed = vi.fn();
  canvas.addEventListener('pointerdown', passed);
  const lay = (
    width = 1000,
    height = 250,
    image: { width: number; height: number } = { width, height },
    redrawn?: () => HTMLCanvasElement,
  ) => {
    // 部品は、画像を読み終えるまでも隠れたことになっている（image-tracking.js）
    const part: Part = { covered: true, seen: true };
    const material: Material = { map: { image } };
    const plain = material.map;
    scratch.lay(part, material, redrawn);
    return { part, material, plain };
  };
  const fire = (type: string, x: number, y: number, init: PointerEventInit = {}) => {
    // 板の左上が (0, 0)、右下が (1, 1)
    if (spot) spot = { x, y: 1 - y };
    canvas.dispatchEvent(
      new PointerEvent(type, {
        clientX: x * 300,
        clientY: y * 300,
        pointerId: 1,
        isPrimary: true,
        cancelable: true,
        ...init,
      }),
    );
  };
  return {
    scratch,
    lay,
    fire,
    onReveal,
    passed,
    canvas,
    swipe: (y: number, from = 0, to = 1) => {
      fire('pointerdown', from, y);
      fire('pointermove', to, y);
      fire('pointerup', to, y);
    },
    touch: (part: Part | null) => {
      front = part;
    },
    miss: (value: boolean) => {
      spot = value ? null : { x: 0, y: 0 };
    },
    setBusy: (value: boolean) => {
      busy = value;
    },
    button: () => document.querySelector<HTMLButtonElement>('#dock > .scratch-reveal'),
  };
}

beforeEach(() => {
  pens = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const pen = makePen();
    pens.push(pen);
    return pen as never;
  });
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('createPartScratch（画像・文字を隠す銀色の面。docs/specs/part-scratch.md）', () => {
  it('隠す部品が無ければ、何も置かない（R1）', () => {
    const { scratch, button, fire, passed } = setup();
    scratch.update(0.1);
    fire('pointerdown', 0.5, 0.5);
    expect(button()).toBeNull();
    expect(passed).toHaveBeenCalledOnce();
    expect(scratch.endPress()).toEqual({ taken: false, part: null });
  });

  it.each([
    ['横長の文字', 2000, 500, 1024, 256, (1024 * 0.9) / 13],
    ['縦長の画像', 300, 900, 341, 1024, (341 * 0.9) / 13],
    ['とても細長い文字', 3000, 144, 1024, 49, 49 / 2],
  ])('%s: 板の全体を面で隠し、文を板に収まる大きさで出す（R2）', (_, w, h, width, height, size) => {
    const { lay } = setup();
    const { part, material, plain } = lay(w, h);
    expect(part.covered).toBe(true);
    expect(material.map).not.toBe(plain);
    expect(material.map.image).toMatchObject({ width, height });
    const [drawn, silver] = [penAt(0), penAt(1)];
    expect(silver.fillText).toHaveBeenCalledExactlyOnceWith(
      'ここを指でこすってください',
      width / 2,
      height / 2,
    );
    expect(Number.parseFloat(silver.font.replace('700 ', ''))).toBeCloseTo(size, 3);
    // 中身を描いてから、面を重ねる
    expect(drawn.drawImage.mock.calls.map(([image]) => image)).toEqual([
      plain.image,
      expect.any(HTMLCanvasElement),
    ]);
  });

  it('なぞった所だけを消し、半分に届くまでは残す。手に取る動き・回り込みへは渡さない（R3・R4）', () => {
    const { scratch, lay, touch, fire, passed, onReveal, canvas } = setup();
    const { part } = lay(1000, 1000);
    touch(part);
    fire('pointerdown', 0.1, 0.2);
    fire('pointermove', 0.5, 0.25);
    const silver = penAt(1);
    expect(silver.moveTo).toHaveBeenLastCalledWith(0.1 * 1024, expect.closeTo(0.2 * 1024, 5));
    expect(silver.lineTo).toHaveBeenLastCalledWith(0.5 * 1024, 0.25 * 1024);
    expect(canvas.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    fire('pointerup', 0.5, 0.25);
    fire('pointermove', 0.9, 0.9);
    expect(silver.stroke).toHaveBeenCalledTimes(2);
    expect(passed).not.toHaveBeenCalled();
    // 描き直すのは、次のフレームで 1 回だけ
    const drawn = penAt(0).drawImage;
    expect(drawn).toHaveBeenCalledTimes(2);
    scratch.update(0.016);
    scratch.update(0.016);
    expect(drawn).toHaveBeenCalledTimes(4);
    expect(part.covered).toBe(true);
    expect(onReveal).not.toHaveBeenCalled();
  });

  it('部品の外へ出ている間は消さず、戻った所から消す（R3）', () => {
    const { lay, touch, fire, miss } = setup();
    touch(lay(1000, 1000).part);
    fire('pointerdown', 0.1, 0.1);
    miss(true);
    fire('pointermove', 0.5, 0.5);
    const silver = penAt(1);
    expect(silver.stroke).toHaveBeenCalledTimes(1);
    miss(false);
    fire('pointermove', 0.8, 0.9);
    expect(silver.moveTo).toHaveBeenLastCalledWith(
      0.8 * 1024 - 0.01,
      expect.closeTo(0.9 * 1024, 5),
    );
  });

  it('同じ所だけを何度なぞっても、残りの面は消えない（R4）', () => {
    const { lay, touch, swipe, onReveal, scratch } = setup();
    const { part } = lay(1000, 1000);
    touch(part);
    for (let i = 0; i < 20; i++) swipe(0.5);
    scratch.update(1);
    expect(part.covered).toBe(true);
    expect(onReveal).not.toHaveBeenCalled();
  });

  it('半分以上こすると、残りの面が薄くなって消え、元の絵に戻る。演出は 1 回だけ（R4）', () => {
    const { lay, touch, swipe, onReveal, scratch, button, passed, fire } = setup();
    const { part, material, plain } = lay();
    touch(part);
    scratch.update(0.016);
    expect(button()?.hidden).toBe(false);
    // 1 回なぞると約 4 割。まだ残る
    swipe(0.2);
    expect(onReveal).not.toHaveBeenCalled();
    swipe(0.6);
    expect(onReveal).toHaveBeenCalledOnce();
    scratch.update(0.15);
    // 半分の濃さ。ボタンは先に消す
    expect(penAt(0).globalAlpha).toBeCloseTo(0.5, 5);
    expect(button()?.hidden).toBe(true);
    expect(part.covered).toBe(true);
    // 薄くなっている間に触れても、もう 1 度は出さず、ほかの動きも始めない
    fire('pointerdown', 0.5, 0.5);
    fire('pointermove', 0.9, 0.5);
    expect(scratch.endPress()).toEqual({ taken: true, part: null });
    expect(passed).not.toHaveBeenCalled();
    scratch.update(0.16);
    expect(part.covered).toBe(false);
    expect(material.map).toBe(plain);
    expect(onReveal).toHaveBeenCalledOnce();
    // 面が無くなれば、いままでどおり触れられる
    fire('pointerdown', 0.5, 0.5);
    expect(passed).toHaveBeenCalledOnce();
  });

  it('「視差効果を減らす」が ON なら、次のフレームですぐ消す（R4）', () => {
    const { lay, touch, swipe, scratch } = setup({ reduceMotion: true });
    const { part, material, plain } = lay();
    touch(part);
    swipe(0.2);
    swipe(0.6);
    scratch.update(0.016);
    expect(part.covered).toBe(false);
    expect(material.map).toBe(plain);
  });

  it('「こすらずに見る」は、見えている部品の面だけをすべて消す（R5・R7）', () => {
    const { lay, scratch, button, onReveal, setBusy } = setup();
    const [a, b, late] = [lay(), lay(), lay()];
    expect(document.querySelectorAll('.scratch-reveal')).toHaveLength(1);
    expect(button()?.textContent).toBe('こすらずに見る');
    late.part.seen = false;
    scratch.update(0.016);
    expect(button()?.hidden).toBe(false);
    // 説明を読んでいる・手に取っている間はしまう
    setBusy(true);
    scratch.update(0.016);
    expect(button()?.hidden).toBe(true);
    setBusy(false);
    button()?.click();
    button()?.click();
    expect(onReveal).toHaveBeenCalledOnce();
    scratch.update(1);
    expect([a, b, late].map(({ part }) => part.covered)).toEqual([false, false, true]);
    expect(button()?.hidden).toBe(true);
    late.part.seen = true;
    scratch.update(0.016);
    expect(button()?.hidden).toBe(false);
  });

  it('「こすらずに見る」を続けて 2 回押したとき、消えたボタンの後ろに当たる 2 回目は受けない（R5）', () => {
    const { lay, scratch, button, canvas } = setup();
    lay();
    scratch.update(0.016);
    const send = (target: EventTarget | null, type: string, timeStamp: number) =>
      target?.dispatchEvent(
        Object.defineProperty(new MouseEvent(type), 'timeStamp', { value: timeStamp }),
      );
    send(button(), 'click', 1000);
    // 触れたのが早ければ、長く置いてから離しても 2 回目とみなす
    send(canvas, 'pointerdown', 1399);
    send(canvas, 'pointerup', 1900);
    expect(scratch.endPress()).toEqual({ taken: true, part: null });
    send(canvas, 'pointerdown', 1400);
    expect(scratch.endPress()).toEqual({ taken: false, part: null });
  });

  it('なぞったまま「こすらずに見る」を押し、なぞり続けても、演出は 1 回だけ（R4・R5）', () => {
    const { lay, touch, fire, scratch, button, onReveal } = setup();
    const { part } = lay();
    touch(part);
    fire('pointerdown', 0, 0.2);
    fire('pointermove', 1, 0.2);
    scratch.update(0.016);
    button()?.click();
    scratch.update(0.2);
    fire('pointermove', 1, 0.6);
    fire('pointermove', 0, 0.6);
    scratch.update(0.2);
    expect(part.covered).toBe(false);
    expect(onReveal).toHaveBeenCalledOnce();
  });

  it('なぞっている途中で見失っても、こすった分は残り、外の間は消さない（R7）', () => {
    const { lay, touch, fire } = setup();
    const { part } = lay(1000, 1000);
    touch(part);
    fire('pointerdown', 0.1, 0.1);
    part.seen = false;
    fire('pointermove', 0.9, 0.1);
    expect(penAt(1).stroke).toHaveBeenCalledTimes(1);
    part.seen = true;
    fire('pointermove', 0.9, 0.2);
    expect(penAt(1).stroke).toHaveBeenCalledTimes(2);
  });

  it('面を押しただけなら部品を返し、なぞった後は返さない。次に触れたら忘れる（R6）', () => {
    const { lay, touch, fire, scratch } = setup();
    const { part } = lay(1000, 1000);
    touch(part);
    fire('pointerdown', 0.1, 0.1);
    fire('pointermove', 0.11, 0.1);
    fire('pointerup', 0.11, 0.1);
    expect(scratch.endPress()).toEqual({ taken: true, part });
    expect(scratch.endPress()).toEqual({ taken: false, part: null });
    fire('pointerdown', 0.1, 0.1);
    fire('pointermove', 0.5, 0.1);
    fire('pointermove', 0.1, 0.1);
    fire('pointerup', 0.1, 0.1);
    expect(scratch.endPress()).toEqual({ taken: true, part: null });
    // 長くなぞると click は来ない。次に別の所を押した click まで持ち越さない
    fire('pointerdown', 0.1, 0.1);
    touch(null);
    fire('pointerdown', 0.1, 0.1);
    expect(scratch.endPress()).toEqual({ taken: false, part: null });
  });

  it('2 本目の指と右クリックではこすらない。なぞっている間の 2 本目は、回り込みへも渡さない（R3）', () => {
    const { lay, touch, fire, passed } = setup();
    touch(lay(1000, 1000).part);
    const second = { pointerId: 2, isPrimary: false };
    fire('pointerdown', 0.1, 0.1, second);
    fire('pointerdown', 0.1, 0.1, { button: 2 });
    expect(passed).toHaveBeenCalledTimes(2);
    fire('pointerdown', 0.1, 0.1);
    fire('pointerdown', 0.9, 0.9, second);
    fire('pointermove', 0.8, 0.9, second);
    expect(passed).toHaveBeenCalledTimes(2);
    expect(penAt(1).stroke).toHaveBeenCalledTimes(1);
    fire('pointerup', 0.8, 0.9, second);
    fire('pointermove', 0.2, 0.1);
    expect(penAt(1).stroke).toHaveBeenCalledTimes(2);
  });

  it('ブラウザが描いた物を捨てて作り直したら、中身と面を描き直す（R3）', () => {
    const { scratch, lay, touch, fire } = setup();
    const content = document.createElement('canvas');
    Object.assign(content, { width: 600, height: 200 });
    const again = document.createElement('canvas');
    const redrawn = vi.fn(() => again);
    const { part, material, plain } = lay(content.width, content.height, content, redrawn);
    const board = material.map.image as HTMLCanvasElement;
    touch(part);
    fire('pointerdown', 0.1, 0.2);
    fire('pointermove', 0.9, 0.2);
    fire('pointerup', 0.9, 0.2);
    scratch.update(0.016);
    const [drawn, silver] = [penAt(0), penAt(1)];
    const composed = drawn.drawImage.mock.calls;
    const cover = composed[1]?.[0] as HTMLCanvasElement;
    const before = composed.length;

    cover.dispatchEvent(new Event('contextrestored'));
    expect(silver.fillText).toHaveBeenCalledTimes(2);
    expect(redrawn).not.toHaveBeenCalled();
    scratch.update(0.016);
    expect(composed.length).toBe(before + 2);
    // 前にこすった分は数え直す。同じ量をもう 1 度こすっても、半分には届かない
    fire('pointerdown', 0.1, 0.8);
    fire('pointermove', 0.9, 0.8);
    fire('pointerup', 0.9, 0.8);
    scratch.update(1);
    expect(part.covered).toBe(true);

    content.dispatchEvent(new Event('contextrestored'));
    expect(redrawn).toHaveBeenCalledOnce();
    expect(plain).toMatchObject({ needsUpdate: true });
    expect(penAt(2).drawImage).toHaveBeenCalledExactlyOnceWith(again, 0, 0);
    scratch.update(0.016);
    const last = composed.length;
    board.dispatchEvent(new Event('contextrestored'));
    scratch.update(0.016);
    expect(composed.length).toBe(last + 2);
  });

  it('面を描けない端末では、始めから見せる（R8）', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { lay, scratch, button } = setup();
    const { part, material, plain } = lay();
    scratch.update(0.016);
    expect(part.covered).toBe(false);
    expect(material.map).toBe(plain);
    expect(button()).toBeNull();
  });
});
