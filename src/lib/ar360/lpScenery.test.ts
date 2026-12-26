import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepStill, startLpScenery } from '../../../runtime/lp-scenery.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { lpNotice } from '../chat/lpNotice';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { SET_AR_CONFIG, TOOLS } from '../chat/tools';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import {
  type Ar360Config,
  type Lp,
  LpSchema,
  parseAr360Config,
  TURNING_PANORAMA_DESCRIPTION,
} from './config';
import { panoramaLpName, switchLpBackground } from './editing';
import { type PageEditor, renderAr360Page } from './page';
import { lpGrounds, patternHurts, textProblem } from './readability';

const make = (background: Lp['background']): Ar360Config => ({
  ...editConfig,
  background: { type: 'scene', scene: 'sakura-day' },
  lp: { ...editConfig.lp, background },
});
const turning = (dim = 0.5) => make({ type: 'turningPanorama', dim });
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('景色をゆっくり回す LP の背景の設定（lp-turning-scenery.md の R1・R5）', () => {
  it.each([
    [0, true],
    [0.8, true],
    [0.81, false],
    [-0.1, false],
  ])('暗さ %s', (dim, ok) => {
    expect(parseAr360Config(turning(dim)).ok).toBe(ok);
  });

  it('暗さの書き忘れは断る', () => {
    const config = make({ type: 'turningPanorama' } as never);
    expect(parseAr360Config(config)).toEqual({
      ok: false,
      errors: ['lp.background.dim: 必須です'],
    });
  });

  it('画像トラッキングでは断り、代わりの背景を伝える', () => {
    const lp: Lp = { ...itConfig.lp, background: { type: 'turningPanorama', dim: 0.5 } };
    expect(parseImageTrackingConfig({ ...itConfig, lp })).toEqual({
      ok: false,
      errors: [
        'lp.background.type: turningPanorama は 360 度 AR だけで使えます。画像トラッキングでは blurredPanorama（かざす画像をぼかして敷く）など、ほかの背景にしてください',
      ],
    });
    expect(parseImageTrackingConfig(itConfig).ok).toBe(true);
  });

  it('編集画面で選ぶと暗さ 0.5 で始まる。文字の下地の色は決まらない', () => {
    const next = switchLpBackground(make({ type: 'blurredPanorama' }), 'turningPanorama', []);
    expect(next).toEqual(turning(0.5));
    expect(lpGrounds(turning().lp)).toEqual([]);
  });

  it('体験の背景を映す LP の背景の名前', () => {
    expect(panoramaLpName(turning().lp)).toBe('360 度背景をゆっくり回す');
    expect(panoramaLpName(make({ type: 'blurredPanorama' }).lp)).toBe('360 度背景をぼかす');
    expect(panoramaLpName(make({ type: 'solid', color: '#FFFFFF' }).lp)).toBeNull();
  });

  it('Claude に選べる背景として伝える（API と Claude Code の両方の経路）', () => {
    expect(LpSchema.shape.background.options.map(({ description }) => description)).toContain(
      TURNING_PANORAMA_DESCRIPTION,
    );
    const tool = TOOLS.find(({ name }) => name === SET_AR_CONFIG);
    expect(tool?.input_schema).toMatchObject({
      properties: {
        lp: {
          properties: {
            background: {
              description: expect.stringContaining(TURNING_PANORAMA_DESCRIPTION),
              properties: { type: { enum: expect.arrayContaining(['turningPanorama']) } },
            },
          },
        },
      },
    });
  });
});

describe('LP の編集画面で直したとき、前の景色の絵から始める（R3）', () => {
  const editor: PageEditor = {
    base: '/ar/p1/',
    mode: 'lp',
    view: null,
    selected: null,
    revision: 0,
  };
  /** 編集画面のページを開き、いまの設定の景色の印（data-still）を返す */
  const openEditor = (config = turning(), of = editor) => {
    document.body.innerHTML = parse(renderAr360Page(config, of)).body.innerHTML;
    // innerHTML で入れたスクリプトは動かないので、入れ直して動かす
    const inline = document.getElementById('lp-still');
    if (inline !== null) {
      const script = document.createElement('script');
      script.textContent = inline.textContent;
      document.body.append(script);
    }
    return document.getElementById('lpPano') as HTMLElement;
  };
  const canvas = { toDataURL: () => 'data:image/jpeg;base64,AAAA' } as unknown as HTMLCanvasElement;
  const still = 'url("data:image/jpeg;base64,AAAA")';

  afterEach(() => {
    window.sessionStorage.clear();
    document.body.innerHTML = '';
  });

  it('同じ景色なら、前に描いた絵をぼかさずに見せておく', () => {
    const first = openEditor();
    expect(first.classList.contains('lp-pano-still')).toBe(false);
    keepStill(canvas, first);
    const next = openEditor(turning(0.2));
    expect(next.style.backgroundImage).toBe(still);
    expect(next.classList.contains('lp-pano-still')).toBe(true);
  });

  it.each([
    ['景色', { ...turning(), background: { type: 'scene', scene: 'beach-day' } }, editor],
    [
      '正面の向き',
      { ...turning(), background: { type: 'scene', scene: 'sakura-day', turn: 30 } },
      editor,
    ],
    ['作品', turning(), { ...editor, base: '/ar/p2/' }],
  ] as [string, Ar360Config, PageEditor][])('%sが違えば、使わない', (_, config, of) => {
    keepStill(canvas, openEditor());
    const pano = openEditor(config, of);
    expect(pano.classList.contains('lp-pano-still')).toBe(false);
    expect(pano.style.backgroundImage).toContain('-preview.jpg');
  });

  it('絵を残せない・読めないブラウザでも、ぼかした景色で続ける', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new Error('QuotaExceededError');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw error;
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw error;
    });
    keepStill(canvas, openEditor());
    expect(console.warn).toHaveBeenCalledWith(error);
    expect(openEditor().classList.contains('lp-pano-still')).toBe(false);
  });

  it('書き出すページ・ほかの背景・3D の編集画面には、印もスクリプトも入れない', () => {
    for (const html of [
      renderAr360Page(turning()),
      renderAr360Page(make({ type: 'blurredPanorama' }), editor),
      renderAr360Page(turning(), { ...editor, mode: 'scene' }),
    ]) {
      expect(html).not.toContain('lp-still');
      expect(html).not.toContain('data-still');
    }
  });
});

