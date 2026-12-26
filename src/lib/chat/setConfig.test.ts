import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { projectRecord } from '../../../test/projectRecord';
import type { ArConfig } from '../ar/config';
import type { Ar360Config } from '../ar360/config';
import { placeObjects } from '../ar360/layout';
import type { UploadedImage, UploadedMedia } from '../projects/types';
import { configError, setConfig } from './setConfig';
import { SET_AR_CONFIG, SET_IMAGE_TRACKING_CONFIG } from './tools';

const target: UploadedImage = {
  file: 'image-1.jpg',
  width: 1200,
  height: 1600,
  bytes: 1000,
  target: { features: 900 },
};
const video: UploadedMedia = { file: 'video-1.mp4', kind: 'video', bytes: 1000, seconds: 30 };
const said = 'リンクは https://example.com/product です';
const { arType: _, ...itInput } = itConfig;
const itRecord = () => projectRecord({ uploads: [target], media: [video], typedTexts: [said] });

describe('setConfig（set_image_tracking_config）', () => {
  it('確かめて arType を付けて書き出し、設定・題名・版を進める', async () => {
    const record = itRecord();
    const publish = vi.fn(async (_c: ArConfig) => {});
    const outcome = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itInput, publish);
    expect(outcome).toEqual({
      ok: true,
      text: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
    });
    expect(publish).toHaveBeenCalledWith(itConfig);
    expect(record.config).toEqual(itConfig);
    expect(record.title).toBe('新商品のポスター');
    expect(record.publishedVersion).toBe(1);
  });

  it('ページ送り・ナレーション・待ち時間・回る動き・タップの演出のある設定を、送ったとおりに書き出す', async () => {
    const image = (file: string): UploadedImage => ({ file, width: 600, height: 800, bytes: 1000 });
    const audio: UploadedMedia = { file: 'audio-1.mp3', kind: 'audio', bytes: 1000, seconds: 20 };
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
    const input = {
      ...itInput,
      parts: [
        { type: 'slides', files: ['image-2.png', 'image-3.png', 'image-2.png'], ...at },
        { type: 'narration', file: 'audio-1.mp3', ...at, delay: 1 },
        { type: 'shape', shape: 'sphere', color: '#FF0000', spin: false, ...at, orbit: 'normal' },
      ],
      features: {
        ...itInput.features,
        tap: { type: 'confetti', colors: ['#FF0000', '#0000FF'] },
      },
    };
    const uploads = [target, image('image-2.png'), image('image-3.png')];
    const record = projectRecord({ uploads, media: [audio], typedTexts: [] });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const outcome = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, publish);
    expect(outcome.ok).toBe(true);
    expect(publish).toHaveBeenCalledWith({ arType: 'imageTracking', ...input });
    expect(record.config).toEqual({ arType: 'imageTracking', ...input });

    const missing = projectRecord({ uploads: [target, image('image-2.png')], media: [] });
    expect(await setConfig(missing, SET_IMAGE_TRACKING_CONFIG, input, publish)).toEqual({
      ok: false,
      text: '設定に誤りがあります:\n部品・LP の画像 image-3.png はアップロードされていません\n声 audio-1.mp3 はアップロードされていません',
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(missing.publishedVersion).toBe(0);
  });

  it('形の誤り・素材の誤り・ユーザーが書いていない URL を返し、書き出さない', async () => {
    const publish = vi.fn(async () => {});
    const record = itRecord();
    const bad = await setConfig(
      record,
      SET_IMAGE_TRACKING_CONFIG,
      { ...itInput, parts: [] },
      publish,
    );
    expect(bad.ok).toBe(false);
    expect(bad.text).toMatch(/^設定に誤りがあります:\nparts/);
    const noVideo = await setConfig(
      { ...itRecord(), media: [], typedTexts: [] },
      SET_IMAGE_TRACKING_CONFIG,
      itInput,
      publish,
    );
    expect(noVideo).toEqual({
      ok: false,
      text: '設定に誤りがあります:\nリンクの URL はユーザーが書いたものだけを使えます（https://example.com/product はユーザーの発言にありません。ユーザーに URL を聞き、書かれたとおりに使ってください）\n動画 video-1.mp4 はアップロードされていません',
    });
    expect(publish).not.toHaveBeenCalled();
    expect(record.publishedVersion).toBe(0);
    // 選択肢を押した回答（会話の吹き出し）に URL があっても、ユーザーが自分で打った文でなければ使えない
    const pressed = await setConfig(
      { ...itRecord(), typedTexts: [], timeline: [{ kind: 'user', text: said }] },
      SET_IMAGE_TRACKING_CONFIG,
      itInput,
      publish,
    );
    expect(pressed.text).toContain('https://example.com/product はユーザーの発言にありません');
  });

  it('オブジェクトでない入力も誤りとして返す', async () => {
    const outcome = await setConfig(itRecord(), SET_IMAGE_TRACKING_CONFIG, null, vi.fn());
    expect(outcome.ok).toBe(false);
  });

  it('書き出しに失敗したら理由を返し、版を進めない', async () => {
    const record = itRecord();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const outcome = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itInput, async () => {
      throw new Error('disk full');
    });
    expect(outcome).toEqual({ ok: false, text: '書き出せませんでした: disk full' });
    expect(spy).toHaveBeenCalled();
    expect(record.config).toBeNull();
    const other = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itInput, async () => {
      throw 'x';
    });
    expect(other).toEqual({ ok: false, text: '書き出せませんでした: x' });
  });
});

