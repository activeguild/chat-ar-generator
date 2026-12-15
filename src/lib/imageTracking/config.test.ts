import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  hasSound,
  type ImageTrackingConfig,
  type ImageTrackingPart,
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
  it('正しい設定を通す（7 種類の部品をすべて使える）', () => {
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