describe('文字の読みやすさ（R9）', () => {
  const WHITE = { fix: { color: '#FFFFFF', name: '白' } };
  const lp = (textColor: string, dim: number): Lp => ({ ...turning(dim).lp, textColor });

  it.each([
    ['#FFFFFF', 0.5, null],
    ['#FFFFFF', 0, null],
    ['#222222', 0.5, WHITE],
    // 暗くしなければ、明るい景色の上で読める
    ['#222222', 0, null],
    // どんな景色の上でも読めない
    ['#555555', 0.5, WHITE],
    ['#FFF', 0.5, null],
  ])('文字 %s・暗さ %s', (textColor, dim, expected) => {
    expect(textProblem(lp(textColor, dim))).toEqual(expected);
    expect(patternHurts(lp(textColor, dim))).toBe(false);
  });

  it('暗さの書きかけでは知らせない', () => {
    expect(textProblem(lp('#222222', Number.NaN))).toBeNull();
    expect(textProblem(lp('#222222', 1.5))).toBeNull();
  });

  it('読みにくい書き出しを Claude に伝える。前からの組み合わせは蒸し返さない', () => {
    const text = 'LP の文字と背景の明るさが近く';
    const dark = lp('#222222', 0.5);
    expect(lpNotice(null, dark)).toContain(
      `${text}、屋外のスマホなどで読みにくくなっています。文字の色を白（#FFFFFF）にしてください。`,
    );
    expect(lpNotice({ ...dark, background: { type: 'blurredPanorama' } }, dark)).toContain(text);
    expect(lpNotice(dark, { ...dark, align: 'left' })).toBe('');
    expect(lpNotice(null, lp('#FFFFFF', 0.5))).toBe('');
  });
});

describe('Claude への指示（R7）', () => {
  it('選べる背景として書き、種類を替えると使えないことと、断らずに別の背景へ替えないことを伝える', () => {
    expect(SYSTEM_PROMPT).toContain(
      '360 度背景をぼかす・360 度背景をゆっくり回す・アップロードした画像',
    );
    expect(SYSTEM_PROMPT).toContain(
      '自動で見回す・置いた物をつなぐ線・LP の後ろでゆっくり回す景色・360 度だけの体験中の画面',
    );
    expect(SYSTEM_PROMPT).toContain(
      '背景が画像・ぼかし・ゆっくり回す景色なら、選ぶとセットの色の背景に替わる',
    );
    expect(SYSTEM_PROMPT).not.toMatch(/画像かぼかし|画像やぼかし|画像・ぼかしの/);
  });
});

describe('生成ページ（R2・R4）', () => {
  it('描けるまで見せる、ぼかした粗い景色と、暗くする幕を敷く', () => {
    const doc = parse(renderAr360Page(turning(0.4)));
    const pano = doc.getElementById('lpPano');
    expect(pano?.className).toBe('lp-pano-turning');
    expect(pano?.getAttribute('style')).toBe(
      'background-image: url("./scene-sakura-day-preview.jpg")',
    );
    const shade = doc.getElementById('lpShade');
    expect(shade?.getAttribute('style')).toBe('--lp-dim: 0.4');
    expect(shade?.getAttribute('aria-hidden')).toBe('true');
    // 幕は、景色の上・文の下
    expect(pano?.nextElementSibling).toBe(shade);
    expect(shade?.nextElementSibling?.className).toBe('intro');
  });

  it('ほかの背景には幕を敷かない', () => {
    const doc = parse(renderAr360Page(make({ type: 'blurredPanorama' })));
    expect(doc.getElementById('lpPano')?.className).toBe('');
    expect(doc.getElementById('lpShade')).toBeNull();
    expect(renderImageTrackingPage(itConfig)).not.toContain('lpShade');
  });

  it('編集画面のプレビューにも同じ下地を敷く', () => {
    const editor: PageEditor = {
      base: '/ar/p1/',
      mode: 'lp',
      view: null,
      selected: null,
      revision: 0,
    };
    expect(parse(renderAr360Page(turning(), editor)).getElementById('lpShade')).not.toBeNull();
  });
});