describe('setConfig（set_ar_config）', () => {
  const withAmbient: Ar360Config = {
    ...editConfig,
    arType: 'ar360',
    features: {
      ...editConfig.features,
      ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'few' },
    },
  };

  it('arType に ar360 を付け、省いた項目は前の 360 度の設定から引き継いで知らせる', async () => {
    const record = projectRecord({
      uploads: editUploads,
      config: withAmbient,
      publishedVersion: 2,
    });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const outcome = await setConfig(record, SET_AR_CONFIG, editConfig, publish);
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain('バージョン 3');
    expect(outcome.text).toContain(
      'features.ambient（snow）は書かれていなかったので、前の値を残しました',
    );
    expect(publish).toHaveBeenCalledWith(withAmbient);
  });

  it('撮影ボタンを省いて写真の文字だけを書いても、前の撮影ボタンを引き継いで書き出す', async () => {
    const before: Ar360Config = { ...editConfig, ui: { ...editConfig.ui, photo: 'bottom' } };
    const record = projectRecord({ uploads: editUploads, config: before });
    const input = { ...editConfig, ui: { ...editConfig.ui, photoCaption: '#春フェス' } };
    const outcome = await setConfig(record, SET_AR_CONFIG, input, async () => {});
    expect(outcome.ok).toBe(true);
    expect(outcome.text).toContain('ui.photo（bottom）は書かれていなかったので');
    expect(record.config).toMatchObject({ ui: { photo: 'bottom', photoCaption: '#春フェス' } });
  });

  it.each([
    ['無い', editConfig.ui],
    ['none', { ...editConfig.ui, photo: 'none' as const }],
  ])('前の撮影ボタンが %s なら、写真の文字だけの書き出しは断る', async (_name, ui) => {
    const record = projectRecord({ uploads: editUploads, config: { ...editConfig, ui } });
    const input = { ...editConfig, ui: { ...editConfig.ui, photoCaption: '#春フェス' } };
    const outcome = await setConfig(record, SET_AR_CONFIG, input, async () => {});
    expect(outcome).toEqual({
      ok: false,
      text: '設定に誤りがあります:\nui.photoCaption: 写真の文字は撮影ボタン（ui.photo）を上か下に出すときだけ入れられます',
    });
  });

  it('省いた撮影ボタンは前の値を残して保存し、知らせる（決定 156）', async () => {
    const withPhoto: Ar360Config = {
      ...editConfig,
      arType: 'ar360',
      ui: { ...editConfig.ui, photo: 'bottom' },
    };
    const record = projectRecord({ uploads: editUploads, config: withPhoto });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const outcome = await setConfig(record, SET_AR_CONFIG, editConfig, publish);
    expect(outcome.text).toContain(
      'ui.photo（bottom）は書かれていなかったので、前の値を残しました。撮影ボタンを消すときは ui.photo に "none" を書いてください。',
    );
    expect(publish).toHaveBeenCalledWith(withPhoto);
    expect(record.config).toEqual(withPhoto);
  });

  it('省いた環境音は前の値を残し、音のボタンだけを足した書き出しも断らない（ar360-ambient-sound.md の R9）', async () => {
    const rain: Ar360Config = {
      ...editConfig,
      arType: 'ar360',
      features: { ...editConfig.features, ambientSound: 'rain' },
    };
    const ui: Ar360Config['ui'] = { ...editConfig.ui, sound: 'bottom' };
    const record = projectRecord({ uploads: editUploads, config: rain });
    const outcome = await setConfig(record, SET_AR_CONFIG, { ...editConfig, ui }, async () => {});
    expect(outcome.text).toContain(
      'features.ambientSound（rain）は書かれていなかったので、前の値を残しました。環境音を消すときは features.ambientSound に "none" を書いてください。',
    );
    expect(record.config).toEqual({ ...rain, ui });
  });

  it('画像トラッキングから切り替えたときは引き継がない', async () => {
    const record = projectRecord({ uploads: editUploads, config: itConfig });
    const outcome = await setConfig(record, SET_AR_CONFIG, editConfig, async () => {});
    expect(outcome).toEqual({
      ok: true,
      text: '書き出しました（バージョン 1）。ユーザーの画面のプレビューが更新されました。',
    });
    expect(record.config).toEqual({ ...editConfig, arType: 'ar360' });
  });

  it('形の誤り・アップロードされていない画像を返す', async () => {
    const record = projectRecord();
    const bad = await setConfig(record, SET_AR_CONFIG, { ...editConfig, objects: [] }, vi.fn());
    expect(bad.ok).toBe(false);
    const missing = await setConfig(record, SET_AR_CONFIG, editConfig, vi.fn());
    expect(missing.ok).toBe(false);
    expect(missing.text).toContain('はアップロードされていません');
  });
});

describe('setConfig（set_ar_config で選んだ景色。scene-background.md の R3）', () => {
  const { arType: _a, ...input } = editConfig;
  const withScene = (scene: string) => ({ ...input, background: { type: 'scene', scene } });
  const set = (record: ReturnType<typeof projectRecord>, value: unknown) =>
    setConfig(record, SET_AR_CONFIG, value, async () => {});
  const NOTICE =
    '背景は用意した景色の「桜並木」です。この名前で、どの景色にしたかをユーザーに伝えてください。ユーザーの話した場面とぴったり同じでなければ、ぴったりの景色が無いので近い景色にしたことと、自分の 360 度画像も使えることを必ず伝えてください。';

  it('最初の書き出しと、景色・背景の種類を変えたときに、伝えることを返す', async () => {
    const record = projectRecord({ uploads: editUploads });
    expect((await set(record, withScene('sakura-day'))).text).toContain(NOTICE);
    expect((await set(record, withScene('beach-day'))).text).toContain('景色の「昼の海辺」です');
    expect((await set(record, input)).text).not.toContain('用意した景色');
    expect((await set(record, withScene('sakura-day'))).text).toContain(NOTICE);
  });

  it('景色を変えない書き出しでは、繰り返し返さない', async () => {
    const record = projectRecord({ uploads: editUploads });
    await set(record, withScene('sakura-day'));
    const again = await set(record, { ...withScene('sakura-day'), title: '別の題名' });
    expect(again).toMatchObject({ ok: true, text: expect.not.stringContaining('用意した景色') });
  });
});

