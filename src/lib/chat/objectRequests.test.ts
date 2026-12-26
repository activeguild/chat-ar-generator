import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { Ar360Config } from '../ar360/config';
import { type ImageTrackingPart, parseImageTrackingConfig } from '../imageTracking/config';
import { objectRequests, pointsByOrder } from './objectRequests';
import { SYSTEM_PROMPT } from './prompt';

type Item = Ar360Config['objects'][number];

/** 3 番目だけを item にした設定 */
const withThird = (item: Partial<Item>, count = 3): Ar360Config => ({
  ...editConfig,
  objects: Array.from({ length: count }, (_, i) => ({
    shape: 'star' as const,
    color: '#ff0000',
    label: '',
    ...(i === count - 1 ? item : {}),
  })),
});
const labels = (config: Ar360Config, index = config.objects.length - 1) =>
  objectRequests(config, index)?.requests.map((r) => r.label);

describe('objectRequests（chat-point-object.md）', () => {
  it('ラベルのある物は、名前と順番の両方で指す文にする（R2〜R4）', () => {
    const info = { heading: '蜜', text: '' };
    expect(objectRequests(withThird({ label: 'りんご', info }), 2)).toEqual({
      title: '「りんご」を直す',
      requests: [
        {
          label: '色を変える',
          text: '「りんご」（3 番目の物）の色を変えたいです。合う色の候補を見せてください。',
        },
        {
          label: '形を変える',
          text: '「りんご」（3 番目の物）の形を変えたいです。合う形の候補を見せてください。',
        },
        {
          label: '大きくする',
          text: '「りんご」（3 番目の物）を、いまより大きくしてください。',
        },
        {
          label: '小さくする',
          text: '「りんご」（3 番目の物）を、いまより小さくしてください。',
        },
        {
          label: '動きを変える',
          text: '「りんご」（3 番目の物）の揺れ方を変えたいです。合う動きの候補を見せてください。',
        },
        {
          label: '名前を変える',
          text: '「りんご」（3 番目の物）の名前を変えたいです。新しい名前は、',
        },
        {
          label: '説明を変える',
          text: '「りんご」（3 番目の物）を押すと出る説明を変えたいです。伝えたいことは、',
        },
        {
          label: 'この物を消す',
          text: '「りんご」（3 番目の物）を消してください。ほかの物はそのままにしてください。',
        },
      ],
    });
  });

  it('ラベルも説明も無い物は、順番と形の名前で指し、付ける案にする（R2・R4）', () => {
    for (const item of [{ label: '' }, { label: ' ', info: null }]) {
      const asked = objectRequests(withThird(item), 2);
      expect(asked?.title).toBe('3 番目の物（星）を直す');
      expect(asked?.requests[0]?.text).toBe(
        '3 番目の物（星）の色を変えたいです。合う色の候補を見せてください。',
      );
      expect(asked?.requests.slice(5, 7)).toEqual([
        { label: '名前を付ける', text: '3 番目の物（星）に、名前を付けたいです。名前は、' },
        {
          label: '説明を付ける',
          text: '3 番目の物（星）を押すと、説明が出るようにしてください。伝えたいことは、',
        },
      ]);
    }
  });

  it.each([
    [3, false, true],
    [2.9, true, true],
    [0.2, true, false],
    [0.3, true, true],
    [undefined, true, true],
  ])('大きさ %s では、上限・下限を超える案を出さない（R4）', (scale, bigger, smaller) => {
    const shown = labels(withThird({ scale }));
    expect(shown?.includes('大きくする')).toBe(bigger);
    expect(shown?.includes('小さくする')).toBe(smaller);
  });

  it('物が 1 つだけなら、消す案を出さない。2 つなら出す（R4）', () => {
    expect(labels(withThird({}, 1))).not.toContain('この物を消す');
    expect(labels(withThird({}, 2))).toContain('この物を消す');
  });

  it('見つけるゲームで、探す物が残り 1 つなら、それを消す案を出さない（R4）', () => {
    const game = (decoys: boolean[], findGame = true): Ar360Config => ({
      ...withThird({}),
      objects: withThird({}).objects.map((o, i) => ({ ...o, decoy: decoys[i] })),
      features: { ...editConfig.features, findGame },
    });
    const removes = (config: Ar360Config, index: number) =>
      labels(config, index)?.includes('この物を消す');
    expect(removes(game([false, true, true]), 0)).toBe(false);
    expect(removes(game([false, true, true]), 1)).toBe(true);
    expect(removes(game([false, false, true]), 0)).toBe(true);
    expect(removes(game([false, true, true], false), 0)).toBe(true);
  });

  it.each([3, -1, 0.5, Number.NaN, '1', null, undefined])(
    '物を指していない番号 %s は null（R8）',
    (index) => {
      expect(objectRequests(withThird({}), index)).toBeNull();
    },
  );

  it('まだ設定が無いときは null', () => {
    expect(objectRequests(null, 0)).toBeNull();
  });

  it('すべての案の文を「順番で物を指す文」と見分け、関係の無い文は見分けない（R5）', () => {
    for (const label of ['', 'りんご']) {
      const texts = objectRequests(withThird({ label }), 2)?.requests.map((r) => r.text) ?? [];
      expect(texts).not.toEqual([]);
      expect(texts.filter((text) => !pointsByOrder(text))).toEqual([]);
    }
    expect(pointsByOrder('3番目の物を赤く')).toBe(true);
    expect(pointsByOrder('３番目の物を赤く')).toBe(true);
    expect(pointsByOrder('3番目の部品を赤く')).toBe(true);
    for (const text of [
      '',
      '背景を海に',
      '物を 3 個に',
      '2 番目の案で',
      'ページの 2 番目の見出しを赤く',
    ])
      expect(pointsByOrder(text)).toBe(false);
  });

  it('Claude への指示に、文と同じ書き方の例と、何番目かの数え方がある（R9）', () => {
    const rule = SYSTEM_PROMPT.split('\n').find((line) => line.includes('「3 番目の物（星）」'));
    expect(rule).toContain('「「りんご」（3 番目の物）」');
    expect(rule).toContain('objects に書いた順の 3 番目');
  });
});

