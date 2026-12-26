import { describe, expect, it } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  APPEAR_DESCRIPTION,
  hasScratch,
  hasSound,
  type ImageTrackingConfig,
  ImageTrackingConfigSchema,
  type ImageTrackingPart,
  linkUrls,
  PART_MOTION_DESCRIPTION,
  PART_MOTIONS,
  parseImageTrackingConfig,
  SCRATCH_DESCRIPTION,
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

describe('部品の登場の仕方（part-appear.md の R1）', () => {
  const withAppear = (appear: string) => ({
    ...withParts([]),
    parts: [{ type: 'shape', shape: 'gift', color: '#E85D75', spin: false, ...at, appear }],
  });

  it.each(['instant', 'fade', 'pop', 'stand', 'drop', 'spin'])('%s を書ける', (appear) => {
    const result = parseImageTrackingConfig(withAppear(appear));
    expect(result).toMatchObject({ ok: true, config: { parts: [{ appear }] } });
  });

  it('Claude Code の経路に届く説明が付いている（R6）', () => {
    const { shape } = ImageTrackingConfigSchema.shape.parts.element.optionsMap.get('shape') ?? {};
    expect(shape?.appear?.description).toBe(APPEAR_DESCRIPTION);
  });

  it('無い名前（rise）は、項目の場所つきの誤りになる', () => {
    expect(parseImageTrackingConfig(withAppear('rise'))).toMatchObject({
      ok: false,
      errors: [expect.stringContaining('parts.0.appear')],
    });
  });
});

describe('部品の出た後の動き（part-motion.md の R1）', () => {
  const shape = { type: 'shape', shape: 'gift', color: '#E85D75', spin: false, ...at };
  const parse = (part: object) => parseImageTrackingConfig({ ...withParts([]), parts: [part] });

  it.each(PART_MOTIONS)('%s を、3D の形・画像・文字・リンクのボタンに書ける', (motion) => {
    for (const part of [
      shape,
      { type: 'image', file: 'image-2.png', ...at },
      { type: 'text', text: '新発売', color: '#FFFFFF', ...at },
      {
        type: 'link',
        label: '買う',
        url: 'https://example.com/',
        color: '#2E6BE5',
        textColor: '#FFFFFF',
        ...at,
      },
    ])
      expect(parse({ ...part, motion })).toMatchObject({
        ok: true,
        config: { parts: [{ motion }] },
      });
  });

  it('Claude Code の経路に届く説明が付いている（R8）', () => {
    const { shape: fields } =
      ImageTrackingConfigSchema.shape.parts.element.optionsMap.get('link') ?? {};
    expect((fields as { motion?: { description?: string } }).motion?.description).toBe(
      PART_MOTION_DESCRIPTION,
    );
  });

  it('無い名前（shake）と、解説カードに書いたものは、項目の場所つきの誤りになる', () => {
    expect(parse({ ...shape, motion: 'shake' })).toMatchObject({
      ok: false,
      errors: [expect.stringContaining('parts.0.motion')],
    });
    const card = {
      type: 'card',
      heading: '見出し',
      text: '',
      links: [],
      color: '#FFFFFF',
      textColor: '#14213D',
      ...at,
    };
    expect(parse(card)).toMatchObject({ ok: true });
    expect(parse({ ...card, motion: 'float' })).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^parts\.0/)],
    });
  });
});

describe('こすって出す部品（part-scratch.md の R1）', () => {
  const parse = (part: object) => parseImageTrackingConfig({ ...withParts([]), parts: [part] });
  const text = { type: 'text', text: '10% OFF', color: '#FFFFFF', ...at };
  const image = { type: 'image', file: 'image-2.png', ...at };

  it.each([
    ['文字', text],
    ['画像', image],
  ])('%sに書け、書かなくてもよい', (_, part) => {
    for (const [fields, has] of [
      [{ scratch: true }, true],
      [{ scratch: false }, false],
      [{}, false],
    ] as const) {
      const result = parse({ ...part, ...fields });
      expect(result).toMatchObject({ ok: true, config: { parts: [{ ...part, ...fields }] } });
      expect(result.ok && hasScratch(result.config)).toBe(has);
    }
  });

  it('真偽でない値と、3D の形に書いたものは、項目の場所つきの誤りになる', () => {
    const shape = { type: 'shape', shape: 'gift', color: '#E85D75', spin: false, ...at };
    expect(parse({ ...text, scratch: 'yes' })).toMatchObject({
      ok: false,
      errors: [expect.stringContaining('parts.0.scratch')],
    });
    expect(parse(shape)).toMatchObject({ ok: true });
    expect(parse({ ...shape, scratch: true })).toMatchObject({
      ok: false,
      errors: [expect.stringMatching(/^parts\.0/)],
    });
  });

  it('Claude Code の経路に届く説明が付いている（R11）', () => {
    for (const type of ['text', 'image'] as const) {
      const { shape: fields } =
        ImageTrackingConfigSchema.shape.parts.element.optionsMap.get(type) ?? {};
      expect((fields as { scratch?: { description?: string } }).scratch?.description).toBe(
        SCRATCH_DESCRIPTION,
      );
    }
  });
});