describe('setConfig（読みにくい LP の色。chat-lp-readable.md）', () => {
  const pale = { background: { type: 'solid', color: '#FFFFFF' }, textColor: '#FFE45C' } as const;
  const withPale = { ...editConfig, lp: { ...editConfig.lp, ...pale } };
  const itPale = { ...itInput, lp: { ...itInput.lp, ...pale } };
  const HARD = 'LP の文字と背景の明るさが近く';

  it('書き出したうえで知らせ、色を変えない次の書き出しでは知らせない', async () => {
    const record = projectRecord({ uploads: editUploads });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const first = await setConfig(record, SET_AR_CONFIG, withPale, publish);
    expect(first).toEqual({ ok: true, text: expect.stringContaining(HARD) });
    expect(record.config).toMatchObject({ lp: pale });
    expect(publish).toHaveBeenCalledTimes(1);
    const again = await setConfig(record, SET_AR_CONFIG, { ...withPale, title: '朝' }, publish);
    expect(again).toEqual({ ok: true, text: expect.not.stringContaining(HARD) });
  });

  it('ほかの知らせがあれば、その後に付ける', async () => {
    const record = projectRecord({ uploads: editUploads });
    const scene = { ...withPale, background: { type: 'scene', scene: 'sakura-day' } };
    const { text } = await setConfig(record, SET_AR_CONFIG, scene, async () => {});
    expect(text.indexOf('景色の「桜並木」')).toBeGreaterThan(0);
    expect(text.indexOf(HARD)).toBeGreaterThan(text.indexOf('景色の「桜並木」'));
  });

  it('画像トラッキングでも知らせ、同じ色のまま種類を切り替えたときは知らせない', async () => {
    const record = itRecord();
    const first = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itPale, async () => {});
    expect(first).toEqual({ ok: true, text: expect.stringContaining(HARD) });

    const switched = projectRecord({
      uploads: [target],
      media: [video],
      typedTexts: [said],
      config: withPale,
    });
    const next = await setConfig(switched, SET_IMAGE_TRACKING_CONFIG, itPale, async () => {});
    expect(next).toEqual({ ok: true, text: expect.not.stringContaining(HARD) });
  });
});

describe('setConfig（LP のカウントダウン。lp-countdown.md の R7）', () => {
  const countdown = (at: string) => ({ type: 'countdown', label: '開催まで', at, done: '開催中' });
  const withAt = <T extends { lp: { blocks: unknown[] } }>(config: T, at: string) => ({
    ...config,
    lp: { ...config.lp, blocks: [...config.lp.blocks, countdown(at)] },
  });
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T16:00:00Z'));
  });

  it('新しく決めた日時を今日からの日数で返し、変えない次の書き出しでは返さない', async () => {
    const record = projectRecord({ uploads: editUploads });
    const config = withAt(editConfig, '2026-12-31T18:00');
    const first = await setConfig(record, SET_AR_CONFIG, config, async () => {});
    expect(first.ok).toBe(true);
    expect(first.text).toContain('2026年12月31日 18:00（日本時間）');
    expect(first.text).toContain('いま（2026年12月25日 01:00）');
    expect(first.text).toContain('あと 6 日');
    const again = await setConfig(record, SET_AR_CONFIG, config, async () => {});
    expect(again).toEqual({ ok: true, text: expect.not.stringContaining('カウントダウン「') });
  });

  it('画像トラッキングでも、過ぎた日時は書き出したうえで伝える', async () => {
    const config = withAt(itInput, '2025-12-31T18:00');
    const result = await setConfig(itRecord(), SET_IMAGE_TRACKING_CONFIG, config, async () => {});
    expect(result).toEqual({ ok: true, text: expect.stringContaining('もう過ぎています') });
  });
});

describe('setConfig（LP の動き。lp-entrance.md の R6）', () => {
  const rise = { ...editConfig, lp: { ...editConfig.lp, entrance: 'rise' as const } };
  const KEPT = 'lp.entrance（rise）は書かれていなかったので、前の値を残しました。';

  it('省いた書き出しでは前の動きを残して書き出し、知らせる', async () => {
    const record = projectRecord({ uploads: editUploads, config: rise });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const { text } = await setConfig(record, SET_AR_CONFIG, editConfig, publish);
    expect(text).toContain(KEPT);
    expect(publish.mock.calls[0]?.[0].lp).toEqual(rise.lp);
    expect(record.config?.lp).toEqual(rise.lp);
  });

  it('画像トラッキングに切り替えた書き出しでも残す', async () => {
    const record = { ...itRecord(), config: rise };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itInput, async () => {});
    expect(text).toContain(KEPT);
    expect(record.config?.lp).toEqual({ ...itInput.lp, entrance: 'rise' });
  });

  it('画像トラッキングのままでも、360 度に切り替えても残す', async () => {
    const itRise = { ...itConfig, lp: { ...itConfig.lp, entrance: 'rise' as const } };
    for (const [tool, input] of [
      [SET_IMAGE_TRACKING_CONFIG, itInput],
      [SET_AR_CONFIG, editConfig],
    ] as const) {
      const record = projectRecord({
        uploads: tool === SET_AR_CONFIG ? editUploads : [target],
        media: [video],
        typedTexts: [said],
        config: itRise,
      });
      const { text } = await setConfig(record, tool, input, async () => {});
      expect(text).toContain(KEPT);
      expect(record.config?.lp).toEqual({ ...input.lp, entrance: 'rise' });
    }
  });

  it('前の設定が無い・動きなしなら、結果の文に出さない', async () => {
    const none = { ...editConfig, lp: { ...editConfig.lp, entrance: 'none' as const } };
    for (const config of [null, editConfig, none]) {
      const record = projectRecord({ uploads: editUploads, config });
      const { ok, text } = await setConfig(record, SET_AR_CONFIG, editConfig, async () => {});
      expect(ok).toBe(true);
      expect(text).not.toContain('lp.entrance');
    }
  });

  it('none を書けばやめられ、知らせない', async () => {
    const record = projectRecord({ uploads: editUploads, config: rise });
    const none = { ...editConfig, lp: { ...editConfig.lp, entrance: 'none' } };
    const { text } = await setConfig(record, SET_AR_CONFIG, none, async () => {});
    expect(text).not.toContain('lp.entrance');
    expect(record.config?.lp.entrance).toBe('none');
  });
});