describe('objectRequests の画像トラッキングの部品（chat-point-part.md）', () => {
  const at = { x: 0, y: 0, z: 0, size: 1, tilt: 0, appear: 'fade' } as const;
  const white = { color: '#FFFFFF', textColor: '#000000' };
  const link = { label: '詳しく見る', url: 'https://example.com/' };
  const info = { heading: '見出し', text: '' };
  const star: ImageTrackingPart = {
    type: 'shape',
    shape: 'star',
    color: '#ff0000',
    spin: true,
    ...at,
  };
  const video: ImageTrackingPart = {
    type: 'video',
    file: 'video-1.mp4',
    fitImage: true,
    loop: false,
    ...at,
  };
  const narration: ImageTrackingPart = { type: 'narration', file: 'audio-1.mp3', ...at };
  /** part を 3 番目に置いた設定（書き出せる設定であることも確かめる） */
  const withPart = (part: ImageTrackingPart, others: ImageTrackingPart[] = [star, star]) => {
    const result = parseImageTrackingConfig({
      ...itConfig,
      parts: [...others, part],
      ui: { sound: 'none' },
    });
    if (!result.ok) throw new Error(result.errors.join());
    return result.config;
  };
  const ask = (part: ImageTrackingPart, others: ImageTrackingPart[] = [star, star]) =>
    objectRequests(withPart(part, others), others.length);
  const labels = (part: ImageTrackingPart, others?: ImageTrackingPart[]) =>
    ask(part, others)?.requests.map((r) => r.label);

  it('リンクのボタンは、文字の名前と順番で指す文にする（R2〜R4）', () => {
    expect(ask({ type: 'link', ...link, ...white, ...at })).toEqual({
      title: '「詳しく見る」を直す',
      requests: [
        {
          label: '文字を変える',
          text: '「詳しく見る」（3 番目の部品）の文字を変えたいです。新しい文字は、',
        },
        {
          label: 'リンク先を変える',
          text: '「詳しく見る」（3 番目の部品）のリンク先を変えたいです。新しい URL は、',
        },
        {
          label: '色を変える',
          text: '「詳しく見る」（3 番目の部品）の色を変えたいです。合う色の候補を見せてください。',
        },
        {
          label: '大きくする',
          text: '「詳しく見る」（3 番目の部品）を、いまより大きくしてください。',
        },
        {
          label: '小さくする',
          text: '「詳しく見る」（3 番目の部品）を、いまより小さくしてください。',
        },
        {
          label: '場所を変える',
          text: '「詳しく見る」（3 番目の部品）の場所を変えたいです。かざす画像のどこに置くか、候補を見せてください。',
        },
        {
          label: '動きを変える',
          text: '「詳しく見る」（3 番目の部品）の揺れ方を変えたいです。合う動きの候補を見せてください。',
        },
        {
          label: '登場のしかたを変える',
          text: '「詳しく見る」（3 番目の部品）の登場のしかたを変えたいです。合う登場のしかたの候補を見せてください。',
        },
        {
          label: 'この部品を消す',
          text: '「詳しく見る」（3 番目の部品）を消してください。ほかの部品はそのままにしてください。',
        },
      ],
    });
  });

  const image: ImageTrackingPart = { type: 'image', file: 'image-2.png', ...at };
  const text: ImageTrackingPart = { type: 'text', text: '新発売', color: '#ffffff', ...at };
  const card: ImageTrackingPart = {
    type: 'card',
    heading: '特長',
    text: '',
    links: [link],
    ...white,
    ...at,
  };
  const character: ImageTrackingPart = {
    type: 'character',
    media: 'image',
    file: 'image-2.png',
    lines: ['こんにちは'],
    ...at,
  };
  const sizeAndPlace = ['大きくする', '小さくする', '場所を変える'];
  const last = ['登場のしかたを変える', 'この部品を消す'];
  const moves = [...sizeAndPlace, '動きを変える', '登場のしかたを変える'];

  it.each<[string, string, ImageTrackingPart, string[]]>([
    ['動画', '3 番目の部品（動画）', video, ['動画を差し替える', ...last]],
    [
      '置いた動画',
      '3 番目の部品（動画）',
      { ...video, fitImage: false },
      ['動画を差し替える', ...sizeAndPlace, ...last],
    ],
    [
      '画像',
      '3 番目の部品（画像）',
      image,
      ['画像を差し替える', ...moves, '説明を付ける', 'この部品を消す'],
    ],
    [
      '3D の形',
      '3 番目の部品（星）',
      { ...star, info },
      ['色を変える', '形を変える', ...moves, '説明を変える', 'この部品を消す'],
    ],
    [
      '文字',
      '「新発売」',
      text,
      ['文字を変える', '色を変える', ...moves, '説明を付ける', 'この部品を消す'],
    ],
    [
      '空白だけの文字',
      '3 番目の部品（文字）',
      { ...text, text: ' ' },
      ['文字を変える', '色を変える', ...moves, '説明を付ける', 'この部品を消す'],
    ],
    [
      '解説カード',
      '「特長」',
      card,
      ['文を変える', '色を変える', 'リンク先を変える', ...sizeAndPlace, ...last],
    ],
    [
      'リンクの無い解説カード',
      '「特長」',
      { ...card, links: [] },
      ['文を変える', '色を変える', ...sizeAndPlace, ...last],
    ],
    [
      '透過 PNG のキャラクター',
      '3 番目の部品（キャラクター）',
      character,
      ['せりふを変える', '画像を差し替える', ...sizeAndPlace, ...last],
    ],
    [
      'グリーンバックのキャラクター',
      '3 番目の部品（キャラクター）',
      { ...character, media: 'greenScreen', file: 'video-1.mp4', lines: [] },
      ['動画を差し替える', ...sizeAndPlace, ...last],
    ],
    [
      'ページ送り',
      '3 番目の部品（ページ送り）',
      { type: 'slides', files: ['image-1.png', 'image-2.png'], ...at },
      ['ページを変える', ...sizeAndPlace, ...last],
    ],
  ])('%s は、その種類でできる直し方だけを出す（R2・R4）', (_, name, part, expected) => {
    const found = ask(part);
    expect(found?.title).toBe(`${name}を直す`);
    expect(labels(part)).toEqual(expected);
    // どの文も、順番で部品を指す（R3）
    expect(found?.requests.filter((r) => !pointsByOrder(r.text))).toEqual([]);
  });

  it('中身の直し方は、部品に合う文にする（R4）', () => {
    const first = (part: ImageTrackingPart, index = 0) => ask(part)?.requests[index]?.text;
    expect(first(video)).toBe('3 番目の部品（動画）を、別の動画に差し替えたいです。');
    expect(first(image)).toBe('3 番目の部品（画像）を、別の画像に差し替えたいです。');
    expect(first(card)).toBe('「特長」（3 番目の部品）の見出しと文を変えたいです。新しい内容は、');
    expect(first(character)).toBe(
      '3 番目の部品（キャラクター）のせりふを変えたいです。新しいせりふは、',
    );
    expect(first({ type: 'slides', files: ['image-1.png', 'image-2.png'], ...at })).toBe(
      '3 番目の部品（ページ送り）のページを足したり、差し替えたりしたいです。',
    );
    expect(first(star, 1)).toBe(
      '3 番目の部品（星）の形を変えたいです。合う形の候補を見せてください。',
    );
  });

  it.each([
    [2, false, true],
    [1.95, true, true],
    [0.05, true, false],
    [0.06, true, true],
  ])('大きさ %s では、上限・下限を超える案を出さない（R4）', (size, bigger, smaller) => {
    const shown = labels({ ...image, size });
    expect(shown?.includes('大きくする')).toBe(bigger);
    expect(shown?.includes('小さくする')).toBe(smaller);
  });

  it('ほかに画面に出る部品が無ければ、消す案を出さない（R4）', () => {
    expect(labels(image, [])).not.toContain('この部品を消す');
    expect(labels(image, [narration])).not.toContain('この部品を消す');
    expect(labels(image, [narration, star])).toContain('この部品を消す');
  });

  it('動画の後に出す部品があれば、動画を消す文で、すぐに出すよう頼む（R4）', () => {
    const after = { ...itConfig, ui: { sound: 'none' as const } };
    expect(objectRequests(after, 0)?.requests.at(-1)?.text).toBe(
      '1 番目の部品（動画）を消してください。動画の後に出していた部品は、すぐに出るようにしてください。',
    );
    expect(objectRequests(after, 1)?.requests.at(-1)?.text).toBe(
      '「新発売」（2 番目の部品）を消してください。ほかの部品はそのままにしてください。',
    );
  });

  it.each([3, -1, 0.5, Number.NaN, '1', null, undefined])(
    '部品を指していない番号 %s は null',
    (index) => {
      expect(objectRequests(withPart(star), index)).toBeNull();
    },
  );

  it('画面に出ないナレーションは null', () => {
    expect(ask(narration)).toBeNull();
  });

  it('Claude への指示に、文と同じ書き方の例と、何番目かの数え方がある（R8）', () => {
    const rule = SYSTEM_PROMPT.split('\n').find((line) =>
      line.includes('「3 番目の部品（動画）」'),
    );
    expect(rule).toContain('「「新発売」（3 番目の部品）」');
    expect(rule).toContain('parts に書いた順の 3 番目');
    // 差し替えた画像は前の画像と組にできず、省いた説明が消えるので、書かせる
    expect(rule).toContain('ほかの項目は、いまの値を省かずに書く');
    expect(rule).toContain('説明（info）のある画像なら');
  });
});