describe('parseImageTrackingConfig', () => {
  it.each([
    'heart',
    'star',
    'crescent',
    'gem',
    'coin',
    'flower',
    'arrow',
    'fish',
    'bird',
    'balloon',
    'gift',
    'christmasTree',
    'daruma',
    'cake',
    'treasureChest',
    'snowman',
    'trophy',
    'house',
    'car',
  ] as const)('3D の形の部品で形 %s を通す（R6）', (name) => {
    const config = withParts([{ ...shape, shape: name }]);
    expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
  });

  it.each([true, false])(
    'かざす画像を PC の画面に出すか（target.showOnPc）に %s を通す',
    (showOnPc) => {
      const config = { ...withParts([shape]), target: { file: 'image-1.jpg', showOnPc } };
      expect(parseImageTrackingConfig(config)).toEqual({ ok: true, config });
    },
  );

  it('target.showOnPc が真偽値でなければ断る（lp-target-on-pc.md の R1）', () => {
    const target = { file: 'image-1.jpg', showOnPc: 'yes' };
    expect(errorsOf({ ...withParts([shape]), target })).toEqual([
      expect.stringMatching(/^target\.showOnPc: /),
    ]);
  });

  it.each([true, false])('手に取って見る設定（features.pickUp）に %s を通す', (pickUp) => {
    const config = withParts([shape]);
    const next = { ...config, features: { ...config.features, pickUp } };
    expect(parseImageTrackingConfig(next)).toEqual({ ok: true, config: next });
  });

  it('features.pickUp が真偽値でなければ断る（part-pick-up.md の R1）', () => {
    const config = withParts([shape]);
    expect(errorsOf({ ...config, features: { ...config.features, pickUp: 'yes' } })).toEqual([
      'features.pickUp: boolean にしてください',
    ]);
  });

  it('3D の形の部品で定義の無い形は、直し方の分かる誤りで断る', () => {
    expect(errorsOf({ ...withParts([shape]), parts: [{ ...shape, shape: 'moon' }] })).toEqual([
      expect.stringMatching(
        /^parts\.0\.shape: .*heart.*star.*crescent.*gem.*coin.*flower.*arrow.*fish.*bird.*balloon.*gift.*christmasTree.*daruma.*cake.*treasureChest.*snowman.*trophy.*house.*car/,
      ),
    ]);
  });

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

  it('押すと出る説明は、3D の形・画像・文字にだけ、見出し 1〜30 文字・文 0〜200 文字で書ける（part-tap-info.md の R1）', () => {
    const texts: ImageTrackingPart = { type: 'text', text: 'A', color: '#FFFFFF', ...at };
    const image: ImageTrackingPart = { type: 'image', file: 'image-2.png', ...at };
    const info = { heading: 'あ'.repeat(30), text: 'い'.repeat(200) };
    for (const part of [shape, texts, image]) {
      expect(errorsOf(withParts([{ ...part, info }]))).toEqual([]);
      expect(errorsOf(withParts([{ ...part, info: { heading: 'あ', text: '' } }]))).toEqual([]);
      expect(errorsOf(withParts([{ ...part, info: null }]))).toEqual([]);
    }
    const wrong = (patch: object) =>
      errorsOf(withParts([{ ...shape, info: { ...info, ...patch } } as ImageTrackingPart]));
    expect(wrong({ heading: '' })).toEqual([expect.stringMatching(/^parts\.0\.info\.heading: /)]);
    expect(wrong({ heading: 'あ'.repeat(31) })).toEqual([
      expect.stringMatching(/^parts\.0\.info\.heading: .*30/),
    ]);
    expect(wrong({ text: 'い'.repeat(201) })).toEqual([
      expect.stringMatching(/^parts\.0\.info\.text: .*200/),
    ]);
    expect(wrong({ photo: 'image-1.jpg' })).toEqual([]);
    expect(wrong({ photo: 'https://example.com/a.jpg' })).toEqual([
      expect.stringMatching(/^parts\.0\.info\.photo: アップロードした画像の名前/),
    ]);
    const others = [
      itConfig.parts[1],
      { type: 'video', file: 'video-1.mp4', fitImage: false, loop: true, ...at },
      { type: 'character', media: 'image', file: 'image-2.png', lines: [], ...at },
      { type: 'link', label: '買う', url: 'https://example.com/', color: '#000000', ...at },
      { type: 'slides', ...at },
      { type: 'narration', ...at },
    ];
    for (const other of others) {
      const part = { ...other, afterVideo: false, info } as ImageTrackingPart;
      expect(errorsOf(withParts([part]))).toContainEqual(
        expect.stringMatching(/^parts\.0: .*'info'/),
      );
    }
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
      'ui.sound: 音のボタンは、動画か声のある部品か、押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます',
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

  it.each([
    'bubbles',
    'hearts',
    'leaves',
    'notes',
    'stars',
    'rain',
    'lanterns',
    'butterflies',
    'fireflies',
    'shootingStars',
    'rosePetals',
    'feathers',
    'balloons',
  ])('周囲の演出 %s を通す（R9。360 度と同じ種類）', (type) => {
    const ambient = { type, colors: ['#FF5C8A'], amount: 'many' };
    expect(
      errorsOf(
        withParts([shape], { features: { ...itConfig.features, ambient: ambient as never } }),
      ),
    ).toEqual([]);
  });

  it('タップの演出は 紙吹雪・きらめき・ハート・星 と色 1〜3 色。書かなくてもよい', () => {
    const tap = (value: unknown) =>
      errorsOf(withParts([shape], { features: { ...itConfig.features, tap: value as never } }));
    expect(tap({ type: 'none' })).toEqual([]);
    expect(tap({ type: 'confetti', colors: ['#FF0000'] })).toEqual([]);
    expect(tap({ type: 'sparkle', colors: ['#FF0000', '#00FF00', '#0000FF'] })).toEqual([]);
    expect(tap({ type: 'hearts', colors: ['#FF5C8A'] })).toEqual([]);
    expect(tap({ type: 'stars', colors: ['#FFD84D', '#FFFFFF', '#FF9EBB'] })).toEqual([]);
    expect(tap({ type: 'hearts', colors: [] })).toEqual([
      'features.tap.colors: 1 個以上にしてください',
    ]);
    expect(tap({ type: 'hearts', colors: ['#FF5C8A', '#FF9EBB', '#FFFFFF', '#FF0000'] })).toEqual([
      'features.tap.colors: 3 個以下にしてください',
    ]);
    // 360 度の「押したときの演出」だけの種類（ar360-tap-petals-notes.md）
    for (const type of ['petals', 'notes']) {
      expect(tap({ type, colors: ['#FF9EBB'] })).toEqual([
        expect.stringMatching(/^features\.tap\.type: /),
      ]);
    }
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

describe('LP の開催概要（lp-overview.md の R1）', () => {
  const withRows = (rows: { label: string; value: string }[]) => ({
    ...itConfig,
    lp: { ...itConfig.lp, blocks: [...itConfig.lp.blocks, { type: 'overview', rows }] },
  });
  const at = `lp.blocks.${itConfig.lp.blocks.length}.rows`;
  const row = { label: 'あ'.repeat(12), value: 'い'.repeat(100) };

  it('360 度と同じ上限で、8 行・12 文字・100 文字まで通す', () => {
    expect(errorsOf(withRows(Array.from({ length: 8 }, () => row)))).toEqual([]);
    expect(errorsOf(withRows(Array.from({ length: 9 }, () => row)))).toEqual([
      `${at}: 8 個以下にしてください`,
    ]);
    expect(errorsOf(withRows([{ label: `${row.label}あ`, value: `${row.value}い` }]))).toEqual([
      `${at}.0.label: 12 文字以下にしてください`,
      `${at}.0.value: 100 文字以下にしてください`,
    ]);
  });
});

describe('LP の流れ（lp-steps.md の R1）', () => {
  it('360 度と同じ上限で、6 個まで通す', () => {
    const step = { title: 'あ'.repeat(20), detail: 'い'.repeat(100) };
    const withSteps = (length: number) => ({
      ...itConfig,
      lp: {
        ...itConfig.lp,
        blocks: [
          ...itConfig.lp.blocks,
          { type: 'steps', steps: Array.from({ length }, () => step) },
        ],
      },
    });
    expect(errorsOf(withSteps(6))).toEqual([]);
    expect(errorsOf(withSteps(7))).toEqual([
      `lp.blocks.${itConfig.lp.blocks.length}.steps: 6 個以下にしてください`,
    ]);
  });
});

describe('LP の写真の並び（lp-photos.md の R1）', () => {
  it('360 度と同じ上限で、8 枚まで通す', () => {
    const photo = { file: 'image-1.jpg', caption: 'あ'.repeat(40) };
    const withPhotos = (length: number) => ({
      ...itConfig,
      lp: {
        ...itConfig.lp,
        blocks: [
          ...itConfig.lp.blocks,
          { type: 'photos', photos: Array.from({ length }, () => photo) },
        ],
      },
    });
    expect(errorsOf(withPhotos(8))).toEqual([]);
    expect(errorsOf(withPhotos(9))).toEqual([
      `lp.blocks.${itConfig.lp.blocks.length}.photos: 8 個以下にしてください`,
    ]);
  });
});
