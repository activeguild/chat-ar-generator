import QRCode from 'qrcode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSize, square, stubCanvas } from '../../../test/canvas';
import { createPoster, type LoadedPicture, type Poster } from './printPoster';
import { parsePublicUrl } from './printQr';
import { readableUrl } from './readableUrl';
import { createSnsPost } from './snsPost';
import { createSnsStory } from './snsStory';
import { createWideScreen } from './wideScreen';

afterEach(() => {
  vi.restoreAllMocks();
});

/** 入力欄に入れた URL を、画像に渡る形（% の形）にする */
function published(input: string): string {
  const parsed = parsePublicUrl(input);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.url;
}

describe('readableUrl（R1・R2）', () => {
  it.each([
    'https://example.com/秋祭り/',
    'https://example.com/ar/',
    'https://example.com/カフェ/だがし屋/?店=渋谷#地図',
    'https://example.com/スーパー・ヶ丘/佐々木/吉野家/いすゞ/熙龠/亜腕/',
  ])('入れた文字のまま書く（%s）', (input) => {
    expect(readableUrl(published(input))).toBe(input);
  });

  it.each([
    ['半角の記号・空白', '%E7%A7%8B%20%2F/?q=%25', '秋%20%2F/?q=%25'],
    ['小文字の % の形', '%e7%a7%8b/', '秋/'],
    ['UTF-8 でない文字', '%82%A0/%E7%A7%8B/', '%82%A0/秋/'],
    ['途中で切れた文字', '%E7%A7/', '%E7%A7/'],
    ['全角の空白', '%E7%A7%8B%E3%80%80%E7%A5%AD/%E7%A7%8B/', '%E7%A7%8B%E3%80%80%E7%A5%AD/秋/'],
    ['ゼロ幅の空白', '%E7%A7%8B%E2%80%8B/', '%E7%A7%8B%E2%80%8B/'],
    ['先頭の BOM', '%EF%BB%BF%E7%A7%8B/', '%EF%BB%BF%E7%A7%8B/'],
    ['文字の向きを変える制御文字', '%E2%80%AE%E7%A7%8B/', '%E2%80%AE%E7%A7%8B/'],
    ['分かれた濁点', '%E3%81%8B%E3%82%99/', '%E3%81%8B%E3%82%99/'],
    ['前の半角の文字に付く、分かれた記号', 'cafe%CC%81/', 'cafe%CC%81/'],
    [
      '全角の英数字と記号',
      '%EF%BC%A1%EF%BC%B2%E4%BD%93%E9%A8%93/',
      '%EF%BC%A1%EF%BC%B2%E4%BD%93%E9%A8%93/',
    ],
    ['半角のカタカナ', '%EF%BD%B1%EF%BD%B0/', '%EF%BD%B1%EF%BD%B0/'],
    ['半角と似た記号', '2026%E2%80%9327/', '2026%E2%80%9327/'],
    ['合わさらない濁点', '%E3%81%82%E3%82%99/', '%E3%81%82%E3%82%99/'],
    ['点字の空白', '%E7%A7%8B%E2%A0%80%E5%86%AC/', '%E7%A7%8B%E2%A0%80%E5%86%AC/'],
    ['右から左に書く文字', '%D9%85%D8%B1/2026/', '%D9%85%D8%B1/2026/'],
    ['漢字に見える部首', '%E2%BC%80/', '%E2%BC%80/'],
    ['似た字のある漢字', '%E5%B1%B1%EF%A8%91/%E3%80%87/', '%E5%B1%B1%EF%A8%91/%E3%80%87/'],
    ['「高」に似た「髙」', '%E9%AB%99%E6%A9%8B/', '%E9%AB%99%E6%A9%8B/'],
    ['「吉」に似た「𠮷」', '%F0%A0%AE%B7%E9%87%8E/', '%F0%A0%AE%B7%E9%87%8E/'],
    ['「ゞ」に似た「ヾ」', '%E3%83%9F%E3%82%B9%E3%83%BE/', '%E3%83%9F%E3%82%B9%E3%83%BE/'],
    ['半角の後の「ー」「・」', '2026%E3%83%BC27/A%E3%83%BBB/', '2026%E3%83%BC27/A%E3%83%BBB/'],
    ['かなの後の「ー」「・」', 'AR%E3%83%AB%E3%83%BC%E3%83%BB1/', 'ARルー・1/'],
    ['絵文字', '%F0%9F%8E%AA/', '%F0%9F%8E%AA/'],
  ])('かな・カタカナ・漢字だけを元に戻す（%s）', (_, path, expected) => {
    expect(readableUrl(`https://example.com/${path}`)).toBe(`https://example.com/${expected}`);
  });

  it.each([
    'https://example.com/%E7%A7%8B%20%2F/?q=%25',
    'https://example.com/%E3%81%8B%E3%82%99/',
    'https://example.com/%E7%A7%8B%E3%80%80/%E7%A5%AD/',
    'https://example.com/%82%A0/%E3%81%8C/',
    'https://example.com/cafe%CC%81/',
  ])('書いた形を打つと、同じ URL になる（%s）', (url) => {
    // キーボードで打った文字は、濁点が合わさった形（NFC）になる
    expect(new URL(readableUrl(url).normalize('NFC')).href).toBe(url);
  });
});