describe('setConfig（LP の模様。lp-pattern.md の R7）', () => {
  it('省いた書き出しでは、画像トラッキングに切り替えても前の模様を残し、知らせる', async () => {
    const config = { ...editConfig, lp: { ...editConfig.lp, pattern: 'waves' as const } };
    const record = { ...itRecord(), config };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, itInput, async () => {});
    expect(text).toContain('lp.pattern（waves）は書かれていなかったので、前の値を残しました。');
    expect(record.config?.lp).toEqual({ ...itInput.lp, pattern: 'waves' });
  });

  it('360 度のまま省いても残し、none を書けばやめられる', async () => {
    const config = { ...editConfig, lp: { ...editConfig.lp, pattern: 'waves' as const } };
    const record = projectRecord({ uploads: editUploads, config });
    const kept = await setConfig(record, SET_AR_CONFIG, editConfig, async () => {});
    expect(kept.text).toContain('lp.pattern（waves）は');
    expect(record.config?.lp.pattern).toBe('waves');
    const none = { ...editConfig, lp: { ...editConfig.lp, pattern: 'none' } };
    const stopped = await setConfig(record, SET_AR_CONFIG, none, async () => {});
    expect(stopped.text).not.toContain('lp.pattern');
    expect(record.config?.lp.pattern).toBe('none');
  });
});

describe('configError', () => {
  it('問題が無ければ null', () => {
    expect(configError(editConfig, projectRecord({ uploads: editUploads }))).toBeNull();
    expect(configError(itConfig, itRecord())).toBeNull();
  });
});

describe('setConfig（set_ar_config で並べ方を変えたときの高さ）', () => {
  const objects = [
    { shape: 'box', color: '#FF0000', label: 'A', height: 0 },
    { shape: 'cone', color: '#00FF00', label: 'B', height: 0, scale: 2 },
  ] as const;
  const manual: Ar360Config = {
    ...editConfig,
    objects: objects.map((o, i) => ({ ...o, azimuth: i * 180, distance: 5 })),
    layout: { type: 'manual' },
  };
  const run = async (before: ArConfig | null, layout: Ar360Config['layout'], input = objects) => {
    const record = projectRecord({ config: before, uploads: editUploads });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const next = { ...editConfig, objects: input, layout };
    const outcome = await setConfig(record, SET_AR_CONFIG, next, publish);
    expect(outcome.ok).toBe(true);
    expect(publish).toHaveBeenCalledWith(record.config);
    const saved = record.config as Ar360Config;
    return { heights: saved.objects.map((o) => o.height), text: outcome.text, saved };
  };
  const NOTICE =
    '並べ方を変えたので、objects の height は外し、新しい並べ方の高さにしました。高さを変えたい物があるときは、同じ並べ方のままその物に height を書いて、もう一度書き出してください。';

  it('前の並べ方の高さを写したまま「らせん」にしても、高さを外して昇らせ、外したことを伝える', async () => {
    const { heights, text, saved } = await run(manual, { type: 'spiral', distance: 5 });
    expect(heights).toEqual([undefined, undefined]);
    expect(saved.objects[1]).toEqual({ shape: 'cone', color: '#00FF00', label: 'B', scale: 2 });
    expect(text).toContain(NOTICE);
    expect((await run(editConfig, { type: 'spiral', distance: 5 })).heights).toEqual([
      undefined,
      undefined,
    ]);
  });

  it('「個別に指定」から型へ変えたときも外す', async () => {
    const { heights, text } = await run(manual, { type: 'ring', distance: 5 });
    expect(heights).toEqual([undefined, undefined]);
    expect(text).toContain(NOTICE);
  });

  it('同じ並べ方のまま・最初の書き出しでは、書かれた高さを残す', async () => {
    const spiral: Ar360Config = {
      ...manual,
      objects: [...objects],
      layout: { type: 'spiral', distance: 5 },
    };
    for (const before of [spiral, null, itConfig]) {
      const { heights, text } = await run(before, { type: 'spiral', distance: 5 });
      expect(heights).toEqual([0, 0]);
      expect(text).not.toContain('height');
    }
  });

  it('高さが書かれていなければ、何も伝えない', async () => {
    const plain = objects.map(({ height: _h, ...o }) => o) as unknown as typeof objects;
    const { text } = await run(manual, { type: 'spiral', distance: 5 }, plain);
    expect(text).not.toContain('height');
  });

  it('外した後は −0.5 m から 1.5 m へ昇り、同じ並べ方のまま書いた高さはその物だけに効く', async () => {
    const four = editConfig.objects.map((o) => ({ ...o, height: 0 }));
    const record = projectRecord({
      config: {
        ...editConfig,
        objects: four.map((o, i) => ({ ...o, azimuth: i * 90, distance: 5 })),
        layout: { type: 'manual' },
      },
      uploads: editUploads,
    });
    const spiral = { ...editConfig, objects: four, layout: { type: 'spiral', distance: 5 } };
    const heights = () => {
      const { objects: saved, layout } = record.config as Ar360Config;
      return placeObjects(saved, layout).map((p) => p.height);
    };
    // 書き出しに失敗した回は保存しないので、やり直しでも高さを外して伝える
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await setConfig(record, SET_AR_CONFIG, spiral, async () => {
      throw new Error('書けません');
    });
    expect(failed.ok).toBe(false);
    expect((record.config as Ar360Config).layout.type).toBe('manual');
    const retried = await setConfig(record, SET_AR_CONFIG, spiral, async () => {});
    expect(retried.text).toContain(NOTICE);
    expect(heights()).toEqual([-0.5, 0.17, 0.83, 1.5]);

    const one = four.map(({ height: _h, ...o }, i) => (i === 1 ? { ...o, height: 1 } : o));
    await setConfig(record, SET_AR_CONFIG, { ...spiral, objects: one }, async () => {});
    expect(heights()).toEqual([-0.5, 1, 0.83, 1.5]);
  });

  it('「らせん」から「個別に指定」に変えて高さを書き忘れたら、前の高さを添えて断り、書き直させる', async () => {
    const four = editConfig.objects.map(({ height: _h, ...o }) => o);
    const spiral: Ar360Config = {
      ...editConfig,
      objects: four,
      layout: { type: 'spiral', distance: 5 },
    };
    const manual = (heights: (number | undefined)[]) => ({
      ...editConfig,
      objects: heights.map((height, i) => ({
        ...(four[i] as (typeof four)[number]),
        azimuth: i * 50,
        distance: 5,
        ...(height === undefined ? {} : { height }),
      })),
      layout: { type: 'manual' },
    });
    const record = projectRecord({ config: spiral, uploads: editUploads });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const refused = await setConfig(
      record,
      SET_AR_CONFIG,
      manual([undefined, undefined, 2, undefined]),
      publish,
    );
    expect(refused).toEqual({
      ok: false,
      text: '設定に誤りがあります:\nobjects: 「らせん」から manual に変えるときは、全部の物に height を書いてください（省くと高さ 0 に並び、らせんが平らになります）。いまの高さは、1 つ目 box「A」-0.5・2 つ目 cone 0.17・3 つ目 sphere「C」0.83・4 つ目 torus「D」1.5 です。動かさない物には、同じ物の値を書いてください',
    });
    expect(publish).not.toHaveBeenCalled();
    expect(record.config).toEqual(spiral);

    const written = manual([-0.5, 0.17, 2, 1.5]);
    expect((await setConfig(record, SET_AR_CONFIG, written, publish)).ok).toBe(true);
    expect((record.config as Ar360Config).objects.map((o) => o.height)).toEqual([
      -0.5, 0.17, 2, 1.5,
    ]);
    // ほかの並べ方からは、いままでどおり省ける
    const ring = projectRecord({
      config: { ...spiral, layout: { type: 'ring', distance: 5 } },
      uploads: editUploads,
    });
    const none = manual([undefined, undefined, undefined, undefined]);
    expect((await setConfig(ring, SET_AR_CONFIG, none, publish)).ok).toBe(true);
  });
});

