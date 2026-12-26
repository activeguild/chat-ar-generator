import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../ar/config';
import type { Ar360Config } from '../ar360/config';
import type { FoundLight, ImageTrackingConfig, ImageTrackingPart } from '../imageTracking/config';
import { changeSummary } from './changes';

const base: Ar360Config = editConfig;
const objects = (edit: (o: Ar360Config['objects'][number], i: number) => object): Ar360Config => ({
  ...base,
  objects: base.objects.map((o, i) => ({ ...o, ...edit(o, i) })),
});
const lp = (patch: Partial<Ar360Config['lp']>) => ({ ...base, lp: { ...base.lp, ...patch } });
const features = (patch: Partial<Ar360Config['features']>) => ({
  ...base,
  features: { ...base.features, ...patch },
});

describe('changeSummary（360 度）', () => {
  it('同じ内容なら空', () => {
    expect(changeSummary(base, structuredClone(base))).toEqual([]);
  });

  it.each<[string[], Ar360Config]>([
    [['タイトル'], { ...base, title: '別' }],
    [['ページの説明'], { ...base, description: '別' }],
    [['背景'], { ...base, background: { type: 'image', file: 'image-2.jpg' } }],
    [['背景'], { ...base, background: { type: 'scene', scene: 'magic-forest' } }],
    [['並べ方'], { ...base, layout: { type: 'ring', distance: 7 } }],
    [['見つけるゲーム'], features({ findGame: true })],
    [['見つけるゲーム'], features({ findGame: true, findOrder: true })],
    [['見つけるゲーム'], features({ findGame: true, hideNames: true })],
    [['見つけるゲーム'], features({ findGame: true, findHint: true })],
    [['見つけるゲーム'], features({ findGame: true, clearScene: 'beach-day' })],
    [['見つけるゲーム'], features({ findGame: true, clearSound: 'chime' })],
    [['手に取って見る'], features({ pickUp: true })],
    [['景色めぐり'], features({ sceneTour: ['beach-day'] })],
    [['自動で見回す'], features({ autoLook: true })],
    [['物をつなぐ線'], features({ linkLine: true })],
    [['環境音'], features({ ambientSound: 'rain' })],
    [['押したときの音'], features({ tapSound: 'drum' })],
    [['立体音響'], features({ spatialAudio: true })],
    [['花火'], features({ fireworks: true })],
    [['歩いて近づく'], features({ walking: true })],
    [['周囲の演出'], features({ ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'few' } })],
    [
      ['クリアのメッセージ'],
      features({ completion: { type: 'message', heading: 'やった', text: '' } }),
    ],
    [['押したときの演出'], features({ tap: 'stars' })],
    [['登場のしかた'], features({ entrance: 'drop' })],
    [['LP の背景'], lp({ background: { type: 'solid', color: '#000001' } })],
    [['LP の文字の色'], lp({ textColor: '#000001' })],
    [
      ['LP のボタン'],
      lp({ buttonColor: '#000001', buttonTextColor: '#000002', buttonRadius: 'pill' }),
    ],
    [['LP の書体'], lp({ font: 'mincho' })],
    [['LP の配置'], lp({ align: 'left', verticalPosition: 'top' })],
    [['LP の動き'], lp({ entrance: 'rise' })],
    [['LP の背景'], lp({ pattern: 'waves' })],
    [['LP のボタン'], lp({ buttonMotion: 'ripple' })],
    [['LP の見出しの飾り'], lp({ headingMark: 'marker' })],
    [['LP の背景'], lp({ pattern: 'waves', background: { type: 'solid', color: '#123456' } })],
    [['LP の文と部品'], lp({ blocks: [{ type: 'button', text: '始める' }] })],
    [['体験中の UI'], { ...base, ui: { ...base.ui, compass: 'top', reticle: true } }],
  ])('%j', (names, after) => {
    expect(changeSummary(base, after)).toEqual(names);
  });

  it('用意した景色を別の景色にしたら「背景」', () => {
    const scene = (id: 'magic-forest' | 'beach-day'): Ar360Config => ({
      ...base,
      background: { type: 'scene', scene: id },
    });
    expect(changeSummary(scene('magic-forest'), scene('beach-day'))).toEqual(['背景']);
    expect(changeSummary(scene('beach-day'), scene('beach-day'))).toEqual([]);
  });

  it('物の数が変わったら、前後の数と、残りの物で設定も変わった数を出す', () => {
    const extra = { shape: 'star' as const, color: '#FFFFFF', label: '新' };
    const added = { ...base, objects: [extra, ...base.objects] };
    expect(changeSummary(base, added)).toEqual(['物の数（4 個 → 5 個）']);
    const recolored = objects((_, i) => (i < 2 ? { color: '#010101' } : {}));
    expect(changeSummary(base, { ...recolored, objects: [...recolored.objects, extra] })).toEqual([
      '物の数（4 個 → 5 個）',
      'ほかの物の設定（2 個）',
    ]);
    expect(changeSummary(base, { ...base, objects: base.objects.slice(1) })).toEqual([
      '物の数（4 個 → 3 個）',
    ]);
  });

  it('物の数と一緒に並び順も変わったら、「物の順番」を添える（「個別に指定」では場所が変わらないので出さない）', () => {
    const extra = { shape: 'star' as const, color: '#FFFFFF', label: '新' };
    const objects = [...[...base.objects].reverse(), extra];
    expect(changeSummary(base, { ...base, objects })).toEqual([
      '物の数（4 個 → 5 個）',
      '物の順番',
    ]);
    // 同じ物どうしは、入れ替わっても見た目が変わらない
    const [star, box] = [extra, base.objects[0] as Ar360Config['objects'][number]];
    expect(
      changeSummary({ ...base, objects: [star, star] }, { ...base, objects: [box, star, star] }),
    ).toEqual(['物の数（2 個 → 3 個）']);
    const manual: Ar360Config = { ...base, layout: { type: 'manual' } };
    expect(changeSummary(manual, { ...manual, objects })).toEqual(['物の数（4 個 → 5 個）']);
  });

  it('同じ物が交互に並ぶとき、先頭を足す・消すだけなら「物の順番」は出さない', () => {
    const star = { shape: 'star' as const, color: '#FFFFFF', label: '' };
    const heart = { shape: 'heart' as const, color: '#FFFFFF', label: '' };
    const ring = (...objects: Ar360Config['objects']): Ar360Config => ({ ...base, objects });
    const four = ring(star, heart, star, heart);
    const three = ring(heart, star, heart);
    expect(changeSummary(four, three)).toEqual(['物の数（4 個 → 3 個）']);
    expect(changeSummary(three, four)).toEqual(['物の数（3 個 → 4 個）']);
    expect(changeSummary(four, ring(star, star, heart, heart, heart))).toEqual([
      '物の数（4 個 → 5 個）',
      '物の順番',
    ]);
  });

  it('同じ物が 2 つあるとき、1 つだけ残っても 2 つとも残ったとは数えない', () => {
    const [a, b] = base.objects as [Ar360Config['objects'][number], Ar360Config['objects'][number]];
    expect(changeSummary({ ...base, objects: [a, a] }, { ...base, objects: [a, b, b] })).toEqual([
      '物の数（2 個 → 3 個）',
      'ほかの物の設定（1 個）',
    ]);
  });

  it('並べ方の種類が変わったら、物の場所は並べない', () => {
    const manual: Ar360Config = {
      ...objects((_, i) => ({ azimuth: i * 10, distance: 3, height: 1 })),
      layout: { type: 'manual' },
    };
    expect(changeSummary(base, manual)).toEqual(['並べ方']);
    const moved = {
      ...manual,
      objects: manual.objects.map((o, i) => (i === 0 ? { ...o, azimuth: 200 } : o)),
    };
    expect(changeSummary(manual, moved)).toEqual(['物の場所（1 個）']);
  });

  it('「個別に指定」との間で並べ方を変え、物を書く順番も変えたら、「並べ方」だけを出す', () => {
    const [first, ...rest] = base.objects as [Ar360Config['objects'][number]];
    const objects = [...rest, first].map((o, i) => ({ ...o, azimuth: i * 10, distance: 3 }));
    const manual: Ar360Config = { ...base, layout: { type: 'manual' }, objects };
    expect(changeSummary(base, manual)).toEqual(['並べ方']);
    expect(changeSummary(manual, base)).toEqual(['並べ方']);
  });

  it('「個別に指定」のほかの並べ方どうしで変え、物を書く順番も変えたら、「並べ方」だけを出す', () => {
    const arc: Ar360Config = {
      ...base,
      layout: { type: 'arc', distance: 5, width: 120 },
      objects: [...base.objects].reverse(),
    };
    expect(changeSummary({ ...base, layout: { type: 'ring', distance: 5 } }, arc)).toEqual([
      '並べ方',
    ]);
  });

  it('並べ方と一緒に、大きさと色を変えたら、形やラベルは出さない', () => {
    const star = { shape: 'star' as const, color: '#FFFFFF', label: 'A', azimuth: 0, distance: 3 };
    const box = { shape: 'box' as const, color: '#FFFFFF', label: 'B', azimuth: 90, distance: 3 };
    const before: Ar360Config = {
      ...base,
      layout: { type: 'manual' },
      objects: [{ ...star, scale: 2 }, box],
    };
    const after: Ar360Config = {
      ...base,
      layout: { type: 'ring', distance: 5 },
      objects: [
        { ...star, color: '#FF0000' },
        { ...box, color: '#FF0000', scale: 2 },
      ],
    };
    expect(changeSummary(before, after)).toEqual([
      '物の色（2 個）',
      '物の大きさ（2 個）',
      '並べ方',
    ]);
  });

  it('高さが引き継がれる並べ方どうしで変え、物の高さも変わったら、「場所」も出す', () => {
    const ring: Ar360Config = { ...base, layout: { type: 'ring', distance: 5 } };
    const high = {
      ...ring,
      objects: ring.objects.map((o, i) => (i < 2 ? { ...o, height: 3 } : o)),
    };
    const front: Ar360Config['layout'] = { type: 'front', distance: 5 };
    expect(changeSummary(high, { ...ring, layout: front })).toEqual(['物の場所（2 個）', '並べ方']);
    expect(changeSummary(high, { ...high, layout: front })).toEqual(['並べ方']);
    // らせん・ばらばらの省いた高さは、並べ方で決まる
    const scatter: Ar360Config['layout'] = { type: 'scatter', distance: 5, seed: 1 };
    expect(changeSummary({ ...ring, layout: scatter }, ring)).toEqual(['並べ方']);
    // らせんにすると、前の高さは外れる
    expect(changeSummary(high, { ...ring, layout: { type: 'spiral', distance: 5 } })).toEqual([
      '並べ方',
    ]);
  });

  it('決めた順番で見つけるゲームでは、「個別に指定」でも、書く順番の入れ替えを「物の順番」と出す', () => {
    const manual = (findOrder: boolean, list: Ar360Config['objects']): Ar360Config => ({
      ...base,
      layout: { type: 'manual' },
      features: { ...base.features, findGame: true, findOrder },
      objects: list.map((o, i) => ({ ...o, azimuth: o.azimuth ?? i * 40, distance: 3 })),
    });
    const placed = manual(true, base.objects).objects;
    const swapped = placed.toReversed();
    expect(changeSummary(manual(true, placed), manual(true, swapped))).toEqual(['物の順番']);
    expect(changeSummary(manual(false, placed), manual(false, swapped))).toEqual([]);
  });

  it('「個別に指定」で物を 1 つ入れ替えたら、触っていない物は数えない', () => {
    const at = (azimuth: number) => ({ azimuth, distance: 3, color: '#FFFFFF', label: '' });
    const box = { shape: 'box' as const, ...at(0) };
    const star = { shape: 'star' as const, ...at(90) };
    const cone = { shape: 'cone' as const, ...at(180) };
    const manual = (list: Ar360Config['objects']): Ar360Config => ({
      ...base,
      layout: { type: 'manual' },
      objects: list,
    });
    expect(changeSummary(manual([box, star, cone]), manual([star, cone, box]))).toEqual([]);
    const torus = { ...box, shape: 'torus' as const };
    expect(changeSummary(manual([box, star, cone]), manual([star, cone, torus]))).toEqual([
      '物の形（1 個）',
    ]);
  });

  it('並べ方と物の数を同時に変えたら、その 2 つだけを出す', () => {
    const [first] = base.objects as [Ar360Config['objects'][number]];
    const after: Ar360Config = {
      ...base,
      layout: { type: 'manual' },
      objects: [...base.objects, first],
    };
    expect(changeSummary(base, after)).toEqual(['物の数（4 個 → 5 個）', '並べ方']);
  });

  it('1 つの形を別の物と同じ形に変え、その別の物も変えても、違う物どうしを比べない', () => {
    const box = { shape: 'box' as const, color: '#FF0000', label: 'A', azimuth: 0, distance: 3 };
    const star = { shape: 'star' as const, color: '#FFFF00', label: 'B', azimuth: 90, distance: 3 };
    const before: Ar360Config = { ...base, layout: { type: 'manual' }, objects: [box, star] };
    const after: Ar360Config = {
      ...before,
      objects: [
        { ...box, shape: 'star' },
        { ...star, color: '#0000FF' },
      ],
    };
    expect(changeSummary(before, after)).toEqual(['物の形（1 個）', '物の色（1 個）']);
  });

  it('違いの数が同じ相手が 2 つあれば、同じ位置のものと比べる', () => {
    const at = (label: string, height: number) => ({
      shape: 'box' as const,
      color: '#FF0000',
      label,
      azimuth: 0,
      distance: 3,
      height,
    });
    const manual = (...list: Ar360Config['objects']): Ar360Config => ({
      ...base,
      layout: { type: 'manual' },
      objects: list,
    });
    // 位置どうしなら色だけの違い 2 つずつ。入れ違いに組むとラベルや場所も違って見える
    expect(
      changeSummary(
        manual(at('A', 0), at('B', 1)),
        manual({ ...at('A', 0), color: '#000001' }, { ...at('B', 1), color: '#000002' }),
      ),
    ).toEqual(['物の色（2 個）']);
    expect(changeSummary(manual(at('A', 0), at('B', 0)), manual(at('C', 0), at('D', 0)))).toEqual([
      '物のラベル（2 個）',
    ]);
  });

  it('使われない方角・距離（個別に指定でないとき）は数えない', () => {
    expect(
      changeSummary(
        base,
        objects(() => ({ azimuth: 10, distance: 3 })),
      ),
    ).toEqual([]);
  });

  it('らせん・ばらばらで高さ 0 を書いたら、場所が変わったと数える', () => {
    const [first, ...rest] = base.objects as [Ar360Config['objects'][number]];
    const spiral: Ar360Config = { ...base, layout: { type: 'spiral', distance: 5 } };
    const scatter: Ar360Config = { ...base, layout: { type: 'scatter', distance: 5, seed: 1 } };
    for (const before of [spiral, scatter]) {
      const after = { ...before, objects: [{ ...first, height: 0 }, ...rest] };
      expect(changeSummary(before, after)).toEqual(['物の場所（1 個）']);
    }
  });

  it('既定の値や「なし」を書き足しただけなら、変わったと数えない', () => {
    const before: Ar360Config = {
      ...base,
      objects: base.objects.map(({ shape, color, label }) => ({ shape, color, label })),
    };
    const after = {
      ...before,
      arType: 'ar360',
      preset: 'showcase',
      objects: before.objects.map((o) => ({
        ...o,
        scale: 1,
        spin: true,
        height: 0,
        rotation: { x: 0, y: 0, z: 0 },
        glow: false,
        decoy: false,
        motion: 'float',
      })),
      features: {
        ...base.features,
        ambient: { type: 'none' },
        tap: 'none',
        entrance: 'pop',
        findOrder: false,
        hideNames: false,
        findHint: false,
        pickUp: false,
        autoLook: false,
        linkLine: false,
        ambientSound: 'none',
        clearScene: 'none',
        clearSound: 'none',
        sceneTour: [],
      },
      lp: {
        ...base.lp,
        entrance: 'none',
        pattern: 'none',
        buttonMotion: 'none',
        headingMark: 'none',
      },
      ui: {
        ...base.ui,
        photo: 'none',
        photoCaption: '',
        photoDate: false,
        photoQr: false,
        photoFrame: 'none',
      },
    } as Ar360Config;
    expect(changeSummary(before, after)).toEqual([]);
  });

  it('色の形をした文（#facade など）の大文字・小文字の違いは、変わったと数える', () => {
    const lower = { ...base, title: '#facade' };
    expect(changeSummary(lower, { ...lower, title: '#FACADE' })).toEqual(['タイトル']);
    expect(
      changeSummary(
        objects(() => ({ label: '#facade' })),
        objects(() => ({ label: '#FACADE' })),
      ),
    ).toEqual([`物のラベル（${base.objects.length} 個）`]);
  });

  it('色の大文字・小文字と、項目の順番だけの違いは、変わったと数えない', () => {
    const before: Ar360Config = {
      ...base,
      ui: { ...base.ui, photo: 'bottom', photoCaption: 'A' },
      features: {
        ...base.features,
        ambient: { type: 'snow', colors: ['#ABCDEF'], amount: 'few' },
      },
    };
    const lower: Ar360Config = JSON.parse(
      JSON.stringify(before).replace(/#[0-9A-F]{6}/g, (c) => c.toLowerCase()),
    );
    expect(changeSummary(before, lower)).toEqual([]);
    const reversed = Object.fromEntries(Object.entries(before.ui).reverse()) as typeof before.ui;
    expect(changeSummary(before, { ...before, ui: reversed })).toEqual([]);
  });

  it('色でない文の大文字・小文字の違いは数える', () => {
    expect(changeSummary({ ...base, title: 'Snow' }, { ...base, title: 'SNOW' })).toEqual([
      'タイトル',
    ]);
  });

  it('6 つまで並べ、残りは件数にまとめる', () => {
    const six = {
      ...base,
      title: '別',
      background: { type: 'scene', scene: 'magic-forest' },
      lp: { ...base.lp, font: 'mincho' },
      description: '別',
      layout: { type: 'front', distance: 3 },
      features: { ...base.features, walking: true },
    } as Ar360Config;
    const names = ['タイトル', 'ページの説明', '背景', '並べ方', 'LP の書体', '歩いて近づく'];
    expect(changeSummary(base, six)).toEqual(names);
    const seven = { ...six, features: { ...six.features, tap: 'stars' as const } };
    expect(changeSummary(base, seven)).toEqual([...names, 'ほか 1 件']);
    const nine = {
      ...seven,
      lp: { ...six.lp, textColor: '#000001', align: 'left' },
    } as Ar360Config;
    expect(changeSummary(base, nine).at(-1)).toBe('ほか 3 件');
  });

  it('名前の無い項目は「ほかの設定」に 1 つにまとめる', () => {
    const after = {
      ...base,
      future: 1,
      features: { ...base.features, future: 1 },
      objects: base.objects.map((o) => ({ ...o, future: 1 })),
    } as Ar360Config;
    expect(changeSummary(base, after)).toEqual(['物のほかの設定（4 個）', 'ほかの設定']);
  });
});

