import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { projectRecord } from '../../../test/projectRecord';
import type { ArConfig } from '../ar/config';
import type { Ar360Config } from '../ar360/config';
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

  it('「個別に指定」から棚へ切り替えた書き出しは、高さを外して公開・保存し、知らせる（決定 214）', async () => {
    const box = { shape: 'box' as const, color: '#FFFFFF', label: '' };
    const manual: Ar360Config = {
      ...editConfig,
      arType: 'ar360',
      layout: { type: 'manual' },
      objects: [0, 1].map((i) => ({ ...box, azimuth: i * 90, distance: 5, height: 0 })),
    };
    const record = projectRecord({ uploads: editUploads, config: manual });
    const publish = vi.fn(async (_c: ArConfig) => {});
    const input = {
      ...editConfig,
      layout: { type: 'shelf', distance: 5 },
      objects: [
        { ...box, height: 0 },
        { ...box, height: 2 },
      ],
    };
    const outcome = await setConfig(record, SET_AR_CONFIG, input, publish);
    const expected = { ...input, arType: 'ar360', objects: [box, box] };
    expect(publish).toHaveBeenCalledWith(expected);
    expect(record.config).toEqual(expected);
    expect(outcome.text).toContain(
      'layout を shelf に変えたので、高さ（objects.0.height・objects.1.height）は外して、棚の段の高さで並べました。',
    );
  });

  it('前の 360 度の設定が無い最初の書き出しでは、棚の高さを残す（決定 214）', async () => {
    const record = projectRecord({ uploads: editUploads });
    const input = {
      ...editConfig,
      layout: { type: 'shelf', distance: 5 },
      objects: [{ shape: 'box', color: '#FFFFFF', label: '', height: 1 }],
    };
    const outcome = await setConfig(record, SET_AR_CONFIG, input, async () => {});
    expect(outcome.text).not.toContain('layout を shelf');
    expect(record.config).toEqual({ ...input, arType: 'ar360' });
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

describe('configError', () => {
  it('問題が無ければ null', () => {
    expect(configError(editConfig, projectRecord({ uploads: editUploads }))).toBeNull();
    expect(configError(itConfig, itRecord())).toBeNull();
  });
});
