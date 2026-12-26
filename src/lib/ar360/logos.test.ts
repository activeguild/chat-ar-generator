import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { nextRequests } from '../chat/nextRequests';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { imageTrackingFiles, partAssetErrors } from '../imageTracking/assets';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import type { UploadedImage } from '../projects/types';
import { pageTexts } from '../publish/pageTexts';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { checkImages, imageFiles } from './images';
import { renderAr360Page } from './page';

type LogosBlock = Extract<LpBlock, { type: 'logos' }>;
const logo = (file = 'image-4.png', name = '山田商店') => ({ file, name });
const logos = (patch: object = {}) =>
  ({ type: 'logos', title: '協賛', logos: [logo(), logo()], plate: true, ...patch }) as LogosBlock;
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

describe('ロゴの並びの設定（lp-logos.md の R1）', () => {
  it.each([
    ['2 個', logos()],
    ['8 個', logos({ logos: Array(8).fill(logo()) })],
    [
      'いちばん長い文',
      logos({ title: 'あ'.repeat(20), logos: Array(2).fill(logo('image-4.png', 'あ'.repeat(30))) }),
    ],
    [
      '見出しと名前が空・白い地なし',
      logos({ title: '', plate: false, logos: Array(2).fill(logo('image-4.png', '')) }),
    ],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, block) => {
    const ar = withBlocks(editConfig, block, start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const tracking = withBlocks(itConfig, block, start);
    expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
  });

  it.each([
    [{ logos: [logo()] }, 'logos: 2 個以上にしてください'],
    [{ logos: Array(9).fill(logo()) }, 'logos: 8 個以下にしてください'],
    [{ title: 'あ'.repeat(21) }, 'title: 20 文字以下にしてください'],
    [
      { logos: [logo(), logo('image-4.png', 'あ'.repeat(31))] },
      'logos.1.name: 30 文字以下にしてください',
    ],
    [{ plate: undefined }, 'plate: 必須です'],
  ])('範囲の外（%#）は、どちらでも断る', (patch, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    expect(parseAr360Config(withBlocks(editConfig, logos(patch), start))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, logos(patch), start))).toEqual(refused);
  });

  it('書き出すフォルダに、画像を重ねずに入れる。アップロードされていない・大きすぎる画像は断る', () => {
    const config = withBlocks(
      editConfig,
      logos({ logos: [logo('image-8.png'), logo('image-9.png'), logo('image-8.png')] }),
      start,
    );
    expect(imageFiles(config)).toEqual(expect.arrayContaining(['image-8.png', 'image-9.png']));
    expect(imageFiles(config).filter((file) => file === 'image-8.png')).toHaveLength(1);
    const big = { file: 'image-9.png', width: 4097, height: 10, bytes: 1000 };
    expect(checkImages(config, [big])).toEqual(
      expect.arrayContaining([
        'LP の画像 image-8.png はアップロードされていません',
        'LP の画像 image-9.png は 5 MB 以下・4096×4096 画素以下にしてください（この画像は 4097×10・0.0 MB）',
      ]),
    );
  });

  it('画像トラッキングでも、書き出すフォルダに入れ、アップロードされていない画像は断る', () => {
    const config = withBlocks(
      itConfig,
      logos({ logos: [logo('image-8.png'), logo('image-9.png'), logo('image-8.png')] }),
      start,
    );
    const files = imageTrackingFiles(config);
    expect(files.filter((f) => f === 'image-8.png' || f === 'image-9.png')).toEqual([
      'image-8.png',
      'image-9.png',
    ]);
    const nine = { file: 'image-9.png', width: 512, height: 512, bytes: 1000 };
    const errors = partAssetErrors(config, [nine], []).join('\n');
    expect(errors).toContain('image-8.png はアップロードされていません');
    expect(errors).not.toContain('image-9.png');
  });

  it('LP にあれば、「開始画面に載せるものを足す」は勧めない（R8）', () => {
    for (const config of [editConfig, itConfig]) {
      const shown = (...blocks: LpBlock[]) =>
        nextRequests(withBlocks(config, start, ...blocks) as typeof editConfig).map((r) => r.label);
      expect(shown()).toContain('開始画面に載せるものを足す');
      expect(shown(logos())).not.toContain('開始画面に載せるものを足す');
    }
  });
});