describe('changeSummary（画像トラッキング）', () => {
  const place = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'fade' } as const;
  const card: ImageTrackingPart = {
    type: 'card',
    heading: '見出し',
    text: '文',
    links: [],
    color: '#FFFFFF',
    textColor: '#000000',
    ...place,
  };
  const withPart = (part: object): ImageTrackingConfig =>
    ({ ...itConfig, parts: [part] }) as ImageTrackingConfig;

  it.each<[string, object]>([
    ['文', { heading: '別', text: '別' }],
    ['色', { color: '#010101', textColor: '#020202' }],
    ['リンク', { links: [{ label: 'a', url: 'https://example.com/' }] }],
    ['素材', { file: 'image-9.jpg' }],
    ['場所', { x: 1, y: 1, z: 1 }],
    ['大きさ', { size: 1 }],
    ['向き', { tilt: 45 }],
    ['出し方', { appear: 'pop', delay: 2, afterVideo: true }],
    ['出し方', { scratch: true }],
  ])('部品の%s', (name, patch) => {
    expect(changeSummary(withPart(card), withPart({ ...card, ...patch }))).toEqual([
      `部品の${name}（1 個）`,
    ]);
  });

  it('形・動き・吹き出し・リンク先など、種類ごとの項目にも名前がある', () => {
    const shape = { type: 'shape', shape: 'box', color: '#FFFFFF', spin: false, ...place };
    expect(
      changeSummary(withPart(shape), withPart({ ...shape, shape: 'star', spin: true })),
    ).toEqual(['部品の形（1 個）', '部品の動き（1 個）']);
  });

  it.each<[string, object, object]>([
    ['文', { type: 'character', lines: [] }, { lines: ['やあ'] }],
    ['文', { type: 'link', label: 'a' }, { label: 'b' }],
    ['リンク', { type: 'link', url: 'https://example.com/a' }, { url: 'https://example.com/b' }],
    ['素材', { type: 'slides', files: ['image-1.jpg', 'image-2.jpg'] }, { files: ['image-3.jpg'] }],
    ['素材', { type: 'character', media: 'image' }, { media: 'greenScreen' }],
    ['素材', { type: 'character' }, { voice: 'audio-1.mp3' }],
    ['動き', { type: 'image' }, { orbit: 'slow' }],
    ['動き', { type: 'image' }, { motion: 'float' }],
    ['動き', { type: 'video', loop: false }, { loop: true }],
    ['説明', { type: 'image' }, { info: { heading: 'りんご', text: '' } }],
  ])('%s: %j に %j', (name, part, patch) => {
    const before = { ...place, ...part };
    expect(changeSummary(withPart(before), withPart({ ...before, ...patch }))).toEqual([
      `部品の${name}（1 個）`,
    ]);
  });

  it('説明を 2 つの物に付けると、2 個と数える（ar360-tap-info.md の R10）', () => {
    const info = { heading: 'りんご', text: '' };
    const objects = editConfig.objects.map((o, i) => (i < 2 ? { ...o, info } : o));
    expect(changeSummary(editConfig, { ...editConfig, objects })).toEqual(['物の説明（2 個）']);
  });

  it('説明を 2 つの部品に付けると、2 個と数える（part-tap-info.md の R11）', () => {
    const [a, b] = [0, 3].map((x) => ({ type: 'image', ...place, x }));
    const info = { heading: 'りんご', text: '' };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    expect(changeSummary(parts({ ...a }, { ...b }), parts({ ...a, info }, { ...b, info }))).toEqual(
      ['部品の説明（2 個）'],
    );
  });

  it('画像に重ねた動画とナレーションの、使われない置き場所は数えない', () => {
    const moved = { x: 1, y: 1, z: 1, size: 1, tilt: 90 };
    const video = { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...place };
    expect(changeSummary(withPart(video), withPart({ ...video, ...moved }))).toEqual([]);
    const free = { ...video, fitImage: false };
    expect(changeSummary(withPart(free), withPart({ ...free, x: 1 }))).toEqual([
      '部品の場所（1 個）',
    ]);
    const narration = { type: 'narration', file: 'audio-1.mp3', ...place };
    expect(
      changeSummary(withPart(narration), withPart({ ...narration, ...moved, appear: 'pop' })),
    ).toEqual([]);
  });

  it('部品の場所の入れ替えと文の入れ替えのように、結果から見分けられないときは「部品の設定」と出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const [a, b] = ['A', 'B'].map((text, i) => ({
      ...place,
      type: 'text',
      text,
      color: '#FFFFFF',
      x: i * 3,
    })) as [object, object];
    expect(changeSummary(parts(a, b), parts({ ...a, x: 3 }, { ...b, x: 0 }))).toEqual([
      '部品の設定（2 個）',
    ]);
    expect(changeSummary(parts(a, b), parts({ ...b, x: 0 }, { ...a, x: 3 }))).toEqual([
      '部品の設定（2 個）',
    ]);
    // A をやめて B を動かし、C を足したのか、A と B を書き換えたのか
    expect(changeSummary(parts(a, b), parts({ ...b, x: 1 }, { ...b, text: 'C' }))).toEqual([
      '部品の設定（2 個）',
    ]);
  });

  it('同じ形 4 つを、書く順番を 1 つずらして大きくしても、「場所」が変わったとは出さない', () => {
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    const corners = [
      { x: -1, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: -1 },
      { x: -1, y: -1 },
    ].map((at) => ({ ...star, ...at }));
    const parts = (list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const big = corners.map((part) => ({ ...part, size: 0.8 }));
    expect(changeSummary(parts(corners), parts(big))).toEqual(['部品の大きさ（4 個）']);
    const [first, ...rest] = big as [object, ...object[]];
    expect(changeSummary(parts(corners), parts([...rest, first]))).toEqual([
      '部品の大きさ（4 個）',
    ]);
  });

  it('かざす画像を PC の画面に出すかを変えると「かざす画像」と出し、false と省略は同じとみなす', () => {
    const target = (showOnPc?: boolean): ImageTrackingConfig => ({
      ...itConfig,
      target: showOnPc === undefined ? { file: 'image-1.jpg' } : { file: 'image-1.jpg', showOnPc },
    });
    expect(changeSummary(target(), target(true))).toEqual(['かざす画像']);
    expect(changeSummary(target(true), target(false))).toEqual(['かざす画像']);
    expect(changeSummary(target(), target(false))).toEqual([]);
    expect(changeSummary(target(false), target())).toEqual([]);
  });

  it('自動で見回す設定をやめると「自動で見回す」と出す（ar360-auto-look.md の R8）', () => {
    expect(changeSummary(features({ autoLook: true }), features({ autoLook: false }))).toEqual([
      '自動で見回す',
    ]);
  });

  it('手に取って見る設定を変えると「手に取って見る」と出し、false と省略は同じとみなす（part-pick-up.md の R12）', () => {
    const make = (pickUp?: boolean): ImageTrackingConfig => ({
      ...itConfig,
      features: { ...itConfig.features, ...(pickUp === undefined ? {} : { pickUp }) },
    });
    expect(changeSummary(make(), make(true))).toEqual(['手に取って見る']);
    expect(changeSummary(make(true), make(false))).toEqual(['手に取って見る']);
    expect(changeSummary(make(), make(false))).toEqual([]);
  });

  it('先頭の部品を別の種類にしても、後ろの部品は細かく出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = (value: string, x: number) => ({
      ...place,
      type: 'text',
      text: value,
      color: '#FFFFFF',
      x,
    });
    expect(
      changeSummary(
        parts(text('A', -3), text('B', 0), text('C', 3)),
        parts({ ...card, x: -3 }, { ...text('B', 0), color: '#FF0000' }, text('C', 3)),
      ),
    ).toEqual(['部品の種類（1 個）', '部品の色（1 個）']);
  });

  it('同じ種類の部品が多く、書く順番がずれていても、変えた項目だけを出す', () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({
      ...card,
      heading: `見出し ${i}`,
      text: `文 ${i}`,
      x: i * 3,
    }));
    const [first, ...rest] = cards.map((part) => ({ ...part, size: 0.8 })) as [object, ...object[]];
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false, x: 60 };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    expect(
      changeSummary(parts(...cards, star), parts(...rest, first, { ...star, color: '#FF0000' })),
    ).toEqual(['部品の色（1 個）', '部品の大きさ（12 個）']);
  });

  it('同じ形をまとめて動かし、1 つだけ色も変えたときのように、どう組んでも数が同じなら細かく出す', () => {
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    const parts = (list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const row = [0, 3, 6, 9].map((x) => ({ ...star, x }));
    const moved = row.map((part, i) => ({ ...part, y: 5, ...(i === 1 && { color: '#FF0000' }) }));
    expect(changeSummary(parts(row), parts(moved))).toEqual([
      '部品の色（1 個）',
      '部品の場所（4 個）',
    ]);
  });

  it('同じ形を先頭に足して元の形を動かしただけなら、「部品の順番」は出さない', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF' };
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    const far = { ...text, text: 'い', x: 5 };
    expect(
      changeSummary(
        parts(text, far, { ...star, x: 2 }),
        parts({ ...star, x: 0.1 }, text, far, { ...star, x: 3 }),
      ),
    ).toEqual(['部品の数（3 個 → 4 個）', 'ほかの部品の設定（1 個）']);
  });

  it('足した部品と元の部品を見分けられないときは、「部品の順番」を出さない', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF' };
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    expect(
      changeSummary(
        parts(text, { ...star, x: 2 }),
        parts({ ...star, x: 0.1 }, text, { ...star, x: 3 }),
      ),
    ).toEqual(['部品の数（2 個 → 3 個）', 'ほかの部品の設定（1 個）']);
    expect(
      changeSummary(
        parts({ ...text, color: '#FF0000' }, { ...text, text: 'い' }),
        parts({ ...text, text: 'い', x: 0.3 }, text, text),
      ),
    ).toEqual(['部品の数（2 個 → 3 個）', 'ほかの部品の設定（2 個）']);
    // 種類が変わった部品があって、数は同じとき
    expect(
      changeSummary(
        parts(text, { ...star, x: 2 }, { ...card, x: 5 }),
        parts({ ...star, x: 0.1 }, text, { ...star, x: 3 }),
      ),
    ).toEqual(['部品の種類（1 個）', '部品の場所（1 個）']);
  });

  it('対応を決められない部品と、確かな部品の前後が入れ替わったときも、「部品の順番」を出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF' };
    const link = (label: string, x: number) => ({
      ...place,
      type: 'link',
      label,
      url: 'https://example.com',
      x,
    });
    expect(
      changeSummary(
        parts(text, link('左', -0.2), link('右', 0.2)),
        parts(link('右', -0.2), link('左', 0.2), text),
      ),
    ).toEqual(['部品の設定（2 個）', '部品の順番']);
    // 前後が入れ替わらなければ出さない
    expect(
      changeSummary(
        parts(text, link('左', -0.2), link('右', 0.2)),
        parts(text, link('右', -0.2), link('左', 0.2)),
      ),
    ).toEqual(['部品の設定（2 個）']);
  });

  it('対応を決められない部品があっても、対応の確かな部品は細かく出し、「部品の順番」も出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF' };
    const [left, right] = [
      { ...place, type: 'link', label: '左', url: 'https://example.com', x: 5 },
      { ...place, type: 'link', label: '右', url: 'https://example.com', x: 9 },
    ];
    const red = { color: '#FF0000' };
    expect(
      changeSummary(
        parts(text, card, left, right),
        parts({ ...card, ...red }, { ...text, ...red }, { ...right, x: 5 }, { ...left, x: 9 }),
      ),
    ).toEqual(['部品の色（2 個）', '部品の設定（2 個）', '部品の順番']);
  });

  it('同じ形が 2 つあって並びがずれても、大きさだけを変えたなら「場所」は出さない', () => {
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF', y: 3 };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const [left, right] = [
      { ...star, x: -2 },
      { ...star, x: 2 },
    ];
    expect(
      changeSummary(
        parts(text, left, right),
        parts({ ...left, size: 0.8 }, { ...right, size: 0.8 }, card),
      ),
    ).toEqual(['部品の種類（1 個）', '部品の大きさ（2 個）']);
  });

  it('書く順番が変わっても、中身が同じ部品どうしを比べる', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const [a, b, c] = ['A', 'B', 'C'].map((name, i) => ({
      ...card,
      heading: name,
      text: `${name} の文`,
      x: i * 3,
    })) as [object, object, object];
    // 場所を入れ替えて、書く順番も新しい場所の順に直した
    expect(changeSummary(parts(a, b), parts({ ...b, x: 0 }, { ...a, x: 3 }))).toEqual([
      '部品の場所（2 個）',
    ]);
    // A をやめて B と C を詰め、最後に新しいカードを足した
    const added = { ...card, heading: '新', text: '新しい文', x: 6 };
    expect(changeSummary(parts(a, b, c), parts({ ...b, x: 0 }, { ...c, x: 3 }, added))).toEqual([
      '部品の文（1 個）',
      '部品の場所（3 個）',
    ]);
  });

  it('1 つを別の種類にしたり大きく直したりしても、ほかの部品との対応が確かなら細かく出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', color: '#FFFFFF' };
    const [a, b] = [
      { ...text, text: 'A', x: -2 },
      { ...text, text: 'B', x: 2 },
    ];
    expect(
      changeSummary(parts(a, b), parts({ ...a, color: '#FF0000' }, { ...card, x: 2 })),
    ).toEqual(['部品の種類（1 個）', '部品の色（1 個）']);
    const [left, right] = [
      { ...card, heading: 'A', text: 'A の文', x: -2 },
      { ...card, heading: 'B', text: 'B の文', x: 2 },
    ];
    const rewritten = { ...left, heading: '新', text: '新しい文', color: '#00FF00', delay: 1 };
    expect(
      changeSummary(
        parts(left, right),
        parts({ ...rewritten, textColor: '#123456' }, { ...right, color: '#00FF00' }),
      ),
    ).toEqual(['部品の色（2 個）', '部品の文（1 個）', '部品の出し方（1 個）']);
  });

  it('同じ形を逆の順に書いて大きさを変えても、「場所」が変わったとは出さない', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const star = { ...place, type: 'shape', shape: 'star', color: '#FFFFFF', spin: false };
    expect(
      changeSummary(
        parts({ ...star, x: -2 }, { ...star, x: 2 }),
        parts({ ...star, x: 2, size: 0.8 }, { ...star, x: -2, size: 0.8 }),
      ),
    ).toEqual(['部品の大きさ（2 個）']);
  });

  it('対応を決められない部品があっても、数が変わっても、確かに入れ替わった「部品の順番」は出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const text = { ...place, type: 'text', text: 'あ', color: '#FFFFFF' };
    const [a, b] = [
      { ...card, text: 'A の文', x: 3 },
      { ...card, text: 'B の文', x: 6 },
    ];
    const front = { ...text, text: 'い' };
    expect(
      changeSummary(parts(text, front, a, b), parts(front, text, { ...b, x: 3 }, { ...a, x: 6 })),
    ).toEqual(['部品の設定（2 個）', '部品の順番']);
    const shape = { ...place, type: 'shape', shape: 'box', color: '#FFFFFF', spin: false, x: 9 };
    expect(
      changeSummary(parts(text, card), parts(card, { ...text, color: '#FF0000' }, shape)),
    ).toEqual(['部品の数（2 個 → 3 個）', 'ほかの部品の設定（1 個）', '部品の順番']);
  });

  it('場所を入れ替えて、ほかの項目も一緒に変えたら、変えた項目だけを出す', () => {
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    const [a, b] = [
      { ...card, heading: 'A', text: 'A の文', x: -2 },
      { ...card, heading: 'B', text: 'B の文', x: 2 },
    ];
    expect(
      changeSummary(parts(a, b), parts({ ...a, x: 2, delay: 1 }, { ...b, x: -2, delay: 1 })),
    ).toEqual(['部品の場所（2 個）', '部品の出し方（2 個）']);
  });

  it('3D の形の傾きは、見た目に出ないので数えない', () => {
    const shape = { type: 'shape', shape: 'box', color: '#FFFFFF', spin: false, ...place };
    expect(changeSummary(withPart(shape), withPart({ ...shape, tilt: 90 }))).toEqual([]);
  });

  it('部品を 1 つ入れ替えたら、ずれただけの部品は数えない', () => {
    const video = { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...place };
    const text = { type: 'text', text: 'あ', color: '#FFFFFF', ...place };
    const shape = { type: 'shape', shape: 'box', color: '#FFFFFF', spin: false, ...place };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    expect(changeSummary(parts(video, text, shape), parts(text, shape, card))).toEqual([
      '部品の種類（1 個）',
    ]);
    // 同じ種類どうしを先に組にする
    expect(
      changeSummary(parts(video, text, shape), parts({ ...text, text: 'い' }, shape, card)),
    ).toEqual(['部品の種類（1 個）', '部品の文（1 個）']);
  });

  it('2 つの部品の場所を入れ替えたら、種類ではなく場所が変わったと出す', () => {
    const near = { x: 0, y: 0.8, z: 0, size: 0.5, tilt: 0, appear: 'fade' };
    const far = { x: 0.5, y: -0.8, z: 0.2, size: 1, tilt: 90, appear: 'pop' };
    const image = { type: 'image', file: 'image-1.jpg' };
    const slides = { type: 'slides', files: ['image-1.jpg', 'image-2.jpg'] };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    expect(
      changeSummary(
        parts({ ...image, ...near }, { ...slides, ...far }),
        parts({ ...image, ...far }, { ...slides, ...near }),
      ),
    ).toEqual([
      '部品の場所（2 個）',
      '部品の大きさ（2 個）',
      '部品の向き（2 個）',
      '部品の出し方（2 個）',
    ]);
  });

  it('同じ奥行きの部品の順番が入れ替わったら、重なり方が変わるので「部品の順番」と出す', () => {
    const text = { type: 'text', text: 'あ', color: '#FFFFFF', ...place };
    const video = { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...place };
    const narration = { type: 'narration', file: 'audio-1.mp3', ...place };
    const parts = (...list: object[]) => ({ ...itConfig, parts: list }) as ImageTrackingConfig;
    expect(changeSummary(parts(text, card), parts(card, text))).toEqual(['部品の順番']);
    // 画像に重ねた動画は、順番に関わらずいちばん後ろに描かれる
    expect(changeSummary(parts(video, text), parts(text, video))).toEqual([]);
    expect(changeSummary(parts(text, card), parts(card, text, narration))).toEqual([
      '部品の数（2 個 → 3 個）',
      '部品の順番',
    ]);
    expect(changeSummary(parts(card, text), parts(text, card, text))).toEqual([
      '部品の数（2 個 → 3 個）',
    ]);
    // 奥行きが違えば手前のものが前に出たまま。声は画面に出ない
    const front = { ...text, z: 0.5 };
    expect(changeSummary(parts(front, card), parts(card, front))).toEqual([]);
    expect(changeSummary(parts(narration, card), parts(card, narration))).toEqual([]);
    // 離れていて重ならない。周りを回るものは、離れていても重なることがある
    const small = { ...text, size: 0.3 };
    for (const [far, order] of [
      [{ y: 1.2 }, []],
      [{ x: 1.2 }, []],
      [{ y: 0.5 }, ['部品の順番']],
      [{ x: 0.3 }, []],
      [{ x: 0.2 }, ['部品の順番']],
      [{ y: 1.2, orbit: 'slow' }, ['部品の順番']],
    ] as const) {
      const other = { ...small, text: 'い', ...far };
      expect(changeSummary(parts(small, other), parts(other, small))).toEqual(order);
      expect(changeSummary(parts(other, small), parts(small, other))).toEqual(order);
    }
  });

  it('部品の種類が変わったら、ほかの項目は並べない', () => {
    const text = { type: 'text', text: 'あ', color: '#FFFFFF', ...place };
    expect(changeSummary(withPart(card), withPart(text))).toEqual(['部品の種類（1 個）']);
  });

  it('押したときの演出の「なし」を書き足しただけなら、変わったと数えない', () => {
    const tap = (value: object) => ({
      ...itConfig,
      features: { ...itConfig.features, tap: value },
    });
    expect(changeSummary(itConfig, tap({ type: 'none' }) as ArConfig)).toEqual([]);
    const stars = tap({ type: 'sparkle', colors: ['#FFFFFF'] }) as ArConfig;
    expect(changeSummary(itConfig, stars)).toEqual(['押したときの演出']);
  });

  it('部品の数・待ち時間 0 の書き足し・かざす画像・花火・音', () => {
    const before = withPart(card);
    expect(changeSummary(before, { ...before, parts: [card, card] })).toEqual([
      '部品の数（1 個 → 2 個）',
    ]);
    expect(changeSummary(before, withPart({ ...card, delay: 0, afterVideo: false }))).toEqual([]);
    expect(changeSummary(before, { ...before, target: { file: 'image-9.jpg' } })).toEqual([
      'かざす画像',
    ]);
    expect(
      changeSummary(before, {
        ...before,
        features: { ...before.features, fireworks: !before.features.fireworks },
      }),
    ).toEqual(['花火']);
  });
});

describe('changeSummary（種類の切り替え）', () => {
  it('AR の種類が変わったら、それだけを出す', () => {
    expect(changeSummary(base, itConfig)).toEqual(['AR の種類']);
    expect(changeSummary(itConfig as ArConfig, base)).toEqual(['AR の種類']);
  });

  it('画像トラッキングの見つけたときの光を出し、「なし」と省略の違いは数えない（image-tracking-found-light.md の R9）', () => {
    const withLight = (foundLight: FoundLight) => ({
      ...itConfig,
      features: { ...itConfig.features, foundLight },
    });
    expect(changeSummary(itConfig, withLight('sweep'))).toEqual(['見つけたときの光']);
    expect(changeSummary(itConfig, withLight('none'))).toEqual([]);
  });
});