describe('setConfig（押すと出る説明。part-tap-info.md の R10）', () => {
  const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
  const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...at } as const;
  const info = { heading: 'りんご', text: '長野県産' };
  const run = async (config: ArConfig, part: object) => {
    const record = { ...itRecord(), config };
    const input = { ...itInput, parts: [...itInput.parts, part] };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
    return { text, part: (record.config as typeof itConfig).parts.at(-1) };
  };
  const before = { ...itConfig, parts: [...itConfig.parts, { ...heart, info }] };

  it('省いた書き出しでは前の説明を残して知らせ、null を書けばやめられる', async () => {
    const kept = await run(before, { ...heart, color: '#00FF00' });
    expect(kept.part).toEqual({ ...heart, color: '#00FF00', info });
    expect(kept.text).toContain('info は書かれていなかったので');
    const stopped = await run(before, { ...heart, info: null });
    expect(stopped.part).toEqual(heart);
    expect(stopped.text).not.toContain('info');
  });

  it('360 度から切り替えた書き出しでは、何も足さない', async () => {
    const { text, part } = await run(editConfig, heart);
    expect(part).toEqual(heart);
    expect(text).not.toContain('info');
  });
});

describe('setConfig（360 度の押すと出る説明。ar360-tap-info.md の R9）', () => {
  it('省いた書き出しでは前の説明を残して知らせ、null を書けばやめられる', async () => {
    const info = { heading: '月のランプ', text: '月面の明かり' };
    const objects = editConfig.objects.map((o, i) => (i === 0 ? { ...o, info } : o));
    const run = async (input: object) => {
      const record = projectRecord({
        config: { ...editConfig, objects },
        uploads: editUploads,
      });
      const { text } = await setConfig(record, SET_AR_CONFIG, input, async () => {});
      return { text, objects: (record.config as typeof editConfig).objects };
    };
    const kept = await run(editConfig);
    expect(kept.objects).toEqual(objects);
    expect(kept.text).toContain('前の説明を残しました（月のランプ）');
    const [first, ...rest] = editConfig.objects;
    const stopped = await run({ ...editConfig, objects: [{ ...first, info: null }, ...rest] });
    expect(stopped.objects).toEqual(editConfig.objects);
    expect(stopped.text).not.toContain('info');
  });

  it('並べ方を変えて高さが外れても、説明は残し、両方を知らせる', async () => {
    const info = { heading: '月のランプ', text: '月面の明かり' };
    const tall = editConfig.objects.map((o) => ({ ...o, height: 1 }));
    const record = projectRecord({
      config: { ...editConfig, objects: tall.map((o, i) => (i === 0 ? { ...o, info } : o)) },
      uploads: editUploads,
    });
    const layout = { type: 'spiral', distance: 6 };
    const input = { ...editConfig, objects: tall, layout };
    const { text } = await setConfig(record, SET_AR_CONFIG, input, async () => {});
    const [first] = (record.config as typeof editConfig).objects;
    expect(first?.info).toEqual(info);
    expect(first?.height).toBeUndefined();
    expect(text).toContain('前の説明を残しました（月のランプ）');
    expect(text).toContain('height');
  });

  it('見つけるゲームを ON にした書き出しでも、説明は残す（決定 9）', async () => {
    const info = { heading: '月のランプ', text: '月面の明かり' };
    const objects = editConfig.objects.map((o, i) => (i === 0 ? { ...o, info } : o));
    const record = projectRecord({ config: { ...editConfig, objects }, uploads: editUploads });
    const input = { ...editConfig, features: { ...editConfig.features, findGame: true } };
    const { text } = await setConfig(record, SET_AR_CONFIG, input, async () => {});
    expect((record.config as typeof editConfig).objects).toEqual(objects);
    expect(text).toContain('前の説明を残しました（月のランプ）');
  });

  it('AR の種類を変えて説明を省いたら、どちら向きでも残していないことを知らせる', async () => {
    const info = { heading: 'りんご', text: '長野県産' };
    const lost = 'AR の種類が変わったので、前の説明（りんご）は残していません。';
    const place = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
    const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, info } as const;
    const tracking = projectRecord({
      uploads: editUploads,
      config: { ...itConfig, parts: [{ ...heart, ...place }] },
    });
    const to360 = await setConfig(tracking, SET_AR_CONFIG, editConfig, async () => {});
    expect(to360.text).toContain(lost);
    const objects = editConfig.objects.map((o, i) => (i === 0 ? { ...o, info } : o));
    const around = { ...itRecord(), config: { ...editConfig, objects } };
    const toTracking = await setConfig(around, SET_IMAGE_TRACKING_CONFIG, itInput, async () => {});
    expect(toTracking.text).toContain(lost);
  });
});

