import { describe, expect, it } from 'vitest';
import type { ArConfig } from '../ar/config';
import { type Ar360Config, type LpBlock, parseAr360Config } from '../ar360/config';
import { newBlock } from '../ar360/editing';
import { EXAMPLES } from '../ar360/examples';
import {
  type ImageTrackingConfig,
  type ImageTrackingPart,
  parseImageTrackingConfig,
} from '../imageTracking/config';
import { newPart } from '../imageTracking/editing';
import { countPlaceholders, isPlaceholder, pageTexts, plainTexts } from './pageTexts';

const lp: Ar360Config['lp'] = {
  align: 'center',
  verticalPosition: 'center',
  background: { type: 'solid', color: '#ffffff' },
  textColor: '#111111',
  buttonColor: '#112233',
  buttonTextColor: '#ffffff',
  font: 'gothic',
  buttonRadius: 'pill',
  blocks: [{ type: 'button', text: 'はじめる' }],
};

const ui: Ar360Config['ui'] = {
  compass: 'none',
  viewToggle: 'none',
  sound: 'none',
  recenter: 'none',
  counter: 'none',
  reticle: false,
};

/** 検証を通る設定だけを使う（通らない形で書いた期待値は、実際のページでは起きない） */
function ar360(over: Partial<Ar360Config>): Ar360Config {
  const result = parseAr360Config({
    title: '宝探し',
    description: '',
    background: { type: 'scene', scene: 'beach-day' },
    objects: [{ shape: 'box', color: '#ff0000', label: '' }],
    layout: { type: 'ring', distance: 4 },
    features: { findGame: false, spatialAudio: false, fireworks: false, walking: false },
    lp,
    ui,
    ...over,
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.config;
}

const placement = { x: 0, y: 0, z: 0, size: 0.5, tilt: 0, appear: 'fade' } as const;

function tracking(parts: ImageTrackingPart[]): ImageTrackingConfig {
  const result = parseImageTrackingConfig({
    arType: 'imageTracking',
    preset: 'popOut',
    title: '動くポスター',
    description: '',
    target: { file: 'image-1.jpg' },
    parts,
    features: { fireworks: false, ambient: { type: 'none' } },
    lp,
    ui: { sound: 'none' },
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.config;
}

/** 見出しと、[種類の名前, 文] だけにする */
const shown = (config: ArConfig) =>
  pageTexts(config).map(({ heading, items }) => [heading, items.map((i) => [i.name, i.text])]);

const sectionOf = (config: ArConfig, heading: string) =>
  shown(config).find(([name]) => name === heading)?.[1];

const START = ['開始画面', [['開始ボタン', 'はじめる']]];

describe('pageTexts', () => {
  it('文の無いまとまり・空の文は並べない', () => {
    expect(shown(ar360({}))).toEqual([['ページ', [['ページの名前', '宝探し']]], START]);
  });

  it('空白だけの文も並べない', () => {
    expect(sectionOf(ar360({ description: ' \n' }), 'ページ')).toEqual([
      ['ページの名前', '宝探し'],
    ]);
  });

  it('ページの説明も並べる', () => {
    expect(sectionOf(ar360({ description: '春の催し' }), 'ページ')).toEqual([
      ['ページの名前', '宝探し'],
      ['ページの説明', '春の催し'],
    ]);
  });

  it('LP の部品の文を、部品の順に並べる', () => {
    const blocks: Ar360Config['lp']['blocks'] = [
      { type: 'logo', file: 'image-1.png', alt: '会社のロゴ' },
      { type: 'heading', text: '春の宝探し', size: 'large' },
      { type: 'text', text: '1 行目\n2 行目' },
      { type: 'list', items: ['無料', 'アプリ不要'] },
      { type: 'button', text: 'はじめる' },
      { type: 'howTo' },
      { type: 'spacer', size: 'small' },
      { type: 'divider' },
      { type: 'note', text: '周りに気をつけて' },
      { type: 'share', text: '友だちに送る' },
      { type: 'image', file: 'image-2.png', width: 'full', rounded: false, alt: '会場の写真' },
    ];
    expect(sectionOf(ar360({ lp: { ...lp, blocks } }), '開始画面')).toEqual([
      ['ロゴの読み上げの文', '会社のロゴ'],
      ['見出し', '春の宝探し'],
      ['文', '1 行目\n2 行目'],
      ['箇条書き', '無料'],
      ['箇条書き', 'アプリ不要'],
      ['開始ボタン', 'はじめる'],
      ['注意書き', '周りに気をつけて'],
      ['共有ボタン', '友だちに送る'],
      ['画像の読み上げの文', '会場の写真'],
    ]);
  });

  it('組になった LP の部品は、中の文をすべて並べる', () => {
    const blocks: Ar360Config['lp']['blocks'] = [
      { type: 'button', text: 'はじめる' },
      { type: 'faq', questions: [{ question: '無料ですか', answer: 'はい' }] },
      { type: 'overview', rows: [{ label: '期間', value: '4 月 1 日から' }] },
      {
        type: 'steps',
        steps: [
          { title: '読み取る', detail: 'カメラで' },
          { title: '探す', detail: '' },
        ],
      },
      {
        type: 'photos',
        photos: [
          { file: 'image-1.jpg', caption: '入口' },
          { file: 'image-2.jpg', caption: '' },
        ],
      },
      { type: 'countdown', label: '開催まで', at: '2026-12-31T18:00', done: '開催中です' },
    ];
    expect(sectionOf(ar360({ lp: { ...lp, blocks } }), '開始画面')).toEqual([
      ['開始ボタン', 'はじめる'],
      ['質問', '無料ですか'],
      ['質問の答え', 'はい'],
      ['開催概要: 期間', '4 月 1 日から'],
      ['流れ 1', '読み取る'],
      ['流れ 1 の説明', 'カメラで'],
      ['流れ 2', '探す'],
      ['写真の説明', '入口'],
      ['カウントダウン', '開催まで'],
      ['カウントダウンの日時', '2026年12月31日（木）18:00（日本時間）'],
      ['過ぎた後の文', '開催中です'],
    ]);
  });

  const objects: Ar360Config['objects'] = [
    {
      shape: 'fish',
      color: '#ff0000',
      label: '金魚',
      info: { heading: '赤い金魚', text: '元気です' },
    },
    { shape: 'box', color: '#ff0000', label: '' },
    {
      shape: 'box',
      color: '#ff0000',
      label: '箱',
      decoy: true,
      info: { heading: '空の箱', text: '' },
    },
  ];
  const game = { findGame: true, spatialAudio: false, fireworks: false, walking: false };

  it('見つけるゲームが OFF なら、物の名前と、押すと出る説明を並べる', () => {
    expect(sectionOf(ar360({ objects }), '置いた物')).toEqual([
      ['物 1', '金魚'],
      ['物 1 の説明', '赤い金魚\n元気です'],
      ['物 3', '箱'],
      ['物 3 の説明', '空の箱'],
    ]);
  });

  it('見つけるゲームが ON なら、出ない説明は並べず、はずれを書く', () => {
    expect(sectionOf(ar360({ objects, features: game }), '置いた物')).toEqual([
      ['物 1', '金魚'],
      ['物 3（はずれ）', '箱'],
    ]);
  });

  it('クリアのカードの見出し・文・コードを並べる', () => {
    const message = { type: 'message', heading: 'クリア', text: '受付へ' } as const;
    const clear = (completion: Ar360Config['features']['completion']) =>
      sectionOf(ar360({ features: { ...game, completion } }), 'クリアのカード');
    expect(clear({ ...message, code: 'SPRING' })).toEqual([
      ['見出し', 'クリア'],
      ['文', '受付へ'],
      ['コード', 'SPRING'],
    ]);
    expect(clear({ ...message, text: '' })).toEqual([['見出し', 'クリア']]);
    expect(clear({ type: 'none' })).toBeUndefined();
    expect(clear(undefined)).toBeUndefined();
  });

  it('見つけるゲームが OFF なら、残っているクリアのメッセージを並べない', () => {
    // 検証は通らないが、前の版で保存した設定には残っていることがある
    const config = ar360({});
    config.features.completion = { type: 'message', heading: 'クリア', text: '' };
    expect(sectionOf(config, 'クリアのカード')).toBeUndefined();
  });

  it('写真の文字は、撮影ボタンを出しているときだけ並べる', () => {
    const photo = { ...ui, photo: 'bottom', photoCaption: '#春の宝探し' } as const;
    const config = ar360({ ui: photo });
    expect(sectionOf(config, '記念写真')).toEqual([['写真の文字', '#春の宝探し']]);
    config.ui.photo = 'none';
    expect(sectionOf(config, '記念写真')).toBeUndefined();
    expect(sectionOf(ar360({ ui: { ...ui, photo: 'bottom' } }), '記念写真')).toBeUndefined();
  });

  it('画像トラッキングは、部品の文とリンクの URL を並べる', () => {
    const colors = { color: '#ff0000', textColor: '#ffffff' };
    const config = tracking([
      {
        ...placement,
        type: 'text',
        text: '新発売',
        color: '#ff0000',
        info: { heading: '季節限定', text: '' },
      },
      { ...placement, type: 'shape', shape: 'star', color: '#ff0000', spin: true, info: null },
      {
        ...placement,
        ...colors,
        type: 'card',
        heading: '苺のケーキ',
        text: '',
        links: [{ label: '予約', url: 'https://shop.test/a' }],
      },
      {
        ...placement,
        type: 'character',
        media: 'image',
        file: 'image-2.png',
        lines: ['こんにちは', 'またね'],
      },
      { ...placement, ...colors, type: 'link', label: '詳しく見る', url: 'https://shop.test/' },
      { ...placement, type: 'slides', files: ['image-3.jpg', 'image-4.jpg'] },
      { ...placement, type: 'video', file: 'video-1.mp4', fitImage: true, loop: true },
      { ...placement, type: 'narration', file: 'audio-1.mp3' },
    ]);
    expect(shown(config)).toEqual([
      ['ページ', [['ページの名前', '動くポスター']]],
      START,
      [
        '画像の上に出る物',
        [
          ['文字', '新発売'],
          ['文字の説明', '季節限定'],
          ['解説カードの見出し', '苺のケーキ'],
          ['リンク', '予約\nhttps://shop.test/a'],
          ['吹き出し', 'こんにちは'],
          ['吹き出し', 'またね'],
          ['リンクのボタン', '詳しく見る\nhttps://shop.test/'],
        ],
      ],
    ]);
  });

  it('3D の形・画像の説明と、解説カードの文を並べる', () => {
    const info = { heading: '見どころ', text: '塔' };
    const config = tracking([
      { ...placement, type: 'shape', shape: 'star', color: '#ff0000', spin: true, info },
      { ...placement, type: 'image', file: 'image-2.png', info },
      {
        ...placement,
        type: 'card',
        heading: '塔',
        text: '高さ 30 m',
        links: [],
        color: '#ff0000',
        textColor: '#ffffff',
      },
    ]);
    expect(sectionOf(config, '画像の上に出る物')).toEqual([
      ['3D の形の説明', '見どころ\n塔'],
      ['画像の説明', '見どころ\n塔'],
      ['解説カードの見出し', '塔'],
      ['解説カードの文', '高さ 30 m'],
    ]);
  });

  it('用途別の例には、仮の文が無い', () => {
    for (const { config } of EXAMPLES) expect(countPlaceholders(pageTexts(config))).toBe(0);
  });
});

describe('編集画面で足したままの文', () => {
  const marks = (config: ArConfig) =>
    pageTexts(config)
      .flatMap((s) => s.items)
      .filter((i) => i.placeholder)
      .map((i) => i.text);

  it('LP に足したままの部品の文に印を付ける。そのまま使える文には付けない', () => {
    const types = [
      'heading',
      'text',
      'list',
      'note',
      'overview',
      'steps',
      'share',
      'faq',
      'countdown',
    ] as const;
    const added = types.map((type) => newBlock(type, []) as LpBlock);
    const blocks: LpBlock[] = [{ type: 'button', text: 'はじめる' }, ...added];
    expect(marks(ar360({ lp: { ...lp, blocks } }))).toEqual([
      '見出し',
      '文',
      '項目',
      '注意書き',
      '内容',
      '手順',
      '手順',
    ]);
  });

  it('画像トラッキングに足したままの部品の文に印を付ける', () => {
    const parts = (['text', 'card'] as const).map(
      (type) => newPart(type, [], []) as ImageTrackingPart,
    );
    expect(marks(tracking(parts))).toEqual(['テキスト', '見出し']);
  });

  it('よくある質問に足したままの組に印を付ける', () => {
    const faq = { type: 'faq', questions: [{ question: '質問', answer: '答え' }] } as const;
    const blocks = [{ type: 'button', text: 'はじめる' }, faq] as LpBlock[];
    expect(marks(ar360({ lp: { ...lp, blocks } }))).toEqual(['質問', '答え']);
  });

  it('開催概要の項目・説明の見出し・リンクの URL のどれかが仮なら印を付ける', () => {
    const blocks: LpBlock[] = [
      { type: 'button', text: 'はじめる' },
      {
        type: 'overview',
        rows: [
          { label: '（仮）会場', value: '本店' },
          { label: '内容', value: '館内を回る宝探し' },
        ],
      },
      { type: 'heading', text: '注意書き', size: 'small' },
    ];
    const object = { shape: 'box', color: '#ff0000', label: '箱' } as const;
    const objects = [{ ...object, info: { heading: '見出し', text: '古い箱' } }];
    expect(marks(ar360({ lp: { ...lp, blocks }, objects }))).toEqual(['本店', '見出し\n古い箱']);
    const colors = { color: '#ff0000', textColor: '#ffffff' };
    const link = { ...placement, ...colors, type: 'link', label: '予約' } as const;
    expect(marks(tracking([{ ...link, url: 'https://example.com/' }]))).toEqual([
      '予約\nhttps://example.com/',
    ]);
  });
});

describe('isPlaceholder', () => {
  it.each([
    '〇〇店で開催',
    '○○様',
    '◯◯',
    '●●会場',
    '△△駅',
    '××町',
    '○月○日から',
    '○年4月',
    '4月○日',
    '○月10日',
    '〇時〇分',
    '○円',
    '△％引き',
    '先着○名に',
    '○日間限定',
    '〇 円',
    '○ 月 ○ 日から',
    '4 月 ○ 日',
    '４月○日',
    '○月１０日',
    '2026年○月',
    '2027年○月上旬',
    '○月下旬',
    '○時から○時',
    '10時○分',
    '10:00〜○時まで',
    '定員：○名',
    '先着 ○ 名',
    '○名',
    '場所\n○階',
    '第○回',
    '○月',
    '10時〜○時',
    '10:00〜○時',
    '5月10日〜○日',
    '○時開始',
    '○時開演',
    '○月オープン',
    '○日まで',
    '○名程度',
    '○名まで',
    '○名（先着順）',
    '残り○名',
    '定員は○名',
    '本館○階',
    '徒歩○分',
    '所要時間：○分',
    '約○時間',
    '所要：○時間',
    '令和○年',
    '創業○年',
    '○人まで',
    '○歳以上',
    '○個限定',
    '先着○名限定',
    '○万円',
    '○ヶ月',
    '二〇二七年〇月',
    '4/○',
    '○様ご結婚おめでとうございます',
    '第○回春の祭り',
    '（仮称）',
    'ここに店名を入れてください',
    'ここに住所を入力してください',
    'XX月XX日',
    'xx 店',
    'ＸＸ店',
    'XXXX-1234',
    '（仮）春の催し',
    '春の催し(仮)',
    '【要確認】料金',
    '[TBD]',
    'ダミーテキスト',
    'サンプルテキストです',
    'ここに説明文を入れてください',
    'ここにタイトルを入力',
    '文章が入ります',
    'Lorem ipsum dolor',
    'https://example.com/shop',
    'https://www.example.co.jp/',
  ])('「%s」は仮の文', (text) => {
    expect(isPlaceholder(text)).toBe(true);
  });

  it.each([
    '二〇二七年',
    '二〇〇〇年',
    '一〇〇円',
    '○×クイズ',
    '×月曜 ○火曜',
    '○月曜 ×日曜',
    '○月・水・金 ×火',
    '○月 10:00 から',
    '午前〇時',
    '●日時：4月1日\n●名称：春の宝探し',
    '○日本語対応',
    '●円形劇場',
    '●時間\n10 時から',
    '二〇二〇年4月',
    '期間限定●人気メニュー',
    '要予約 ●回数券',
    '要予約 ●個室あり',
    'なくなり次第 ●組み合わせ自由',
    '●様々な体験',
    '●名物カレー',
    '●年間行事',
    '●人間ドック',
    '●分かりやすい説明',
    '●回るすし',
    '●日本酒',
    '●階段あり',
    '土○日×',
    '午前〇時から受付',
    'ここに宝物を入れよう',
    '二〇三〇年10月1日',
    '一〇月10日',
    '二〇時30分',
    '期間限定○×クイズ',
    '会場限定●お早めに',
    '4月○日曜 ×月曜',
    '営業日 4月○日曜・祝日',
    '見出し',
    '友だちに教える',
    'XXL サイズ',
    'BOXX',
    'Xmas',
    'サンプル品をプレゼント',
    '仮面の男',
    '（仮装して来てください）',
    'ここに宝箱があります',
    'https://my-example.com/',
    'https://example.community/',
    '4 月 1 日から',
    '',
  ])('「%s」は仮の文ではない', (text) => {
    expect(isPlaceholder(text)).toBe(false);
  });
});

describe('その欄に始めに入る文', () => {
  it('ちょうど同じ文だけを仮の文とみなす', () => {
    expect(isPlaceholder('見出し', '見出し')).toBe(true);
    expect(isPlaceholder(' 文\n', '文')).toBe(true);
    expect(isPlaceholder('見出しの一覧', '見出し')).toBe(false);
    expect(isPlaceholder('内容', '項目')).toBe(false);
  });
});

describe('countPlaceholders と plainTexts', () => {
  const config = ar360({
    description: '〇〇店で開催',
    lp: {
      ...lp,
      blocks: [
        { type: 'text', text: '1 行目\n2 行目' },
        { type: 'button', text: 'はじめる' },
        { type: 'overview', rows: [{ label: '期間', value: '○月○日から' }] },
      ],
    },
  });

  it('仮の文に印を付けて数える', () => {
    const sections = pageTexts(config);
    expect(countPlaceholders(sections)).toBe(2);
    const marked = sections.flatMap((s) => s.items).filter((i) => i.placeholder);
    expect(marked.map((i) => i.name)).toEqual(['ページの説明', '開催概要: 期間']);
  });

  it('コピーする文字は、まとまりの見出しと種類の名前つきで、改行を残す', () => {
    expect(plainTexts(pageTexts(config))).toBe(
      [
        '【ページ】',
        '・ページの名前: 宝探し',
        '・ページの説明: 〇〇店で開催',
        '',
        '【開始画面】',
        '・文: 1 行目',
        '　2 行目',
        '・開始ボタン: はじめる',
        '・開催概要: 期間: ○月○日から',
      ].join('\n'),
    );
  });
});