describe('ロゴの並びのページ（lp-logos.md の R2〜R4）', () => {
  const figures = (block: LpBlock) =>
    [
      renderAr360Page(withBlocks(editConfig, start, block)),
      renderImageTrackingPage(withBlocks(itConfig, start, block)),
    ].map(
      (html) =>
        new DOMParser()
          .parseFromString(html, 'text/html')
          .querySelector('.intro > #go + figure.lp-logos') as HTMLElement,
    );

  it('見出しの下に、書いた順にロゴを並べ、一覧と伝える。名前の無いロゴは番号で読まれる', () => {
    const list = [logo(), logo('image-5.png', ''), logo('image-6.png', ' ')];
    for (const figure of figures(logos({ logos: list }))) {
      expect(figure.className).toBe('lp-logos lp-logos-plate');
      expect(figure.getAttribute('aria-label')).toBe('協賛');
      expect(figure.innerHTML).toBe(
        '<figcaption>協賛</figcaption><ul role="list" aria-label="ロゴ">' +
          '<li><img src="./image-4.png" alt="山田商店" loading="lazy"></li>' +
          '<li><img src="./image-5.png" alt="ロゴ 2" loading="lazy"></li>' +
          '<li><img src="./image-6.png" alt="ロゴ 3" loading="lazy"></li></ul>',
      );
    }
  });

  it('見出しが空か空白だけなら出さない。白い地なしでは地のクラスを付けない', () => {
    for (const title of ['', ' ']) {
      const patch = { title, plate: false, logos: Array(3).fill(logo()) };
      for (const figure of figures(logos(patch))) {
        expect(figure.querySelector('figcaption')).toBeNull();
        expect(figure.className).toBe('lp-logos');
      }
    }
  });

  it.each([
    [2, true],
    [3, false],
    [4, true],
    [5, false],
    [6, false],
    [8, false],
  ])('%i 個のとき、広い画面でも 2 列のまま: %s', (count, pairs) => {
    for (const figure of figures(logos({ logos: Array(count).fill(logo()) }))) {
      expect(figure.classList.contains('lp-logos-pairs')).toBe(pairs);
    }
  });

  it('タグや引用符は文字として出す', () => {
    const tag = '<b>"1"</b>';
    for (const figure of figures(
      logos({ title: tag, logos: Array(2).fill(logo('image-4.png', tag)) }),
    )) {
      expect(figure.querySelector('b')).toBeNull();
      expect(figure.querySelector('figcaption')?.textContent).toBe(tag);
      expect(figure.getAttribute('aria-label')).toBe(tag);
      expect(figure.querySelector('img')?.alt).toBe(tag);
    }
  });
});

describe('ロゴの並びの編集と、文の確かめ（lp-logos.md の R5・R7）', () => {
  const upload = (file: string, width = 512): UploadedImage => ({
    file,
    width,
    height: 512,
    bytes: 1000,
  });

  it('足したときは、見出しが「協賛」・白い地ありで、LP に使える新しい 2 枚から始まる', () => {
    const uploads = [
      upload('image-1.png'),
      upload('image-2.png'),
      upload('image-3.png'),
      upload('image-4.jpg', 8000),
    ];
    expect(newBlock('logos', uploads)).toEqual(
      logos({ logos: [logo('image-2.png', ''), logo('image-3.png', '')] }),
    );
  });

  it('使える画像が 1 枚なら 2 回置き、無ければ作れない', () => {
    expect(newBlock('logos', [upload('image-1.png')])).toEqual(
      logos({ logos: [logo('image-1.png', ''), logo('image-1.png', '')] }),
    );
    expect(newBlock('logos', [upload('image-1.jpg', 8000)])).toBeNull();
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, logos());
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に、見出しと名前を出す。空の名前は出さない', () => {
    const block = logos({
      logos: [logo(), logo('image-5.png', ''), logo('image-6.png', '〇〇社')],
    });
    const texts = pageTexts(withBlocks(editConfig, block, start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('ロゴ'));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['ロゴの並びの見出し', '協賛', false],
      ['ロゴ 1 の読み上げの文', '山田商店', false],
      ['ロゴ 3 の読み上げの文', '〇〇社', true],
    ]);
    for (const title of ['', '  ']) {
      const names = pageTexts(withBlocks(editConfig, logos({ title }), start))
        .flatMap((g) => g.items)
        .map(({ name }) => name);
      expect(names).toContain('ロゴ 1 の読み上げの文');
      expect(names).not.toContain('ロゴの並びの見出し');
    }
  });
});

describe('ロゴの並びを Claude に伝える（lp-logos.md の R6）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「ロゴの並び」'));
    for (const part of [
      '協賛・協力・後援・取扱ブランド・導入した会社などのロゴを 2 つ以上載せたい',
      'ロゴや画像の部品を縦に並べる代わりに',
      '開始ボタンの後に置く提案をする（場所の希望があれば従う）',
      'purpose: "lp" のカードで 1 枚ずつ頼む',
      '届いた画像だけで書き出し',
      '会社名を作らない・ロゴの絵から決めつけない',
      'どの背景でも読めるように true にする',
      '届いた知らせで主な色がほぼ白だけで、まわりが塗られていると書かれていないロゴも、白抜きとみる',
      'LP の背景が濃い単色・濃いグラデーションで、並べるロゴが全部白抜きのときだけ false にする',
      '白抜きでない版を送ってもらうか、背景を濃くするかを ask_user で聞く',
      '任されていて聞けないときは、白抜きのロゴを載せずに、そのことを伝える',
      '白い地を付けたい・外したいと言われたら、そのとおりにする',
      '書き出し直すときは、変える依頼が無ければ前の logos と plate をそのまま書く',
      'plate が false の並びがある LP で、背景を変える・ロゴを足すと見えなくなるロゴが出るなら、書き出す前にそのことを伝えて、白い地を敷くかなどを ask_user で聞く',
      '載せる許しをもらっているか',
      '9 個以上あれば',
      'LP の配色を合わせない',
      'リンクを付ける・ロゴごとに大きさを変えることはできない',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"logos"');
      expect(schema).toContain(
        'logos（title 0〜20 文字・logos 2〜8 個、各 { file・name 0〜30 文字 }・plate',
      );
    }
  });
});