describe('startLpScenery（R2・R3）', () => {
  const DEG = Math.PI / 180;
  let frames: Map<number, FrameRequestCallback>;
  let now: number;
  let image: object | null;
  let draw: ReturnType<typeof vi.fn<(angle: number) => void>>;
  let canvas: HTMLCanvasElement;
  const start = (turns: boolean) =>
    startLpScenery({ canvas, image: () => image, draw, turning: turns });
  /** 1 コマ進める */
  const step = (ms = 20) => {
    now += ms;
    const waiting = [...frames.values()];
    frames.clear();
    for (const frame of waiting) frame(now);
  };
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 50; i++) step();
  };
  const angle = () => (draw.mock.lastCall as [number])[0] / DEG;
  const shown = () => document.body.classList.contains('lp-scenery-on');

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="start"><div id="lpPano"></div><div id="lpShade"></div></div>';
    canvas = document.createElement('canvas');
    frames = new Map();
    now = 1000;
    image = {};
    draw = vi.fn();
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      id += 1;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (at: number) => frames.delete(at));
  });
  afterEach(() => {
    document.body.innerHTML = '';
    document.body.className = '';
    vi.unstubAllGlobals();
  });

  it('景色が届くまでは描かず、下地を見せておく', () => {
    image = null;
    const stop = start(true);
    run(1);
    expect(draw).not.toHaveBeenCalled();
    expect(shown()).toBe(false);
    window.dispatchEvent(new Event('resize'));
    expect(draw).not.toHaveBeenCalled();
    image = {};
    step();
    expect(draw).toHaveBeenCalledWith(0);
    expect(shown()).toBe(true);
    stop();
  });

  it('正面からゆっくり回り始め、120 秒で 1 周する速さになる', () => {
    const stop = start(true);
    step();
    expect(angle()).toBe(0);
    run(3);
    // 3 秒かけて速くなるので、ふつうの速さの半分ほど
    expect(angle()).toBeGreaterThan(4);
    expect(angle()).toBeLessThan(5);
    const before = angle();
    run(10);
    expect(angle() - before).toBeCloseTo(30, 5);
    stop();
  });

  it('ほかのタブから戻っても、景色は跳ばない', () => {
    const stop = start(true);
    run(5);
    const before = angle();
    step(60_000);
    expect(angle()).toBe(before);
    step(501);
    expect(angle()).toBe(before);
    step();
    expect(angle() - before).toBeCloseTo(0.06, 5);
    stop();
  });

  it('描くのが遅い端末でも、同じ速さで回る', () => {
    const stop = start(true);
    run(5);
    const before = angle();
    for (let i = 0; i < 20; i++) step(500);
    expect(angle() - before).toBeCloseTo(30, 5);
    stop();
  });

  it('止めて見せるときは正面のまま、画像が替わったときだけ描き直す', () => {
    const stop = start(false);
    run(1);
    expect(draw.mock.calls).toEqual([[0]]);
    expect(shown()).toBe(true);
    // 組み直すたびに、ぼかした景色が見えないようにする
    expect(document.getElementById('lpPano')?.style.transition).toBe('none');
    image = {};
    run(1);
    expect(draw.mock.calls).toEqual([[0], [0]]);
    stop();
  });

  it('画面の大きさが変わると、すぐに描き直す', () => {
    const stop = start(false);
    step();
    window.dispatchEvent(new Event('resize'));
    expect(draw).toHaveBeenCalledTimes(2);
    stop();
  });

  it.each([true, false])(
    'ブラウザが 3D の描画を打ち切ると、ぼかした景色に戻し、描画が戻ると続きから見せる（回す: %s）',
    (turns) => {
      const stop = start(turns);
      run(5);
      const count = draw.mock.calls.length;
      const before = angle();
      canvas.dispatchEvent(new Event('webglcontextlost'));
      expect(shown()).toBe(false);
      run(1);
      window.dispatchEvent(new Event('resize'));
      expect(draw).toHaveBeenCalledTimes(count);
      canvas.dispatchEvent(new Event('webglcontextrestored'));
      step();
      expect(draw).toHaveBeenCalledTimes(count + 1);
      expect(angle()).toBe(before);
      expect(shown()).toBe(true);
      stop();
    },
  );

  it('体験が始まったら、描くのをやめて片付ける', () => {
    const stop = start(true);
    run(1);
    const count = draw.mock.calls.length;
    stop();
    expect(shown()).toBe(false);
    run(1);
    window.dispatchEvent(new Event('resize'));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    run(1);
    expect(draw).toHaveBeenCalledTimes(count);
  });

  it('ほかの背景の LP では何もしない', () => {
    document.getElementById('lpShade')?.remove();
    const stop = start(true);
    run(1);
    expect(draw).not.toHaveBeenCalled();
    expect(shown()).toBe(false);
    stop();
  });
});
