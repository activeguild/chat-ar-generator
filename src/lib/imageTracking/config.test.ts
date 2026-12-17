import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  hasSound,
  type ImageTrackingConfig,
  type ImageTrackingPart,
  keepOmittedEffects,
  linkUrls,
  parseImageTrackingConfig,
  unknownUrlErrors,
} from './config';

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'pop' } as const;
const withParts = (parts: ImageTrackingPart[], extra: Partial<ImageTrackingConfig> = {}) => ({
  ...itConfig,
  parts,
  ui: { sound: 'none' as const },
  ...extra,
});
const errorsOf = (value: unknown) => {
  const parsed = parseImageTrackingConfig(value);
  return parsed.ok ? [] : parsed.errors;
};

const shape: ImageTrackingPart = {
  type: 'shape',
  shape: 'sphere',
  color: '#FF0000',
  spin: true,
  ...at,
};

describe('parseImageTrackingConfig', () => {
  it('正しい設定を通す（もとの 7 種類の部品をすべて使える）', () => {
    expect(parseImageTrackingConfig(itConfig)).toEqual({ ok: true, config: itConfig });
    const all = withParts([
      { type: 'video', file: 'video-1.mp4', fitImage: false, loop: true, ...at },
      { type: 'image', file: 'image-2.png', ...at, tilt: 90 },
      shape,
      { type: 'text', text: 'こんにちは', color: '#FFFFFF', ...at, appear: 'instant' },
      {
        type: 'card',
        heading: '見出し',
        text: '',
        file: 'image-3.jpg',
        links: [],
        color: '#000000',
        textColor: '#FFFFFF',
        ...at,
      },
      {
        type: 'character',
        media: 'image',
        file: 'image-4.png',
        lines: ['やあ', 'よろしくね'],
        voice: 'audio-1.mp3',
        ...at,
      },
      {
        type: 'link',
        label: '公式サイト',
        url: 'https://example.com/',
        color: '#F2A541',
        textColor: '#14213D',
        ...at,
      },
    ]);
    expect(parseImageTrackingConfig(all).ok).toBe(true);
    const green = withParts([
      { type: 'character', media: 'greenScreen', file: 'video-2.mp4', lines: [], ...at },
    ]);
    expect(parseImageTrackingConfig(green).ok).toBe(true);
  });

  it('値の範囲・部品の数の境界', () => {
    expect(errorsOf(withParts([{ ...shape, x: 1.5, y: -1.5, size: 2, tilt: 90, z: 1 }]))).toEqual(
      [],
    );
    expect(errorsOf(withParts([{ ...shape, x: 3 }]))).toEqual([
      'parts.0.x: 1.5 以下にしてください',
    ]);
    expect(errorsOf(withParts([{ ...shape, size: 0 }]))).toEqual([
      'parts.0.size: 0.05 以上にしてください',
    ]);
    expect(errorsOf(withParts([{ ...shape, tilt: 120 }]))).toEqual([
      'parts.0.tilt: 90 以下にしてください',
    ]);
    expect(errorsOf(withParts([]))).toEqual(['parts: 1 個以上にしてください']);
    expect(errorsOf(withParts(Array.from({ length: 20 }, () => shape)))).toEqual([]);
    expect(errorsOf(withParts(Array.from({ length: 21 }, () => shape)))).toEqual([
      'parts: 20 個以下にしてください',
    ]);
  });

  it('かざす画像・プリセット・アップロードの名前の形を確かめる', () => {
    expect(errorsOf({ ...itConfig, target: { file: 'https://example.com/a.png' } })).toEqual([
      'target.file: アップロードした画像の名前（例 image-1.jpg）にしてください',
    ]);
    const { target: _t, ...noTarget } = itConfig;
    expect(errorsOf(noTarget)).toEqual(['target: かざす画像を 1 枚指定してください']);
    expect(
      errorsOf(withParts([{ ...itConfig.parts[0], file: 'movie.mov' } as ImageTrackingPart])),
    ).toEqual(['parts.0.file: アップロードした動画の名前（例 video-1.mp4）にしてください']);
    expect(
      errorsOf(
        withParts([
          {
            type: 'character',
            media: 'image',
            file: 'image-1.png',
            lines: ['やあ'],
            voice: 'a.wav',
            ...at,
          },
        ]),
      ),
    ).toEqual(['parts.0.voice: アップロードした声の名前（例 audio-1.mp3）にしてください']);
  });

  it('動画とキャラクターは 1 つまで、リンクは合計 3 個まで', () => {
    const video = {
      type: 'video',
      file: 'video-1.mp4',
      fitImage: true,
      loop: true,
      ...at,
    } as const;
    expect(errorsOf(withParts([video, video], { ui: { sound: 'none' } }))).toEqual([
      'parts: 動画の部品は 1 つまでです',
    ]);
    const chara: Extract<ImageTrackingPart, { type: 'character' }> = {
      type: 'character',
      media: 'image',
      file: 'image-2.png',
      lines: ['やあ'],
      ...at,
    };
    expect(errorsOf(withParts([chara, chara], { ui: { sound: 'none' } }))).toEqual([
      'parts: キャラクターの部品は 1 つまでです',
    ]);
    const link = (n: number) =>
      ({
        type: 'link',
        label: `リンク${n}`,
        url: `https://example.com/${n}`,
        color: '#000000',
        textColor: '#FFFFFF',
        ...at,
      }) as const;
    const card: ImageTrackingPart = {
      type: 'card',
      heading: 'h',
      text: '',
      links: [
        { label: 'a', url: 'https://example.com/a' },
        { label: 'b', url: 'https://example.com/b' },
      ],
      color: '#000000',
      textColor: '#FFFFFF',
      ...at,
    };
    const none = { ui: { sound: 'none' as const } };
    expect(errorsOf(withParts([card, link(1)], none))).toEqual([]);
    expect(errorsOf(withParts([card, link(1), link(2)], none))).toEqual([
      'parts: リンクは 3 個までです',
    ]);
    expect(errorsOf(withParts([{ ...card, links: [...card.links, ...card.links] }], none))).toEqual(
      ['parts.0.links: 3 個以下にしてください'],
    );
  });

  it('リンクは https:// で始まる URL だけ', () => {
    const link = (url: string) =>
      withParts(
        [{ type: 'link', label: 'a', url, color: '#000000', textColor: '#FFFFFF', ...at }],
        { ui: { sound: 'none' } },
      );
    expect(errorsOf(link('http://example.com/'))).toEqual([
      'parts.0.url: リンクは https:// で始まる URL にしてください',
    ]);
    expect(errorsOf(link('javascript:alert(1)'))).toEqual([
      'parts.0.url: リンクは https:// で始まる URL にしてください',
    ]);
    expect(errorsOf(link('https://'))).toEqual([
      'parts.0.url: リンクは https:// で始まる URL にしてください',
    ]);
  });

  it('キャラクターの素材と、書ける項目の組み合わせ', () => {
    const none = { ui: { sound: 'none' as const } };
    expect(
      errorsOf(
        withParts(
          [{ type: 'character', media: 'image', file: 'video-1.mp4', lines: ['やあ'], ...at }],
          none,
        ),
      ),
    ).toEqual([
      'parts.0.file: 透過 PNG のキャラクターはアップロードした画像の名前（例 image-1.png）にしてください',
    ]);
    expect(
      errorsOf(
        withParts([
          { type: 'character', media: 'greenScreen', file: 'image-1.png', lines: [], ...at },
        ]),
      ),
    ).toEqual([
      'parts.0.file: グリーンバックのキャラクターはアップロードした動画の名前（例 video-1.mp4）にしてください',
    ]);
    expect(
      errorsOf(
        withParts([
          { type: 'character', media: 'greenScreen', file: 'video-1.mp4', lines: ['やあ'], ...at },
        ]),
      ),
    ).toEqual([
      'parts.0: グリーンバックの動画のキャラクターには lines と voice を書けません（声と動きは動画に入れる）',
    ]);
    expect(
      errorsOf(
        withParts([
          {
            type: 'character',
            media: 'greenScreen',
            file: 'video-1.mp4',
            lines: [],
            voice: 'audio-1.mp3',
            ...at,
          },
        ]),
      ),
    ).toHaveLength(1);
    // 透過 PNG のキャラクターは吹き出しで話す（声だけ・吹き出し 0 個にはしない）
    expect(
      errorsOf(
        withParts(
          [{ type: 'character', media: 'image', file: 'image-1.png', lines: [], ...at }],
          none,
        ),
      ),
    ).toEqual(['parts.0.lines: 透過 PNG のキャラクターには吹き出しの文を 1〜3 個書いてください']);
  });

  it('文字の部品は 1 行（改行を入れない）', () => {
    const text = (value: string) =>
      withParts([{ type: 'text', text: value, color: '#FFFFFF', ...at }]);
    expect(errorsOf(text('1 行目\n2 行目'))).toEqual([
      'parts.0.text: 文字の部品は 1 行にしてください（改行を入れない）',
    ]);
    expect(errorsOf(text('a\rb'))).toHaveLength(1);
    expect(errorsOf(text('こんにちは'))).toEqual([]);
  });

  it('afterVideo は、くり返さない動画があるときに動画以外の部品にだけ書ける', () => {
    expect(
      errorsOf(withParts([{ ...itConfig.parts[0], afterVideo: true } as ImageTrackingPart])),
    ).toEqual(['parts.0.afterVideo: 動画の部品そのものには書けません']);
    const none = { ui: { sound: 'none' as const } };
    expect(errorsOf(withParts([{ ...shape, afterVideo: true }], none))).toEqual([
      'parts.0.afterVideo: くり返さない動画の部品があるときだけ書けます',
    ]);
    const looping = { ...itConfig.parts[0], loop: true } as ImageTrackingPart;
    expect(errorsOf(withParts([looping, { ...shape, afterVideo: true }]))).toEqual([
      'parts.1.afterVideo: くり返さない動画の部品があるときだけ書けます',
    ]);
    expect(
      errorsOf(
        withParts([itConfig.parts[0] as ImageTrackingPart, { ...shape, afterVideo: false }]),
      ),
    ).toEqual([]);
  });

  it('音のボタンは音の出る部品があるときだけ', () => {
    expect(errorsOf(withParts([shape], { ui: { sound: 'top' } }))).toEqual([
      'ui.sound: 音のボタンは、動画か声のある部品があるときだけ出せます',
    ]);
    expect(errorsOf(withParts([shape], { ui: { sound: 'none' } }))).toEqual([]);
  });

  it('LP の開始ボタンはちょうど 1 つ', () => {
    const lp = { ...itConfig.lp, blocks: [{ type: 'heading', text: 'a', size: 'large' }] };
    expect(errorsOf({ ...itConfig, lp })).toEqual([
      'lp.blocks: 開始ボタン（type "button"）はちょうど 1 つ置いてください',
    ]);
  });

  it('種類（arType）が違う・知らない項目があれば通さない', () => {
    expect(errorsOf({ ...itConfig, arType: 'ar360' })).toHaveLength(1);
    expect(errorsOf({ ...itConfig, extra: 1 })).toHaveLength(1);
  });
});

