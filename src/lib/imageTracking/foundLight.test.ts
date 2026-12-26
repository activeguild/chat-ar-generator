import { describe, expect, it } from 'vitest';
import { createFoundLight, foundLightColor, LIGHT_SECONDS } from '../../../runtime/found-light.js';
import { itConfig } from '../../../test/imageTrackingConfig';
import { nextRequests } from '../chat/nextRequests';
import { keepPartFeatures } from '../chat/partFeatures';
import { FOUND_LIGHTS, type FoundLight, parseImageTrackingConfig } from './config';
import { renderImageTrackingPage } from './page';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

const featuresOf = (foundLight?: FoundLight) => ({
  ...itConfig.features,
  ...(foundLight !== undefined && { foundLight }),
});
const make = (foundLight?: FoundLight) => ({ ...itConfig, features: featuresOf(foundLight) });

describe('見つけたときの光の設定（image-tracking-found-light.md の R1・R8・R9・R10）', () => {
  it('決めた種類だけを受け付ける', () => {
    expect(FOUND_LIGHTS).toEqual(['none', 'frame', 'sweep', 'ripple']);
    for (const foundLight of [undefined, ...FOUND_LIGHTS]) {
      const config = make(foundLight);
      expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    }
    const flash = { ...itConfig, features: { ...itConfig.features, foundLight: 'flash' } };
    expect(parseImageTrackingConfig(flash)).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^features\.foundLight: /)],
    });
  });

  it('省いた書き出しでは前の値を残し、消し方を伝える', () => {
    expect(keepPartFeatures(featuresOf('sweep'), featuresOf())).toEqual({
      features: featuresOf('sweep'),
      notice:
        'features.foundLight（sweep）は書かれていなかったので、前の値を残しました。見つけたときの光を消すときは features.foundLight に "none" を書いてください。',
    });
    for (const [previous, next] of [
      [featuresOf('sweep'), featuresOf('none')],
      [featuresOf('sweep'), featuresOf('ripple')],
      [featuresOf('none'), featuresOf()],
      [null, featuresOf()],
    ] as const) {
      expect(keepPartFeatures(previous, next)).toEqual({ features: next, notice: '' });
    }
  });

  it('次に頼めることは、使っていないときだけ出す', () => {
    const wanted = (foundLight?: FoundLight) =>
      nextRequests(make(foundLight)).some((r) => r.label === '見つけた瞬間に光らせる');
    expect([undefined, ...FOUND_LIGHTS].map(wanted)).toEqual([true, true, false, false, false]);
  });

  it('ページが found-light.js を先に読む', () => {
    expect(renderImageTrackingPage(itConfig)).toContain('./found-light.js');
  });
});

describe('光の色（R5）', () => {
  it.each([
    ['#E8505B', '#111111', '#E8505B'],
    // 鮮やかな黄・水色は白と、濃い青は黒と、ほとんど同じ明るさだが、色は付いて見える
    ['#FFE600', '#2E6BE5', '#FFE600'],
    ['#00FFFF', '#2E6BE5', '#00FFFF'],
    ['#0000CC', '#2E6BE5', '#0000CC'],
    ['#FFFFFF', '#2E6BE5', '#2E6BE5'],
    ['#FFF8E1', '#2E6BE5', '#2E6BE5'],
    ['#14213D', '#2E6BE5', '#2E6BE5'],
    ['#FFFFFF', '#111111', '#F2A541'],
    // 編集画面で打っている途中の色
    ['#FF', '#2e6be5', '#2e6be5'],
    ['#FF', '', '#F2A541'],
  ])('ボタン %s・文字 %s なら %s', (buttonColor, textColor, color) => {
    expect(foundLightColor({ buttonColor, textColor })).toBe(color);
  });
});