describe('setConfig（説明の写真。info-photo.md の R7）', () => {
  const photo = 'image-1.jpg';
  const info = { heading: '工場', text: '1965 年' };
  const edited = { ...info, text: '1965 年に建てました' };
  const kept =
    '説明の photo は書かれていなかったので、前の写真を残しました（工場）。やめるときは photo に "" を書いてください。';
  const around = (value: object) => ({
    ...editConfig,
    arType: 'ar360' as const,
    objects: editConfig.objects.map((o, i) => (i === 0 ? { ...o, info: value } : o)),
  });
  const place = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
  const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...place } as const;
  const tracking = (value: object) => ({
    ...itConfig,
    parts: [...itConfig.parts, { ...heart, info: value }],
  });
  const cases = [
    ['360 度', SET_AR_CONFIG, around],
    ['画像トラッキング', SET_IMAGE_TRACKING_CONFIG, tracking],
  ] as const;

  const run = async (
    config: unknown,
    tool: typeof SET_AR_CONFIG | typeof SET_IMAGE_TRACKING_CONFIG,
    { arType: _type, ...input }: { arType?: string; objects?: object[] },
  ) => {
    const uploads = [...editUploads.filter((u) => u.file !== photo), target];
    const record = projectRecord({
      config: config as ArConfig,
      uploads,
      media: [video],
      typedTexts: [said],
    });
    const { ok, text } = await setConfig(record, tool, input, async () => {});
    expect(ok, text).toBe(true);
    return { text, config: record.config };
  };

  it.each(cases)('%s: 文だけ直して省くと、前の写真を残して知らせる', async (_, tool, make) => {
    const { text, config } = await run(make({ ...info, photo }), tool, make(edited));
    expect(config).toEqual(make({ ...edited, photo }));
    expect(text).toContain(kept);
    // 写真を補ってから説明を比べるので、外れたとは知らせない
    expect(text).not.toContain('前の説明（工場）');
  });

  it.each(cases)('%s: 空の文字なら写真をやめ、知らせない', async (_, tool, make) => {
    const before = make({ ...info, photo });
    const { text, config } = await run(before, tool, make({ ...info, photo: '' }));
    expect(JSON.stringify(config)).not.toContain('"photo"');
    expect(text).not.toContain('工場');
  });

  it.each(cases)('%s: 説明ごと省いても、写真は残る', async (_, tool, make) => {
    const before = make({ ...info, photo });
    const { config } = await run(
      before,
      tool,
      JSON.parse(JSON.stringify(make({})), (key, v) => (key === 'info' ? undefined : v)),
    );
    expect(config).toEqual(before);
  });

  it('物の名前を変えて説明が外れたら、写真の名前も知らせる（次の書き出しで戻せるように）', async () => {
    const renamed = editConfig.objects.map((o, i) => (i === 0 ? { ...o, label: '本社' } : o));
    const { text } = await run(around({ ...info, photo }), SET_AR_CONFIG, {
      ...editConfig,
      objects: renamed,
    });
    expect(text).toContain('前の説明（工場）は、');
    expect(text).toContain('前の説明の写真（工場の image-1.jpg）は、外れました。');
  });

  it('説明ごと省いて戻した物の写真は、新しい説明を足しても、外れたとは知らせない', async () => {
    const added = editConfig.objects.map((o, i) =>
      i === 1 ? { ...o, info: { heading: '本社', text: '' } } : o,
    );
    const input = { ...editConfig, objects: added };
    const { text } = await run(around({ ...info, photo }), SET_AR_CONFIG, input);
    expect(text).toContain('前の説明を残しました（工場）');
    expect(text).not.toContain('写真');
  });

  it('AR の種類を変えても、見出しの同じ説明の写真は残す', async () => {
    const { text, config } = await run(
      around({ ...info, photo }),
      SET_IMAGE_TRACKING_CONFIG,
      tracking(info),
    );
    expect(config).toEqual(tracking({ ...info, photo }));
    expect(text).toContain(kept);
    expect(text).not.toContain('AR の種類が変わったので、前の説明');
  });
});

describe('setConfig（かざす画像を PC の画面に出すか。lp-target-on-pc.md の R7）', () => {
  const shown = { ...itConfig, target: { ...itConfig.target, showOnPc: true } };
  const run = async (config: ArConfig, input: unknown) => {
    const record = { ...itRecord(), config };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
    return { text, target: (record.config as typeof itConfig).target };
  };

  it('省いた書き出しでは前の true を残して知らせ、false を書けばやめられる', async () => {
    const kept = await run(shown, itInput);
    expect(kept.target).toEqual({ file: 'image-1.jpg', showOnPc: true });
    expect(kept.text).toContain('target.showOnPc（true）は書かれていなかったので');
    const off = { file: 'image-1.jpg', showOnPc: false };
    const stopped = await run(shown, { ...itInput, target: off });
    expect(stopped.target).toEqual(off);
    expect(stopped.text).not.toContain('target.showOnPc');
  });

  it('例の見本の画像からユーザーの画像に替えた書き出しでは、省いても見本の true を引き継がない', async () => {
    const swap = async (uploads: UploadedImage[], file: string) => {
      const record = { ...itRecord(), uploads, config: shown };
      const input = { ...itInput, target: { file } };
      const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
      return { text, target: (record.config as typeof itConfig).target };
    };
    const own = { ...target, file: 'image-2.jpg' };
    const swapped = await swap([{ ...target, sample: true }, own], 'image-2.jpg');
    expect(swapped.target).toEqual({ file: 'image-2.jpg' });
    expect(swapped.text).toContain(
      'かざす画像を見本から替えたので、target.showOnPc（true）は引き継いでいません',
    );
    // 編集画面で付け直した true かは設定から見分けられないので、言い切らずに確かめさせる
    expect(swapped.text).toContain('分からなければ、どちらにするかをユーザーに聞いてください');
    // 見本のままなら残す。ユーザーの画像どうしの差し替えでも残す
    const stayed = await swap([{ ...target, sample: true }], 'image-1.jpg');
    expect(stayed.target).toEqual({ file: 'image-1.jpg', showOnPc: true });
    const own2 = await swap([target, own], 'image-2.jpg');
    expect(own2.target).toEqual({ file: 'image-2.jpg', showOnPc: true });
  });

  it('360 度から切り替えた書き出しでは、何も足さない', async () => {
    const { text, target: next } = await run(editConfig, itInput);
    expect(next).toEqual({ file: 'image-1.jpg' });
    expect(text).not.toContain('target.showOnPc');
  });
});

