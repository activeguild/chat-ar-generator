import { beforeEach, describe, expect, it } from 'vitest';
import { startLpCompare } from '../../../runtime/lp-compare.js';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { pageTexts } from '../publish/pageTexts';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { checkImages, imageFiles } from './images';
import { renderAr360Page } from './page';

type Compare = Extract<LpBlock, { type: 'compare' }>;
const compare = (patch: object = {}) =>
  ({
    type: 'compare',
    before: 'image-1.jpg',
    beforeLabel: '昔',
    after: 'image-2.png',
    afterLabel: '今',
    shape: 'wide',
    caption: '駅前通り',
    ...patch,
  }) as Compare;
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('見比べる写真の設定（lp-compare.md の R1）', () => {
  it.each([
    ['いちばん短い文', { beforeLabel: '', afterLabel: '', caption: '' }],
    [
      'いちばん長い文',
      { beforeLabel: 'あ'.repeat(10), afterLabel: 'い'.repeat(10), caption: 'う'.repeat(40) },
    ],
    ['正方形', { shape: 'square' }],
    ['縦長で、同じ画像を 2 回', { shape: 'tall', after: 'image-1.jpg' }],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, patch) => {
    const ar = withBlocks(editConfig, compare(patch), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const it = withBlocks(itConfig, compare(patch), start);
    expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
  });

  it.each([
    [{ beforeLabel: 'あ'.repeat(11) }, 'beforeLabel: 10 文字以下にしてください'],
    [{ afterLabel: 'あ'.repeat(11) }, 'afterLabel: 10 文字以下にしてください'],
    [{ caption: 'あ'.repeat(41) }, 'caption: 40 文字以下にしてください'],
    [{ caption: undefined }, 'caption: 必須です'],
    [{ before: '' }, 'before: '],
    [{ after: '../secret.png' }, 'after: '],
    [{ shape: 'round' }, 'shape: '],
  ])('範囲の外（%o）は、どちらでも断る', (patch, error) => {
    for (const result of [
      parseAr360Config(withBlocks(editConfig, compare(patch), start)),
      parseImageTrackingConfig(withBlocks(itConfig, compare(patch), start)),
    ]) {
      const errors = result.ok ? [] : result.errors;
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(`lp.blocks.0.${error}`);
    }
  });

  it('書き出すフォルダに 2 枚を入れ、アップロードされていない・大きすぎる写真は断る', () => {
    const config = withBlocks(editConfig, compare(), start);
    expect(imageFiles(config)).toEqual(expect.arrayContaining(['image-1.jpg', 'image-2.png']));
    const big = { file: 'image-2.png', width: 4097, height: 10, bytes: 1000 };
    expect(checkImages(config, [big])).toEqual(
      expect.arrayContaining([
        'LP の画像 image-1.jpg はアップロードされていません',
        expect.stringContaining('LP の画像 image-2.png は 5 MB 以下・4096×4096 画素以下'),
      ]),
    );
  });
});

describe('見比べる写真のページ（lp-compare.md の R1・R2・R4）', () => {
  const figures = (...blocks: LpBlock[]) =>
    [
      renderAr360Page(withBlocks(editConfig, ...blocks)),
      renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
    ].map(
      (html) =>
        new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.intro > #go + figure.lp-compare') as HTMLElement,
    );

  it('左の写真を先に、2 枚と名前・説明を出し、境目を動かすスライダーを置く', () => {
    for (const figure of figures(start, compare())) {
      expect(figure.classList).toContain('lp-compare-wide');
      const images = [...figure.querySelectorAll('img')];
      expect(images.map((img) => [img.getAttribute('src'), img.alt])).toEqual([
        ['./image-1.jpg', '昔'],
        ['./image-2.png', '今'],
      ]);
      // 名前は画像の代わりの文で読まれるので、2 回読ませない
      const labels = [...figure.querySelectorAll('b')];
      expect(labels.map((b) => [b.textContent, b.getAttribute('aria-hidden')])).toEqual([
        ['昔', 'true'],
        ['今', 'true'],
      ]);
      const range = figure.querySelector('input') as HTMLInputElement;
      expect([range.type, range.min, range.max, range.getAttribute('step'), range.value]).toEqual([
        'range',
        '0',
        '100',
        null,
        '50',
      ]);
      // 再読み込みのとき、ブラウザが前の値を戻すと、見えている境目とずれる
      expect(range.getAttribute('autocomplete')).toBe('off');
      expect(range.getAttribute('aria-label')).toBe('写真の境目');
      expect(range.getAttribute('aria-valuetext')).toBe('左の写真が 50% 見えています');
      expect(figure.querySelector('figcaption')?.textContent).toBe('駅前通り');
    }
  });

  it('空白だけの名前・説明は出さず、写真は左右で呼ぶ', () => {
    for (const figure of figures(
      start,
      compare({ beforeLabel: ' ', afterLabel: '', caption: '　', shape: 'tall' }),
    )) {
      expect(figure.classList).toContain('lp-compare-tall');
      expect(figure.querySelector('b, figcaption')).toBeNull();
      expect([...figure.querySelectorAll('img')].map((img) => img.alt)).toEqual([
        '左の写真',
        '右の写真',
      ]);
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<i>"1"</i>';
    for (const figure of figures(
      start,
      compare({ beforeLabel: tag, afterLabel: tag, caption: tag }),
    )) {
      expect(figure.querySelector('b i, figcaption i')).toBeNull();
      expect([...figure.querySelectorAll('b')].map((b) => b.textContent)).toEqual([tag, tag]);
      expect(figure.querySelector('img')?.alt).toBe(tag);
      expect(figure.querySelector('figcaption')?.textContent).toBe(tag);
    }
  });
});

describe('境目を動かす（lp-compare.md の R3・R4）', () => {
  const frame = () => document.querySelector('.lp-compare-frame') as HTMLElement;
  const range = () => document.querySelector('.lp-compare input') as HTMLInputElement;
  const at = () => frame().style.getPropertyValue('--at');

  beforeEach(() => {
    const html = renderAr360Page(withBlocks(editConfig, start, compare()));
    const intro = new DOMParser().parseFromString(html, 'text/html').querySelector('.intro');
    document.body.replaceChildren(intro as Element);
    // 画面の左から 20px、幅 200px の枠
    frame().getBoundingClientRect = () => new DOMRect(20, 100, 200, 150);
    frame().setPointerCapture = () => {};
    startLpCompare();
  });

  const send = (
    type: string,
    x: number,
    y = 0,
    init: { button?: number } & Partial<PointerEventInit> = {},
  ) => {
    const { button = 0, ...pointer } = init;
    const event = new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true });
    Object.assign(event, { pointerId: 1, isPrimary: true, pointerType: 'touch', ...pointer });
    frame().dispatchEvent(event);
  };
  const mouse = { pointerType: 'mouse' };

  it('始めは真ん中のまま、何も書き換えない', () => {
    expect(at()).toBe('');
    expect(range().value).toBe('50');
  });

  it('マウスでは押した所へすぐ動き、押している間は付いてくる。離すと、そこに残る', () => {
    send('pointermove', 60, 0, mouse);
    expect(at()).toBe('');
    send('pointerdown', 70, 0, mouse);
    expect(at()).toBe('25%');
    send('pointermove', 171, 0, mouse);
    expect(at()).toBe('75.5%');
    expect(range().value).toBe('75.5');
    expect(range().getAttribute('aria-valuetext')).toBe('左の写真が 76% 見えています');
    send('pointerup', 171, 0, mouse);
    send('pointermove', 60, 0, mouse);
    expect(at()).toBe('75.5%');
  });

  it('マウスの右ボタンでは動かさない', () => {
    send('pointerdown', 70, 0, { ...mouse, button: 2 });
    send('pointermove', 171, 0, { ...mouse, button: 2 });
    expect(at()).toBe('');
  });

  it('枠の外までなぞっても、端で止まる', () => {
    send('pointerdown', 70, 0, mouse);
    send('pointermove', 0, 0, mouse);
    expect(at()).toBe('0%');
    send('pointermove', 999, 0, mouse);
    expect(at()).toBe('100%');
  });

  it('指では、横に動き出してから付いてくる', () => {
    send('pointerdown', 120, 50);
    send('pointermove', 117, 50);
    expect(at()).toBe('');
    send('pointermove', 116, 50);
    expect(at()).toBe('48%');
    send('pointermove', 70, 90);
    expect(at()).toBe('25%');
  });

  it('指を縦に動かしたときは、境目を動かさない（ブラウザがスクロールに使うと知らせが途切れる）', () => {
    send('pointerdown', 70, 50);
    send('pointermove', 76, 58);
    send('pointercancel', 76, 58);
    send('pointermove', 170, 58);
    expect(at()).toBe('');
  });

  it('横にぶれて動き出した後でも、ブラウザがスクロールに使ったら、押す前の境目に戻す', () => {
    send('pointerdown', 170, 50);
    send('pointermove', 164, 48);
    expect(at()).toBe('72%');
    send('pointercancel', 164, 40);
    expect(at()).toBe('50%');
    expect(range().value).toBe('50');
    expect(range().getAttribute('aria-valuetext')).toBe('左の写真が 50% 見えています');
  });

  it('はっきり横になぞった後に中断されたら（2 本目の指で拡大するなど）、動かした所に残す', () => {
    send('pointerdown', 120, 50);
    send('pointermove', 143, 50);
    send('pointercancel', 0, 0);
    expect(at()).toBe('50%');
    send('pointerdown', 120, 50);
    send('pointermove', 144, 50);
    send('pointercancel', 0, 0);
    expect(at()).toBe('62%');
  });

  it('出だしが縦にぶれても、横になぞれば付いてくる', () => {
    send('pointerdown', 170, 50);
    send('pointermove', 168, 45);
    expect(at()).toBe('');
    send('pointermove', 70, 45);
    expect(at()).toBe('25%');
  });

  it('縦に動かして離したときも、押したことにしない', () => {
    send('pointerdown', 70, 50);
    send('pointermove', 71, 60);
    send('pointerup', 71, 60);
    expect(at()).toBe('');
  });

  it('指で押しただけなら、そこへ動く', () => {
    send('pointerdown', 70, 50);
    expect(at()).toBe('');
    send('pointerup', 70, 50);
    expect(at()).toBe('25%');
  });

  it('2 本目の指では動かさない', () => {
    send('pointerdown', 70, 50, { isPrimary: false, pointerId: 2 });
    send('pointerup', 70, 50, { isPrimary: false, pointerId: 2 });
    expect(at()).toBe('');
    send('pointerdown', 70, 50);
    send('pointermove', 200, 50, { isPrimary: false, pointerId: 2 });
    expect(at()).toBe('');
  });

  const press = (key: string, init: object = {}) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
    range().dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('キーでは、いまの境目から 5% ずつ動き、端で止まる。Home・End で端まで動く', () => {
    expect(press('ArrowRight')).toBe(true);
    press('ArrowUp');
    expect([at(), range().value]).toEqual(['60%', '60']);
    press('ArrowLeft');
    press('ArrowDown');
    press('ArrowLeft');
    expect(at()).toBe('45%');
    press('Home');
    expect(at()).toBe('0%');
    press('ArrowLeft');
    expect(at()).toBe('0%');
    press('End');
    press('ArrowRight');
    expect([at(), range().getAttribute('aria-valuetext')]).toEqual([
      '100%',
      '左の写真が 100% 見えています',
    ]);
  });

  it.each([
    [216, 'End', '100%'],
    [216, 'ArrowRight', '100%'],
    [24, 'Home', '0%'],
    [24, 'ArrowLeft', '0%'],
    [174, 'ArrowRight', '82%'],
  ])('なぞって端数になった所（%s px）からも、%s で %s へ動く', (x, key, expected) => {
    send('pointerdown', x, 0, mouse);
    send('pointerup', x, 0, mouse);
    press(key);
    expect(at()).toBe(expected);
  });

  it('ほかのキー・ブラウザの操作（Alt + ← で戻るなど）は止めない', () => {
    expect([press('Tab'), press('ArrowLeft', { altKey: true })]).toEqual([false, false]);
    expect([press('ArrowLeft', { metaKey: true }), press('Home', { ctrlKey: true })]).toEqual([
      false,
      false,
    ]);
    expect(at()).toBe('');
  });

  it('読み上げソフトが動かした分も、境目に出す', () => {
    range().value = '60';
    range().dispatchEvent(new Event('input'));
    expect(at()).toBe('60%');
    expect(range().getAttribute('aria-valuetext')).toBe('左の写真が 60% 見えています');
  });
});