describe('光らせる（R2〜R4・R6）', () => {
  const light = (type: FoundLight | undefined, reduceMotion = false) =>
    createFoundLight(THREE, { type, color: '#E8505B', aspect: 1.4, reduceMotion });

  it('見つけると光り、0.7 秒を部品の待ち時間として返す。1.4 秒で消える', () => {
    for (const type of ['frame', 'sweep', 'ripple'] as const) {
      const { object, found, update } = light(type);
      expect(object.visible).toBe(false);
      expect(found(10, 500)).toBe(0.7);
      expect(object.visible).toBe(true);
      update(10.7);
      expect(object.visible).toBe(true);
      expect(object.material.uniforms.progress.value).toBeCloseTo(0.5, 5);
      update(10 + LIGHT_SECONDS);
      expect(object.visible).toBe(false);
    }
    expect(LIGHT_SECONDS).toBe(1.4);
  });

  it('見失って 3 秒たたないうちに見つけ直しても光らず、待たせない。3 秒ちょうどなら光る', () => {
    const { object, found, lost, update } = light('ripple');
    found(0, 0);
    update(5);
    lost(5);
    expect(found(7.9, 7.9)).toBe(0);
    expect(object.visible).toBe(false);
    lost(8);
    expect(found(11, 11)).toBe(0.7);
    expect(object.visible).toBe(true);
  });

  it('見失っていた長さは、描画の止まっていた間も入れて数える', () => {
    const { object, found, lost, update } = light('sweep');
    found(0, 0);
    lost(2);
    // 別のアプリへ 60 秒移っていた。描画の時計は 0.5 秒しか進まない
    expect(found(2.5, 62)).toBe(0.7);
    update(2.6);
    expect(object.visible).toBe(true);
  });

  it('見つけたまま別のアプリへ移り、戻ってすぐ見失ったときは、離れた時から数える', () => {
    const { found, lost, pageHidden, pageShown } = light('sweep');
    found(0, 0);
    pageHidden(1);
    pageShown(61);
    lost(61.2);
    expect(found(2.5, 62)).toBe(0.7);
    // 離れていた間を数えるのは 1 回だけ。続けて手ぶれで見失っても光らせない
    lost(62.4);
    expect(found(2.9, 62.6)).toBe(0);
  });

  it.each([
    [62.9, 0.7],
    [63, 0],
  ])(
    '戻ってから %s 秒の時点でまた離れたときは、2 秒未満なら先に離れた時から数える',
    (again, lead) => {
      const { found, lost, pageHidden, pageShown } = light('sweep');
      found(0, 0);
      pageHidden(1);
      pageShown(61);
      pageHidden(again);
      pageShown(63.5);
      lost(64);
      expect(found(3, 64.5)).toBe(lead);
    },
  );

  it('隠れたまま見失ったときも、離れた時から数える', () => {
    const { found, lost, pageHidden } = light('sweep');
    found(0, 0);
    pageHidden(1);
    lost(4);
    expect(found(2, 4.5)).toBe(0.7);
  });

  it('戻ってからも見つけ続けていた画像は、その後で見失った時から数える', () => {
    const { found, lost, pageHidden, pageShown } = light('sweep');
    found(0, 0);
    pageHidden(1);
    pageShown(61);
    lost(63);
    expect(found(5, 64)).toBe(0);
  });

  it('見失ってから別のアプリへ移っても、見失った時から数える', () => {
    const { found, lost, pageHidden, pageShown } = light('sweep');
    found(0, 0);
    lost(1);
    pageHidden(2);
    pageShown(3.5);
    expect(found(3, 3.9)).toBe(0);
    lost(4);
    expect(found(4, 6.5)).toBe(0);
  });

  it('光っている途中で見失ったら消し、すぐ見つけ直しても続きを出さない', () => {
    const { object, found, lost } = light('frame');
    found(0, 0);
    lost(0.3);
    expect(object.visible).toBe(false);
    expect(found(0.5, 0.5)).toBe(0);
    expect(object.visible).toBe(false);
  });

  it('光を選んでいない・動きを減らす設定の端末では、何も作らず待たせない', () => {
    for (const { object, found, lost, update, pageHidden, pageShown } of [
      light(undefined),
      light('none'),
      light('frame', true),
    ]) {
      expect(object).toBeNull();
      expect(found(0, 0)).toBe(0);
      update(1);
      pageHidden(1);
      pageShown(2);
      lost(2);
      expect(found(9, 9)).toBe(0);
    }
  });

  it('画像より広く、縦横の比に合わせて描き、奥行きを書かない', () => {
    const { object } = light('frame');
    const { width, height } = object.geometry.parameters;
    expect(width).toBeGreaterThan(1);
    expect(height - width).toBeCloseTo(0.4, 5);
    expect(object.material.depthWrite).toBe(false);
    // 輪は、画像の角の外まで広がる
    const ring = light('ripple').object.geometry.parameters;
    expect(ring.width).toBe(ring.height);
    expect(ring.width / 2).toBeGreaterThan(Math.hypot(1, 1.4) / 2);
  });

  it('色は画面の色（sRGB）のまま渡す', () => {
    const { r, g, b } = light('frame').object.material.uniforms.color.value;
    expect([r, g, b].map((v) => Math.round(v * 255))).toEqual([0xe8, 0x50, 0x5b]);
  });
});