describe('setConfig（画像トラッキングの押したときの音。image-tracking-tap-sound.md の R9）', () => {
  const card = { ...itInput.parts[1], afterVideo: false };
  // 音の出る部品が無いので、音のボタンは押したときの音があるときだけ出せる
  const quiet = { ...itInput, parts: [card], ui: { sound: 'bottom' } };
  const run = async (config: ArConfig, input: unknown) => {
    const record = { ...itRecord(), config };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
    return { text, config: record.config as typeof itConfig };
  };

  it('省いた書き出しでは前の音を残して知らせ、音のボタンも出せる', async () => {
    const on = {
      ...itConfig,
      features: { ...itConfig.features, tapSound: 'bell' as const, pickUp: true },
    };
    const kept = await run(on, quiet);
    expect(kept.config.features).toMatchObject({ tapSound: 'bell', pickUp: true });
    expect(kept.config.ui.sound).toBe('bottom');
    expect(kept.text).toContain('features.tapSound（bell）は書かれていなかったので');
    expect(kept.text).toContain('features.pickUp（true）は書かれていなかったので');
  });

  it('環境音も、省いた書き出しでは前の音を残して知らせる（image-tracking-ambient-sound.md の R9）', async () => {
    const rain = {
      ...itConfig,
      features: { ...itConfig.features, ambientSound: 'rain' as const },
    };
    const { text, config } = await run(rain, quiet);
    expect(config.features.ambientSound).toBe('rain');
    expect(config.ui.sound).toBe('bottom');
    expect(text).toContain('features.ambientSound（rain）は書かれていなかったので');
  });

  it('見つけたときの光も、省いた書き出しでは前の値を残して知らせる（image-tracking-found-light.md の R8）', async () => {
    const sweep = {
      ...itConfig,
      features: { ...itConfig.features, foundLight: 'sweep' as const },
    };
    const { text, config } = await run(sweep, itConfig);
    expect(config.features.foundLight).toBe('sweep');
    expect(text).toContain('features.foundLight（sweep）は書かれていなかったので');
  });

  it('花火の色も、省いた書き出しでは前の色を残して、7 色への戻し方と一緒に知らせる（firework-colors.md の R7）', async () => {
    const colors = { fireworks: true, fireworkColors: ['#E60012', '#FFFFFF'] };
    const poster = { ...itConfig, features: { ...itConfig.features, ...colors } };
    const sky = { ...editConfig, features: { ...editConfig.features, ...colors } };
    const { fireworkColors: _poster, ...posterFeatures } = poster.features;
    const { fireworkColors: _sky, ...skyFeatures } = sky.features;
    const kept = await run(poster, { ...itConfig, features: posterFeatures });
    expect(kept.config.features).toEqual(poster.features);
    const record = { ...itRecord(), config: sky };
    const { text } = await setConfig(
      record,
      SET_AR_CONFIG,
      { ...editConfig, features: skyFeatures },
      async () => {},
    );
    expect(record.config.features).toEqual(sky.features);
    for (const told of [kept.text, text]) {
      expect(told).toContain(
        'features.fireworkColors（#E60012, #FFFFFF）は書かれていなかったので、前の値を残しました。',
      );
      expect(told).toContain('features.fireworkColors に [] を書いてください');
    }
  });

  it('前にも無ければ、音のボタンを断って理由を返す', async () => {
    const { text } = await run(itConfig, quiet);
    expect(text).toContain(
      '押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます',
    );
  });

  it('360 度から切り替えた書き出しでは、自動では入らない', async () => {
    const around = {
      ...editConfig,
      features: { ...editConfig.features, tapSound: 'bell' as const },
    };
    const { text, config } = await run(around, itInput);
    expect(config.features.tapSound).toBeUndefined();
    expect(text).not.toContain('features.tapSound');
  });
});

describe('setConfig（画像トラッキングの手に取って見る設定。part-pick-up.md の R11）', () => {
  const on = { ...itConfig, features: { ...itConfig.features, pickUp: true } };
  const run = async (config: ArConfig, input: unknown) => {
    const record = { ...itRecord(), config };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
    return { text, pickUp: (record.config as typeof itConfig).features.pickUp };
  };

  it('省いた書き出しでは前の true を残して知らせ、false を書けばやめられる', async () => {
    const kept = await run(on, itInput);
    expect(kept.pickUp).toBe(true);
    expect(kept.text).toContain('features.pickUp（true）は書かれていなかったので');
    const card = { ...itInput.parts[1], afterVideo: false };
    const replaced = {
      ...itInput,
      target: { file: 'image-2.jpg' },
      parts: [card],
      ui: { sound: 'none' },
    };
    expect((await run(on, replaced)).pickUp).toBe(true);
    const off = { ...itInput, features: { ...itInput.features, pickUp: false } };
    const stopped = await run(on, off);
    expect(stopped.pickUp).toBe(false);
    expect(stopped.text).not.toContain('features.pickUp');
  });

  it('360 度へ切り替えた書き出しでも、自動では入らない', async () => {
    const record = { ...itRecord(), config: on as ArConfig };
    const { text } = await setConfig(record, SET_AR_CONFIG, editConfig, async () => {});
    expect(record.config).toMatchObject({ arType: 'ar360' });
    expect((record.config as typeof editConfig).features.pickUp).toBeUndefined();
    expect(text).not.toContain('features.pickUp');
  });

  it('360 度から切り替えた書き出しでは、何も足さない', async () => {
    const around = { ...editConfig, features: { ...editConfig.features, pickUp: true } };
    const { text, pickUp } = await run(around, itInput);
    expect(pickUp).toBeUndefined();
    expect(text).not.toContain('features.pickUp');
  });
});