describe('見比べる写真の編集と、文の確かめ（lp-compare.md の R5・R7）', () => {
  const image = (file: string, width = 10) => ({ file, width, height: 10, bytes: 1 });
  const made = (before: string, after: string) =>
    compare({ before, after, beforeLabel: '前', afterLabel: '後', caption: '' });

  it('足したときは、LP に使える画像の新しい 2 枚で始まる。1 枚なら同じ画像を 2 回、無ければ作れない', () => {
    const [one, two, three] = [image('image-1.jpg'), image('image-2.png'), image('image-3.png')];
    expect(newBlock('compare', [one, two, three])).toEqual(made('image-2.png', 'image-3.png'));
    expect(newBlock('compare', [one])).toEqual(made('image-1.jpg', 'image-1.jpg'));
    expect(newBlock('compare', [image('image-1.jpg', 8192)])).toBeNull();
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, compare());
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に、名前と説明を出す', () => {
    const texts = pageTexts(withBlocks(editConfig, compare({ afterLabel: '〇〇年' }), start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('見比べる写真'));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['見比べる写真の左の名前', '昔', false],
      ['見比べる写真の右の名前', '〇〇年', true],
      ['見比べる写真の説明', '駅前通り', false],
    ]);
    const plain = compare({ beforeLabel: '', afterLabel: ' ', caption: '' });
    expect(JSON.stringify(pageTexts(withBlocks(editConfig, plain, start)))).not.toContain(
      '見比べる写真',
    );
  });
});

describe('見比べる写真を Claude に伝える（lp-compare.md の R6）', () => {
  it('出す場面・写真の頼み方・確かめること・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「見比べる写真」'));
    for (const part of [
      '使う前と後・昔と今・昼と夜',
      '開始ボタンの後に置く提案をする',
      '場所の希望があれば従う',
      '1 枚ずつ頼み',
      '同じ場所・同じ向きで撮った 2 枚だと、境目がきれいにつながる',
      '2 枚そろうまで書き出さない',
      'ユーザーが話したことだけを書く',
      '化粧品・健康食品・美容・医療',
      '載せてよいかを ask_user で確かめる',
      '3 枚以上を重ねる・自動で境目を動かす・上下に分けることはできない',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"compare"');
      expect(schema).toContain(
        'compare（before・beforeLabel 0〜10 文字・after・afterLabel 0〜10 文字・shape wide / square / tall・caption 0〜40 文字',
      );
    }
  });
});
