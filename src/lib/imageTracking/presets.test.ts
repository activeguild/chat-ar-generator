import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { IMAGE_TRACKING_PRESET_IDS, parseImageTrackingConfig } from './config';
import { IMAGE_TRACKING_PRESETS, imageTrackingPresetGuide } from './presets';

describe('IMAGE_TRACKING_PRESETS', () => {
  it('仕様の 4 つの型を、設定の値と同じ順で持つ', () => {
    expect(IMAGE_TRACKING_PRESETS.map((p) => p.id)).toEqual([...IMAGE_TRACKING_PRESET_IDS]);
    expect(IMAGE_TRACKING_PRESETS.map((p) => p.label)).toEqual([
      '動くポスター',
      '飛び出す演出',
      '解説カード',
      'キャラクターが話す',
    ]);
  });

  it.each(IMAGE_TRACKING_PRESETS)(
    '$id の初期値（機能・体験中の画面）は設定として通る',
    (preset) => {
      expect(preset.purpose.length).toBeGreaterThan(0);
      expect(preset.examples.length).toBeGreaterThan(0);
      expect(preset.parts.length).toBeGreaterThan(0);
      const config = { ...itConfig, preset: preset.id, features: preset.features, ui: preset.ui };
      expect(parseImageTrackingConfig(config).ok).toBe(true);
    },
  );
});

describe('imageTrackingPresetGuide', () => {
  it('プリセットごとに値・名前・種類・目的・初期値・補足を並べ、元にした事例の名前は入れない', () => {
    const guide = imageTrackingPresetGuide();
    const poster = IMAGE_TRACKING_PRESETS[0];
    expect(guide).toContain(`- moviePoster（動くポスター・画像トラッキング）: ${poster?.purpose}`);
    // 知らせなければ書きようがない（事例の名前を出さない決まりを、指示に頼らずに担保する）
    expect(guide).not.toContain('元にした事例');
    for (const name of [
      '1917',
      'Patrick',
      'シマネ',
      'Elysian',
      'テート',
      '日経',
      '鎌倉殿',
      'きのこ',
      'TIME',
    ]) {
      expect(guide).not.toContain(name);
    }
    expect(guide).toContain(`ui {"sound":"bottom"}`);
    expect(guide).toContain('  - 動画は ask_user（image: true・purpose: "video"）で頼む');
    // 補足の無いプリセットは補足の行を出さない
    const popOut = guide.split('\n- ').find((s) => s.startsWith('popOut'));
    expect(popOut?.split('\n')).toHaveLength(2);
  });
});
