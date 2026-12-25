import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { SYSTEM_PROMPT } from '../chat/prompt';
import { TOOLS } from '../chat/tools';
import { checkImageTrackingAssets, imageTrackingFiles } from '../imageTracking/assets';
import { parseImageTrackingConfig } from '../imageTracking/config';
import { renderImageTrackingPage } from '../imageTracking/page';
import { pageTexts } from '../publish/pageTexts';
import { type LpBlock, parseAr360Config } from './config';
import { newBlock, setBlockItems, setBlockText } from './editing';
import { checkImages, imageFiles, lpFiles } from './images';
import { renderAr360Page } from './page';

type Entry = Extract<LpBlock, { type: 'lineup' }>['entries'][number];
const entry = (patch: object = {}) =>
  ({ file: '', name: 'コーヒー', sub: '450 円', detail: '深煎り\n自家焙煎', ...patch }) as Entry;
const lineup = (...entries: Entry[]): LpBlock => ({ type: 'lineup', entries });
const start: LpBlock = { type: 'button', text: '始める' };
const withBlocks = <T extends { lp: object }>(config: T, ...blocks: LpBlock[]): T => ({
  ...config,
  lp: { ...config.lp, blocks },
});

const lists = (...blocks: LpBlock[]) =>
  [
    renderAr360Page(withBlocks(editConfig, ...blocks)),
    renderImageTrackingPage(withBlocks(itConfig, ...blocks)),
  ].map(
    (html) =>
      new DOMParser()
        .parseFromString(html, 'text/html')
        .querySelector('.intro > #go + ul.lp-lineup') as HTMLElement,
  );