describe('ページ送り・ナレーション（R21・R22）', () => {
  const slides = (files: string[]): ImageTrackingPart => ({ type: 'slides', files, ...at });
  const narration: ImageTrackingPart = { type: 'narration', file: 'audio-1.mp3', ...at };
  const names = (n: number) => Array.from({ length: n }, (_, i) => `image-${i + 1}.jpg`);

  it('ページ送りの画像は 2〜10 枚（同じ画像を 2 回使える）', () => {
    expect(errorsOf(withParts([slides(names(2))]))).toEqual([]);
    expect(errorsOf(withParts([slides(names(10))]))).toEqual([]);
    expect(errorsOf(withParts([slides(['image-1.jpg', 'image-1.jpg'])]))).toEqual([]);
    expect(errorsOf(withParts([slides(names(1))]))).toEqual([
      'parts.0.files: 2 個以上にしてください',
    ]);
    expect(errorsOf(withParts([slides(names(11))]))).toEqual([
      'parts.0.files: 10 個以下にしてください',
    ]);
    expect(errorsOf(withParts([slides(['image-1.jpg', 'video-1.mp4'])]))).toHaveLength(1);
  });

  it('ページ送りとナレーションはそれぞれ 1 つまで', () => {
    expect(errorsOf(withParts([slides(names(2)), slides(names(2))]))).toEqual([
      'parts: ページ送りの部品は 1 つまでです',
    ]);
    expect(errorsOf(withParts([narration, narration]))).toEqual([
      'parts: ナレーションの部品は 1 つまでです',
    ]);
    expect(errorsOf(withParts([slides(names(2)), narration]))).toEqual([]);
  });

  it('ナレーションはアップロードした声の名前だけ。音の出る部品として数える', () => {
    expect(errorsOf(withParts([{ ...narration, file: 'video-1.mp4' }]))).toEqual([
      'parts.0.file: アップロードした声の名前（例 audio-1.mp3）にしてください',
    ]);
    const config = withParts([narration], { ui: { sound: 'bottom' } });
    expect(errorsOf(config)).toEqual([]);
    expect(hasSound(config as ImageTrackingConfig)).toBe(true);
  });

  it('ナレーションは動画やキャラクターと一緒に置け、動画の後に流せる（決定 69）', () => {
    const config = withParts([
      { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...at },
      { ...narration, afterVideo: true, delay: 1 },
    ]);
    expect(errorsOf(config)).toEqual([]);
  });
});