describe('setConfig（部品の出た後の動きの引き継ぎ。part-motion.md の R9）', () => {
  const heart = {
    type: 'shape' as const,
    shape: 'heart' as const,
    color: '#FF0000',
    spin: false,
    ...{ x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' as const },
  };
  const info = { heading: 'ハート', text: '' };
  const run = async (config: ArConfig, part: object) => {
    const record = { ...itRecord(), config };
    const input = { ...itInput, parts: [...itInput.parts, part] };
    const { text } = await setConfig(record, SET_IMAGE_TRACKING_CONFIG, input, async () => {});
    return { text, part: (record.config as typeof itConfig).parts.at(-1) };
  };

  it('省いた書き出しでは前の動きと説明を両方残して知らせ、still を書けばやめられる', async () => {
    const before = {
      ...itConfig,
      parts: [...itConfig.parts, { ...heart, info, motion: 'pulse' as const }],
    };
    const kept = await run(before, { ...heart, color: '#00FF00' });
    expect(kept.part).toEqual({ ...heart, color: '#00FF00', info, motion: 'pulse' });
    expect(kept.text).toContain('parts の motion は書かれていなかったので、前の動きを残しました');
    const stopped = await run(before, { ...heart, motion: 'still' });
    expect(stopped.part).toEqual({ ...heart, info });
    expect(stopped.text).not.toContain('motion');
  });

  it('省いた書き出しでは「こすって出す」も残して知らせ、false を書けばやめられる（part-scratch.md の R10）', async () => {
    const { x, y, z, size, tilt, appear } = heart;
    const text = { type: 'text' as const, text: '10% OFF', color: '#FF0000' };
    const coupon = { ...text, x, y, z, size, tilt, appear };
    const before = {
      ...itConfig,
      parts: [...itConfig.parts, { ...coupon, info, motion: 'pulse' as const, scratch: true }],
    };
    const kept = await run(before, { ...coupon, size: 1 });
    expect(kept.part).toEqual({ ...coupon, size: 1, info, motion: 'pulse', scratch: true });
    expect(kept.text).toContain('前の「こすって出す」を残しました');
    const stopped = await run(before, { ...coupon, scratch: false });
    expect(stopped.part).toEqual({ ...coupon, info, motion: 'pulse' });
    expect(stopped.text).not.toContain('scratch');
  });
});

describe('setConfig（開始ボタンの動き。lp-button-motion.md の R7）', () => {
  const withMotion = <T extends ArConfig>(config: T, buttonMotion: 'none' | 'ripple'): T => ({
    ...config,
    lp: { ...config.lp, buttonMotion },
  });
  const KEPT = 'lp.buttonMotion（ripple）は書かれていなかったので、前の値を残しました。';

  it.each([
    ['360 度のまま', withMotion(editConfig, 'ripple'), SET_AR_CONFIG],
    ['画像トラッキングに切り替え', withMotion(editConfig, 'ripple'), SET_IMAGE_TRACKING_CONFIG],
    ['360 度に切り替え', withMotion(itConfig, 'ripple'), SET_AR_CONFIG],
  ] as const)('省いた書き出し（%s）では前の動きを残し、知らせる', async (_, config, tool) => {
    const is360 = tool === SET_AR_CONFIG;
    const record = is360
      ? projectRecord({ uploads: editUploads, config })
      : { ...itRecord(), config };
    const input = is360 ? editConfig : itInput;
    const publish = vi.fn(async (_c: ArConfig) => {});
    const { text } = await setConfig(record, tool, input, publish);
    expect(text).toContain(KEPT);
    expect(publish.mock.calls[0]?.[0].lp.buttonMotion).toBe('ripple');
    expect(record.config?.lp).toEqual({ ...input.lp, buttonMotion: 'ripple' });
  });

  it('none を書けばやめられ、前の設定が無い・動きなしのときと同じく、知らせない', async () => {
    const still = withMotion(editConfig, 'none');
    for (const [config, input] of [
      [withMotion(editConfig, 'ripple'), still],
      [null, editConfig],
      [still, editConfig],
    ]) {
      const record = projectRecord({ uploads: editUploads, config });
      const { ok, text } = await setConfig(record, SET_AR_CONFIG, input, async () => {});
      expect(ok).toBe(true);
      expect(text).not.toContain('lp.buttonMotion');
      expect(record.config?.lp.buttonMotion).toBe(input === still ? 'none' : undefined);
    }
  });
});

describe('setConfig（見出しの飾り。lp-heading-mark.md の R7）', () => {
  const withMark = <T extends ArConfig>(config: T, headingMark: 'none' | 'rays'): T => ({
    ...config,
    lp: { ...config.lp, headingMark },
  });
  const KEPT = 'lp.headingMark（rays）は書かれていなかったので、前の値を残しました。';

  it.each([
    ['360 度のまま', withMark(editConfig, 'rays'), SET_AR_CONFIG],
    ['画像トラッキングに切り替え', withMark(editConfig, 'rays'), SET_IMAGE_TRACKING_CONFIG],
    ['360 度に切り替え', withMark(itConfig, 'rays'), SET_AR_CONFIG],
  ] as const)('省いた書き出し（%s）では前の飾りを残し、知らせる', async (_, config, tool) => {
    const is360 = tool === SET_AR_CONFIG;
    const record = is360
      ? projectRecord({ uploads: editUploads, config })
      : { ...itRecord(), config };
    const input = is360 ? editConfig : itInput;
    const publish = vi.fn(async (_c: ArConfig) => {});
    const { text } = await setConfig(record, tool, input, publish);
    expect(text).toContain(KEPT);
    expect(publish.mock.calls[0]?.[0].lp.headingMark).toBe('rays');
    expect(record.config?.lp).toEqual({ ...input.lp, headingMark: 'rays' });
  });

  it('none を書けばやめられ、前の設定が無い・飾りなしのときと同じく、知らせない', async () => {
    const plain = withMark(editConfig, 'none');
    for (const [config, input] of [
      [withMark(editConfig, 'rays'), plain],
      [null, editConfig],
      [plain, editConfig],
    ]) {
      const record = projectRecord({ uploads: editUploads, config });
      const { ok, text } = await setConfig(record, SET_AR_CONFIG, input, async () => {});
      expect(ok).toBe(true);
      expect(text).not.toContain('lp.headingMark');
      expect(record.config?.lp.headingMark).toBe(input === plain ? 'none' : undefined);
    }
  });
});