const poster: Poster = {
  heading: 'みんなの宝探し',
  message: '会場は中央公園',
  url: 'https://example.com/ar/',
  color: '#e52e2e',
  textColor: '#fffbe6',
};
const scene: LoadedPicture = {
  kind: 'scene',
  image: { width: 4096, height: 2048 } as HTMLImageElement,
};

const target: LoadedPicture = {
  kind: 'target',
  image: { width: 1200, height: 900 } as HTMLImageElement,
};

const KINDS: [
  name: string,
  make: (post: Poster, picture: LoadedPicture | null) => string,
  height: number,
][] = [
  ['ポスター', createPoster, 3508],
  ['SNS の画像', createSnsPost, 1350],
  ['ストーリーズの画像', createSnsStory, 1550],
  ['横長の画像', createWideScreen, 1080],
];
const PICTURES = { 絵なし: null, 景色: scene, かざす画像: target };
const PAPERS = KINDS.flatMap(([name, make, height]) =>
  Object.entries(PICTURES).map(([kind, picture]): [string, (post: Poster) => string, number] => [
    `${name}・${kind}`,
    (post) => make(post, picture),
    height,
  ]),
);

const START = 'https://example.com/';
const long = (unit: string) => {
  const count = Math.floor((300 - START.length) / encodeURI(unit).length);
  return published(START + unit.repeat(count));
};
const LONGEST: [name: string, url: string][] = [
  ['幅の広い半角', long('W')],
  ['日本語', long('秋')],
  ['% の形のまま残る文字', `${START}${'%82%A0'.repeat(46)}`],
];

describe.each(PAPERS)('%s に書く URL', (_name, make, height) => {
  it('日本語を元の文字で書く（R1）', () => {
    const { texts } = stubCanvas();
    make({ ...poster, url: published('https://example.com/秋祭り/') });
    const written = texts().map((t) => t.text);
    expect(written.join('')).toContain('https://example.com/秋祭り/');
    expect(written.join('')).not.toContain('%');
  });

  it.each(LONGEST)('いちばん長くても、全部の文字が場所に収まる（R4・%s）', (_kind, url) => {
    expect(url.length).toBeGreaterThan(290);
    for (const message of ['', '案'.repeat(60)]) {
      const { texts } = stubCanvas();
      make({ ...poster, message, url });
      const all = texts();
      const first = all.findIndex((t) => t.text.startsWith('https:'));
      const lines = all.slice(first);
      expect(lines.map((t) => t.text).join('')).toBe(readableUrl(url));
      let bottom = (all[first - 1]?.y ?? 0) + fontSize(all[first - 1]?.font ?? '') / 2;
      const center = lines[0]?.x ?? 0;
      // 右に置く紙は、QR コードと紙の端の間に収まる
      const half = { 1240: 1040, 1690: 590, 720: 320, 1560: 310 }[center] ?? 0;
      for (const { text, font, y } of lines) {
        const size = fontSize(font);
        expect(square(text, size) / 2).toBeLessThanOrEqual(half);
        expect(y - size / 2).toBeGreaterThanOrEqual(bottom);
        bottom = y + size / 2;
      }
      expect(bottom).toBeLessThan(height - 20);
    }
  });
});

it.each(PAPERS)('QR コードの中身は % の形のまま（R3・%s）', (_, make) => {
  const { rects } = stubCanvas();
  const url = published('https://example.com/秋祭り/');
  make({ ...poster, url });
  // 色の地に続く黒い四角が、QR コードの黒いマス
  const black = rects().filter((r) => r.fill === '#000000');
  const cell = black[0]?.box[2] ?? 1;
  const [left, top] = [0, 1].map((axis) => Math.min(...black.map((r) => r.box[axis] ?? 0)));
  const drawn = black.map(({ box: [x = 0, y = 0] }) => [
    (x - (left ?? 0)) / cell,
    (y - (top ?? 0)) / cell,
  ]);
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const dark = [...data].flatMap((on, i) => (on ? [[i % size, Math.floor(i / size)]] : []));
  expect(drawn).toEqual(dark);
});

it.each([
  ['SNS の画像', createSnsPost, 16, 5],
  ['ストーリーズの画像', createSnsStory, 16, 5],
  ['横長の画像', createWideScreen, 16, 5],
] as const)(
  'いままで場所に収まっていた長い URL は、小さくしない（R4・%s）',
  (_, make, size, lines) => {
    const { g, texts } = stubCanvas();
    // 半角の小文字は、文字の大きさの 6 割ほどの幅
    g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * 0.6 });
    make({ ...poster, url: long('a') }, scene);
    const written = texts().filter((t) => /^(https:|a)/.test(t.text));
    expect(written.map((t) => t.text).join('')).toBe(long('a'));
    expect(written.map((t) => fontSize(t.font))).toEqual(Array(lines).fill(size));
  },
);

it('長い語の続く URL が、下限より大きな文字で収まるなら、小さくしない（R4）', () => {
  const { g, texts } = stubCanvas();
  g.measureText = (text: string) => ({ width: square(text, fontSize(g.font)) * 0.55 });
  const url = `${START}${'mztqcbiatunrejnhzyhdkvwyal/'.repeat(8)}`;
  createSnsPost({ ...poster, url }, scene);
  const written = texts().slice(-4);
  expect(written.map((t) => t.text).join('')).toBe(url);
  expect(written.map((t) => fontSize(t.font))).toEqual([18, 18, 18, 18]);
});