describe('待ち時間・回る動き・タップの演出（R23〜R25）', () => {
  it('待ち時間は 0〜10 秒。書かなくてもよい', () => {
    expect(errorsOf(withParts([shape]))).toEqual([]);
    expect(errorsOf(withParts([{ ...shape, delay: 0 }]))).toEqual([]);
    expect(errorsOf(withParts([{ ...shape, delay: 10 }]))).toEqual([]);
    expect(errorsOf(withParts([{ ...shape, delay: -1 }]))).toEqual([
      'parts.0.delay: 0 以上にしてください',
    ]);
    expect(errorsOf(withParts([{ ...shape, delay: 10.5 }]))).toEqual([
      'parts.0.delay: 10 以下にしてください',
    ]);
  });

  it('回る動きは 3D の形・画像・文字にだけ、3 段階の速さで書ける', () => {
    const image: ImageTrackingPart = { type: 'image', file: 'image-2.png', ...at };
    const text: ImageTrackingPart = { type: 'text', text: 'あ', color: '#FFFFFF', ...at };
    expect(
      errorsOf(
        withParts([
          { ...shape, orbit: 'slow' },
          { ...image, orbit: 'normal' },
          { ...text, orbit: 'fast' },
        ]),
      ),
    ).toEqual([]);
    expect(errorsOf(withParts([{ ...shape, orbit: 'veryFast' } as never]))).toEqual([
      expect.stringMatching(/^parts\.0\.orbit: /),
    ]);
    const others = [
      { type: 'video', file: 'video-1.mp4', fitImage: false, loop: true, ...at },
      {
        type: 'link',
        label: 'a',
        url: 'https://example.com/',
        color: '#000000',
        textColor: '#FFFFFF',
        ...at,
      },
      { type: 'slides', files: ['image-1.jpg', 'image-2.png'], ...at },
      { type: 'narration', file: 'audio-1.mp3', ...at },
      { type: 'character', media: 'greenScreen', file: 'video-2.mp4', lines: [], ...at },
      {
        type: 'card',
        heading: 'a',
        text: '',
        links: [],
        color: '#000000',
        textColor: '#FFFFFF',
        ...at,
      },
    ];
    for (const part of others) {
      expect(errorsOf(withParts([{ ...part, orbit: 'normal' } as never]))).toEqual([
        expect.stringMatching(/^parts\.0: .*'orbit'/),
      ]);
      // 待ち時間は 9 種類のどれにも付けられる（R23）
      expect(errorsOf(withParts([{ ...part, delay: 10 } as never]))).toEqual([]);
      expect(errorsOf(withParts([{ ...part, delay: 10.5 } as never]))).toEqual([
        expect.stringMatching(/^parts\.0\.delay: /),
      ]);
    }
    for (const part of [image, text]) {
      expect(errorsOf(withParts([{ ...part, delay: 10 }]))).toEqual([]);
    }
  });

  it('タップの演出は 紙吹雪・きらめき と色 1〜3 色。書かなくてもよい', () => {
    const tap = (value: unknown) =>
      errorsOf(withParts([shape], { features: { ...itConfig.features, tap: value as never } }));
    expect(tap({ type: 'none' })).toEqual([]);
    expect(tap({ type: 'confetti', colors: ['#FF0000'] })).toEqual([]);
    expect(tap({ type: 'sparkle', colors: ['#FF0000', '#00FF00', '#0000FF'] })).toEqual([]);
    expect(tap({ type: 'confetti', colors: [] })).toEqual([
      'features.tap.colors: 1 個以上にしてください',
    ]);
    expect(tap({ type: 'confetti', colors: ['#FF0000', '#00FF00', '#0000FF', '#FFFFFF'] })).toEqual(
      ['features.tap.colors: 3 個以下にしてください'],
    );
    expect(tap({ type: 'snow', colors: ['#FF0000'] })).toHaveLength(1);
    expect(tap({ type: 'none', colors: ['#FF0000'] })).toHaveLength(1);
  });
});

