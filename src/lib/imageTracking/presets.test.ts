import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { IMAGE_TRACKING_PRESET_IDS, parseImageTrackingConfig } from './config';
import { IMAGE_TRACKING_PRESETS, imageTrackingPresetGuide } from './presets';

/** 事例の記録に出るが、名前ではない語（Claude に渡す説明に出てよい） */
const GENERIC = [
  'WebAR',
  'ポスター',
  'ハロウィン',
  'ジュース',
  'パッケージ',
  'ジャケット',
  'アルバムアート',
  'メッセージ',
  'ラベル',
  'コミックガイドブック',
  '従業員研修',
  '年賀状',
];

describe('IMAGE_TRACKING_PRESETS', () => {
  it('仕様の 8 つの型（R3・R20）を、設定の値と同じ順で持つ', () => {
    expect(IMAGE_TRACKING_PRESETS.map((p) => p.id)).toEqual([...IMAGE_TRACKING_PRESET_IDS]);
    expect(IMAGE_TRACKING_PRESETS.map((p) => p.label)).toEqual([
      '動くポスター',
      '飛び出す演出',
      '解説カード',
      'キャラクターが話す',
      '花火でお祝い',
      '手引きの動画',
      '飛び出す絵本',
      '試し読み・アルバム',
    ]);
  });

  it('事例から足した 4 つの初期値（決定 72）', () => {
    const by = (id: string) => IMAGE_TRACKING_PRESETS.find((p) => p.id === id);
    const none = { fireworks: false, ambient: { type: 'none' } };
    expect(by('fireworks')?.features).toEqual({ fireworks: true, ambient: { type: 'none' } });
    expect(by('fireworks')?.ui).toEqual({ sound: 'none' });
    expect(by('fireworks')?.parts).toContain('文字 1 つ（appear pop');
    expect(by('guideVideo')?.features).toEqual(none);
    expect(by('guideVideo')?.ui).toEqual({ sound: 'bottom' });
    expect(by('guideVideo')?.parts).toContain('動画 1 つ（fitImage false・loop false');
    expect(by('guideVideo')?.parts).toContain('横か上に置く');
    expect(by('guideVideo')?.parts).toContain('解説カード 1 枚');
    expect(by('popUpBook')?.features).toEqual(none);
    expect(by('popUpBook')?.ui).toEqual({ sound: 'bottom' });
    expect(by('popUpBook')?.parts).toContain('画像 2〜4 枚');
    expect(by('popUpBook')?.parts).toContain('appear stand で delay を手前から 0・0.4・0.8…');
    expect(by('popUpBook')?.parts).toContain('appear pop で delay を奥から 0・0.4・0.8…');
    expect(by('popUpBook')?.parts).toContain('narration 1 つ');
    // ナレーションの無い依頼で、検証エラー（音の出る部品が無いのに音のボタン）の往復にしない
    expect(by('popUpBook')?.note).toContain(
      'ナレーションが無ければ narration を入れず、ui.sound を none にする',
    );
    expect(by('slideshow')?.features).toEqual(none);
    expect(by('slideshow')?.ui).toEqual({ sound: 'none' });
    expect(by('slideshow')?.parts).toContain('slides 1 つ（files 2〜10 枚');
    // 1 枚の間に slides で書き出して、検証エラーの往復にしない
    expect(by('slideshow')?.note).toContain('2 枚以上届いてから slides で書き出す');
  });

  it('既存の 4 つの合う目的・初期値は変えない（決定 62）', () => {
    const none = { fireworks: false, ambient: { type: 'none' } };
    expect(
      IMAGE_TRACKING_PRESETS.slice(0, 4).map(({ examples: _examples, ...rest }) => rest),
    ).toEqual([
      {
        id: 'moviePoster',
        label: '動くポスター',
        purpose:
          'ポスター・パッケージにかざすと動画が重なって流れる。映画・番組・イベントの告知、商品の紹介',
        parts:
          '動画（fitImage true・loop false・appear instant）1 つ。終わった後に出すリンクのボタン（afterVideo true）を足せる',
        features: none,
        ui: { sound: 'bottom' },
        note: '動画は ask_user（image: true・purpose: "video"）で頼む',
      },
      {
        id: 'popOut',
        label: '飛び出す演出',
        purpose:
          '画像から 3D の形・文字・透過画像が飛び出して立ち上がる。イベントの告知、お祝い、作品や商品を楽しく見せる',
        parts:
          '3D の形 2〜4 個と文字 1 つ（appear pop・z 0.1〜0.4。tilt は見る向きに合わせる）。透過 PNG の画像の部品を立ち上がらせてもよい',
        features: {
          fireworks: false,
          ambient: { type: 'sparkle', colors: ['#FFF4C2', '#9FE7FF'], amount: 'normal' },
        },
        ui: { sound: 'none' },
      },
      {
        id: 'infoCard',
        label: '解説カード',
        purpose:
          '紙面・チラシ・商品の上に解説のパネルとリンクを出す。記事の補足、商品の詳しい説明、案内',
        parts:
          '解説カード 1〜2 枚（appear fade・tilt 0〜20。画像の横か下に置く。リンクはユーザーが書いた URL だけ）',
        features: none,
        ui: { sound: 'none' },
        note: 'リンクを入れるときは、ユーザーに URL を書いてもらう',
      },
      {
        id: 'talkingCharacter',
        label: 'キャラクターが話す',
        purpose:
          'キャラクターが画像から現れて、吹き出しと声で話しかける。施設・商品の紹介、キャンペーンのメッセージ',
        parts:
          'キャラクター 1 つ（appear pop。tilt は見る向きに合わせる）。素材は透過 PNG（吹き出し 1〜3 個と声の MP3）か、グリーンバックの MP4',
        features: none,
        ui: { sound: 'bottom' },
        note: '素材を聞いてから、透過 PNG なら ask_user（purpose: "lp"）、MP4 なら purpose: "video"、声は purpose: "audio" で頼む',
      },
    ]);
    expect(IMAGE_TRACKING_PRESETS[0]?.examples).toContain('動く年賀状');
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
    // 事例を足しても漏れないよう、名前は事例の記録そのものから取る:「」の中、英字の語、漢字・カタカナの続き
    const names = IMAGE_TRACKING_PRESETS.flatMap((p) => [
      ...[...p.examples.matchAll(/「([^」]+)」/g)].map((m) => m[1] ?? ''),
      ...(p.examples.match(/[A-Za-z][A-Za-z']{2,}/g) ?? []),
      ...(p.examples.match(/[\p{Script=Han}\p{Script=Katakana}ー]{3,}/gu) ?? []),
    ]).filter((name) => !GENERIC.includes(name));
    expect(names).toEqual(
      expect.arrayContaining(['1917', 'BTS', 'Amazon', 'REEL', 'Citrus', '信濃毎日新聞', 'カゴメ']),
    );
    for (const name of names) {
      expect(guide, name).not.toContain(name);
    }
    expect(guide).toContain(`ui {"sound":"bottom"}`);
    expect(guide).toContain('  - 動画は ask_user（image: true・purpose: "video"）で頼む');
    // 補足の無いプリセットは補足の行を出さない
    const popOut = guide.split('\n- ').find((s) => s.startsWith('popOut'));
    expect(popOut?.split('\n')).toHaveLength(2);
  });
});