describe('紹介の一覧の設定（lp-lineup.md の R1）', () => {
  it.each([
    ['1 個・写真なし', [entry()]],
    ['写真つき', [entry({ file: 'image-1.jpg' })]],
    ['6 個', Array(6).fill(entry())],
    ['空の一言と説明', [entry({ sub: '', detail: '' })]],
    [
      'いちばん長い文',
      [entry({ name: 'あ'.repeat(30), sub: 'い'.repeat(30), detail: 'う'.repeat(100) })],
    ],
  ])('%s は、360 度・画像トラッキングのどちらでも通す', (_, entries) => {
    const ar = withBlocks(editConfig, lineup(...entries), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const it = withBlocks(itConfig, lineup(...entries), start);
    expect(parseImageTrackingConfig(it)).toEqual({ ok: true, config: it });
  });

  it.each([
    [[], 'entries: 1 個以上にしてください'],
    [Array(7).fill(entry()), 'entries: 6 個以下にしてください'],
    [[entry({ name: '' })], 'entries.0.name: 1 文字以上にしてください'],
    [[entry({ name: 'あ'.repeat(31) })], 'entries.0.name: 30 文字以下にしてください'],
    [[entry({ sub: 'あ'.repeat(31) })], 'entries.0.sub: 30 文字以下にしてください'],
    [[entry({ detail: 'あ'.repeat(101) })], 'entries.0.detail: 100 文字以下にしてください'],
    [[entry({ sub: undefined })], 'entries.0.sub: 必須です'],
    // 会話で書き出し直したときの書き忘れで、写真が黙って消えない
    [[entry({ file: undefined })], 'entries.0.file: 必須です'],
    [
      [entry({ file: '../a.jpg' })],
      'entries.0.file: アップロードした画像の名前（例 image-1.jpg）か、写真が無ければ空の文字にしてください',
    ],
  ])('範囲の外（%#）は、どちらでも断る', (entries, error) => {
    const refused = { ok: false, errors: [`lp.blocks.0.${error}`] };
    expect(parseAr360Config(withBlocks(editConfig, lineup(...entries), start))).toEqual(refused);
    expect(parseImageTrackingConfig(withBlocks(itConfig, lineup(...entries), start))).toEqual(
      refused,
    );
  });

  it('写真だけを、書き出す画像に数える', () => {
    const block = lineup(entry({ file: 'image-8.jpg' }), entry(), entry({ file: 'image-9.png' }));
    const config = withBlocks(editConfig, block, start);
    expect(lpFiles({ ...config.lp, background: { type: 'solid', color: '#FFFFFF' } })).toEqual([
      'image-8.jpg',
      'image-9.png',
    ]);
    expect(imageFiles(config)).toEqual(expect.arrayContaining(['image-8.jpg', 'image-9.png']));
    const files = imageTrackingFiles(withBlocks(itConfig, block, start));
    expect(files).toEqual(expect.arrayContaining(['image-8.jpg', 'image-9.png']));
    expect(files).not.toContain('');
  });

  it('アップロードされていない写真・上限を超えた写真は、どちらでも断る', () => {
    const MB5 = 5 * 1024 * 1024;
    const files = ['image-5.jpg', 'image-6.jpg', 'image-7.jpg', 'image-8.jpg'];
    const block = lineup(...files.map((file) => entry({ file })), entry());
    const uploads = [
      { file: 'image-5.jpg', width: 4096, height: 4096, bytes: MB5 },
      { file: 'image-6.jpg', width: 4097, height: 10, bytes: 1000 },
      { file: 'image-7.jpg', width: 10, height: 10, bytes: MB5 + 1 },
    ];
    const refused = [
      expect.stringContaining('image-6.jpg は 5 MB 以下・4096×4096 画素以下にしてください'),
      expect.stringContaining('image-7.jpg は 5 MB 以下・4096×4096 画素以下にしてください'),
      expect.stringContaining('LP の画像 image-8.jpg はアップロードされていません'),
    ];
    const about = (errors: string[]) => errors.filter((e) => /image-[5-8]/.test(e)).sort();
    expect(about(checkImages(withBlocks(editConfig, block, start), uploads))).toEqual(refused);
    expect(
      about(checkImageTrackingAssets(withBlocks(itConfig, block, start), uploads, [])),
    ).toEqual(refused);
  });
});

describe('紹介の一覧のページ（lp-lineup.md の R1〜R3）', () => {
  it('置いた順に、写真・名前・一言・説明を出す。写真は読み上げず、一覧と伝える', () => {
    const block = lineup(entry({ file: 'image-1.jpg' }), entry({ name: '紅茶' }));
    for (const list of lists(start, block)) {
      expect(list.getAttribute('role')).toBe('list');
      const [first, second] = list.children;
      const image = first?.querySelector('img');
      expect(image?.getAttribute('src')).toBe('./image-1.jpg');
      expect(image?.getAttribute('alt')).toBe('');
      expect([...(first?.querySelectorAll('div > *') ?? [])].map((el) => el.outerHTML)).toEqual([
        '<strong>コーヒー</strong>',
        '<span>450 円</span>',
        '<p>深煎り\n自家焙煎</p>',
      ]);
      expect(second?.querySelector('img')).toBeNull();
      expect(second?.querySelector('strong')?.textContent).toBe('紅茶');
    }
  });

  it.each(['', ' \n　'])('一言・説明が空・空白だけ（%j）なら出さない', (blank) => {
    for (const list of lists(start, lineup(entry({ sub: blank, detail: blank })))) {
      expect(list.innerHTML).toBe('<li><div><strong>コーヒー</strong></div></li>');
    }
  });

  it('タグは文字として出す', () => {
    const tag = '<b>限定</b>';
    for (const list of lists(start, lineup(entry({ name: tag, sub: tag, detail: tag })))) {
      expect(list.querySelector('b')).toBeNull();
      expect(list.textContent).toBe(tag.repeat(3));
    }
  });
});

describe('紹介の一覧の編集と、文の確かめ（lp-lineup.md の R4・R6）', () => {
  it('足したときは、写真の無い「名前」の組 1 つで始まる。画像が無くても足せる', () => {
    expect(newBlock('lineup', [])).toEqual(lineup({ file: '', name: '名前', sub: '', detail: '' }));
  });

  it('キャンバスからの書き換えの知らせでは変わらない', () => {
    const base = withBlocks(editConfig, lineup(entry()));
    expect(setBlockText(base, 0, 'x')).toBe(base);
    expect(setBlockItems(base, 0, ['x'])).toBe(base);
  });

  it('公開の前に確かめる文に出し、「名前」のままなら仮の文と知らせる', () => {
    const block = lineup(entry(), { file: '', name: '名前', sub: '', detail: '' });
    const texts = pageTexts(withBlocks(editConfig, block, start))
      .flatMap((g) => g.items)
      .filter(({ name }) => name.startsWith('紹介 '));
    expect(texts.map(({ name, text, placeholder }) => [name, text, placeholder])).toEqual([
      ['紹介 1', 'コーヒー', false],
      ['紹介 1 の一言', '450 円', false],
      ['紹介 1 の説明', '深煎り\n自家焙煎', false],
      ['紹介 2', '名前', true],
    ]);
  });
});

describe('紹介の一覧の印（lp-lineup-badge.md）', () => {
  const badge = (text: string, look = 'filled') => entry({ badge: { text, look } });

  it.each([
    ['1 文字', badge('新')],
    ['10 文字・枠線', badge('あ'.repeat(10), 'line')],
    ['null（印なし）', entry({ badge: null })],
  ])('%s は、360 度・画像トラッキングのどちらでも通す（R1）', (_, item) => {
    const ar = withBlocks(editConfig, lineup(item), start);
    expect(parseAr360Config(ar)).toEqual({ ok: true, config: ar });
    const tracking = withBlocks(itConfig, lineup(item), start);
    expect(parseImageTrackingConfig(tracking)).toEqual({ ok: true, config: tracking });
  });

  it.each([
    [badge(''), 'text: 1 文字以上にしてください'],
    [badge('あ'.repeat(11)), 'text: 10 文字以下にしてください'],
    [badge('新', 'star'), "look: Invalid enum value. Expected 'filled' | 'line', received 'star'"],
    [entry({ badge: { text: '新' } }), 'look: 必須です'],
  ])('範囲の外（%#）は断る（R1）', (item, error) => {
    expect(parseAr360Config(withBlocks(editConfig, lineup(item), start))).toEqual({
      ok: false,
      errors: [`lp.blocks.0.entries.0.badge.${error}`],
    });
  });

  it('名前の上に、見た目ごとの印を出す。タグは文字として出し、空白だけなら出さない（R2）', () => {
    const html = (item: Entry) => lists(start, lineup(item)).map((list) => list.innerHTML);
    const rest = '<strong>コーヒー</strong></div></li>';
    const plain = { sub: '', detail: '' };
    for (const [item, mark] of [
      [entry({ ...plain, badge: { text: '限定', look: 'filled' } }), 'lp-badge-filled">限定'],
      [entry({ ...plain, badge: { text: '売り切れ', look: 'line' } }), 'lp-badge-line">売り切れ'],
      [entry({ ...plain, badge: { text: '<b>', look: 'line' } }), 'lp-badge-line">&lt;b&gt;'],
    ] as const) {
      const expected = `<li><div><b class="lp-badge ${mark}</b>${rest}`;
      expect(html(item)).toEqual([expected, expected]);
    }
    for (const none of [null, { text: ' 　', look: 'filled' }]) {
      expect(html(entry({ ...plain, badge: none }))).toEqual([
        `<li><div>${rest}`,
        `<li><div>${rest}`,
      ]);
    }
  });

  it('公開の前に確かめる文に出す（R7）', () => {
    const texts = pageTexts(
      withBlocks(editConfig, lineup(badge('限定'), entry(), badge(' ')), start),
    )
      .flatMap((g) => g.items)
      .filter(({ name }) => name.endsWith('の印'));
    expect(texts.map(({ name, text }) => [name, text])).toEqual([['紹介 1 の印', '限定']]);
  });

  it('書く場面・見た目の選び方・できないことを Claude に伝える（R5）', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- 「紹介の一覧」の印'));
    for (const part of [
      '名前や説明に混ぜる代わりに',
      '見てほしい物は filled',
      '売り切れ・終了のように控えめに伝える物は line',
      'ユーザーが話したことだけを書き',
      '「人気」「No.1」などを作らない',
      '話していなければ付けず、全部の物に同じ印を付けることも勧めない',
      'すべての組に badge を書く',
      '自動で替わる・在庫と連動することはできない',
    ]) {
      expect(line).toContain(part);
    }
    for (const tool of TOOLS.slice(1)) {
      expect(JSON.stringify(tool)).toContain('badge（省略できる）');
    }
  });
});

describe('紹介の一覧を Claude に伝える（lp-lineup.md の R5）', () => {
  it('出す場面・置く場所・書いてよいこと・できないことを伝える', () => {
    const line = SYSTEM_PROMPT.split('\n').find((l) => l.startsWith('- LP の「紹介の一覧」'));
    for (const part of [
      '物や人を 2 つ以上挙げたら',
      '開始ボタンの後に置く提案をする',
      '場所の希望があれば従う',
      'カードで、どの物の写真かを伝えて 1 枚ずつ頼む',
      '名前・値段・肩書き・説明は、ユーザーが話したことだけを書き、作らない',
      '税込みか税抜きかも話したとおりに書く',
      '写真が無い物は file を空の文字にして、文だけで出す',
      '変える依頼が無ければ前の file をそのまま書く',
      '押して商品のページを開く・買う・予約することはできない',
    ]) {
      expect(line).toContain(part);
    }
  });

  it('どちらの書き出しのツールでも選べる', () => {
    for (const tool of TOOLS.slice(1)) {
      const schema = JSON.stringify(tool);
      expect(schema).toContain('"lineup"');
      expect(schema).toContain('lineup（entries 1〜6 個、各 { file・name 1〜30 文字');
    }
  });
});