describe('hasSound / linkUrls', () => {
  it('音の出る部品を見分ける', () => {
    expect(hasSound(itConfig)).toBe(true);
    expect(hasSound(withParts([shape]))).toBe(false);
    const chara: Extract<ImageTrackingPart, { type: 'character' }> = {
      type: 'character',
      media: 'image',
      file: 'image-2.png',
      lines: ['やあ'],
      ...at,
    };
    expect(hasSound(withParts([chara]))).toBe(false);
    expect(hasSound(withParts([{ ...chara, voice: 'audio-1.mp3' }]))).toBe(true);
    expect(hasSound(withParts([{ ...chara, media: 'greenScreen', file: 'video-1.mp4' }]))).toBe(
      true,
    );
  });

  it('解説カードとリンクのボタンの URL を並べる', () => {
    const link = {
      type: 'link',
      label: 'a',
      url: 'https://a.example/',
      color: '#000000',
      textColor: '#FFFFFF',
      ...at,
    } as const;
    expect(linkUrls(withParts([...itConfig.parts, link, shape]))).toEqual([
      'https://example.com/product',
      'https://a.example/',
    ]);
  });
});

describe('unknownUrlErrors', () => {
  it('ユーザーの発言に無い URL だけを誤りにする（同じ URL は 1 回）', () => {
    expect(unknownUrlErrors(itConfig, ['詳しくは https://example.com/product を見て'])).toEqual([]);
    const twice = withParts([
      ...itConfig.parts,
      { ...(itConfig.parts[1] as ImageTrackingPart), afterVideo: false },
    ]);
    expect(unknownUrlErrors(twice, ['URL は無い'])).toEqual([
      'リンクの URL はユーザーが書いたものだけを使えます（https://example.com/product はユーザーの発言にありません。ユーザーに URL を聞き、書かれたとおりに使ってください）',
    ]);
  });

  it('ユーザーの URL の途中で切ったもの（前の部分だけ）は誤りにする。URL の後ろに続く句読点・日本語は区切り', () => {
    const cut = (text: string) => unknownUrlErrors(itConfig, [text]).length;
    expect(cut('https://example.com/products を見て')).toBe(1);
    expect(cut('https://example.com/product?id=3')).toBe(1);
    expect(cut('https://example.com/product/')).toBe(1);
    expect(cut('https://example.com/product#top')).toBe(1);
    expect(cut('https://example.com/product-2')).toBe(1);
    expect(cut('https://example.com/productを見て')).toBe(0);
    expect(cut('（https://example.com/product）')).toBe(0);
    expect(cut('https://example.com/product.')).toBe(0);
    expect(cut('https://example.com/product, と https://example.com/a')).toBe(0);
    // 同じ発言の 2 か所目が URL の終わりなら通す
    expect(cut('https://example.com/products と https://example.com/product')).toBe(0);
  });
});

describe('keepOmittedEffects', () => {
  const orbiting: ImageTrackingPart = { ...shape, delay: 0.4, orbit: 'fast' };
  const tap = { type: 'confetti' as const, colors: ['#FF0000'] };
  const previous = withParts([orbiting, { ...shape, delay: 1 }], {
    features: { ...itConfig.features, tap },
  });
  const removeHint =
    '消すときは delay に 0、orbit に "none"、features.tap に { "type": "none" } を書いてください。';

  it('省いた待ち時間・回る動き・タップの演出に前の値を残し、残したものを知らせる', () => {
    const input = { ...itConfig, parts: [shape, shape], features: itConfig.features };
    expect(keepOmittedEffects(previous, input)).toEqual({
      input: {
        ...itConfig,
        parts: [
          { ...shape, delay: 0.4, orbit: 'fast' },
          { ...shape, delay: 1 },
        ],
        features: { ...itConfig.features, tap },
      },
      notice: `parts.0.delay と parts.0.orbit と parts.1.delay と features.tap は書かれていなかったので、前の値を残しました。${removeHint}`,
    });
  });

  it('書いた値はそのまま使う。消すときは delay 0・orbit "none"・tap の type "none"', () => {
    const input = {
      ...itConfig,
      parts: [
        { ...shape, delay: 0, orbit: 'none' },
        { ...shape, delay: 2, orbit: 'slow' },
      ],
      features: { ...itConfig.features, tap: { type: 'none' } },
    };
    expect(keepOmittedEffects(previous, input)).toEqual({
      input: {
        ...itConfig,
        // "none" は設定の値ではないので、項目ごと外す
        parts: [
          { ...shape, delay: 0 },
          { ...shape, delay: 2, orbit: 'slow' },
        ],
        features: { ...itConfig.features, tap: { type: 'none' } },
      },
      notice: '',
    });
  });

  it('部品の数か、同じ番号の部品の種類が前と違うときは、部品の値を引き継がない', () => {
    const fewer = keepOmittedEffects(previous, { ...itConfig, parts: [shape] });
    expect(fewer.input.parts).toEqual([shape]);
    const text = { type: 'text', text: 'あ', color: '#FFFFFF', ...at };
    const other = keepOmittedEffects(previous, { ...itConfig, parts: [text, shape] });
    expect(other.input.parts).toEqual([text, { ...shape, delay: 1 }]);
    expect(other.notice).toBe(
      `parts.1.delay と features.tap は書かれていなかったので、前の値を残しました。${removeHint}`,
    );
  });

  it('前の設定が無い・前に付けていないときは何も足さない（orbit "none" は外す）', () => {
    const input = { ...itConfig, parts: [{ ...shape, orbit: 'none' }] };
    expect(keepOmittedEffects(null, input)).toEqual({
      input: { ...itConfig, parts: [shape] },
      notice: '',
    });
    const plain = withParts([shape], {
      features: { ...itConfig.features, tap: { type: 'none' } },
    });
    expect(keepOmittedEffects(plain, { ...itConfig, parts: [shape] })).toEqual({
      input: { ...itConfig, parts: [shape] },
      notice: '',
    });
    expect(keepOmittedEffects(withParts([shape]), { ...itConfig, parts: [shape] }).notice).toBe('');
  });

  it('形の崩れた入力はそのまま返す（誤りは検証が返す）', () => {
    for (const input of [{ parts: 'x', features: null }, { parts: [null, 1], features: 'y' }, {}]) {
      expect(keepOmittedEffects(previous, input)).toEqual({ input, notice: '' });
    }
  });
});
