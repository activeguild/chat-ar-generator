import { type ArConfig, isImageTracking } from '../ar/config';
import { type Ar360Config, hasDecoys, type Info, type LpBlock, showsPhoto } from '../ar360/config';
import type { ImageTrackingConfig, ImageTrackingPart } from '../imageTracking/config';

export type PageText = {
  /** 文の種類の名前（「見出し」など） */
  name: string;
  text: string;
  /** 「〇〇店」のような、仮の文かもしれないもの */
  placeholder: boolean;
};

export type PageTextSection = { heading: string; items: PageText[] };

/**
 * 差し替え忘れた仮の文の形。docs/specs/publish-text-check.md の「仮の文の見分け方」に並べた形だけを見る。
 * 伏せ字 1 つ（○名・○時）は、箇条書きの印（●名物）・営業日の印（土○日×）と見分けられないので見ない（決定 7）
 */
const PLACEHOLDERS = [
  // 漢数字の続きの 〇 は数（二〇〇〇年・一〇月10日）
  /(?<![一二三四五六七八九十百千〇])([〇○◯●△×])\1/,
  /(?<![一二三四五六七八九十百千〇])[〇○◯●△] ?(?:年 ?(?:[〇○◯●△]|\d{1,2}) ?月|月 ?(?:[〇○◯●△]|\d{1,2}) ?日(?!曜)|時 ?(?:[〇○◯●△]|\d{1,2}) ?分)/,
  /[\d〇一二三四五六七八九十] ?(?:年 ?[〇○◯●△] ?月|月 ?[〇○◯●△] ?日(?!曜)|時 ?[〇○◯●△] ?分)/,
  /(?<![A-Za-z])[Xx]{2,}(?![A-Za-z])/,
  /[([【]\s*(?:仮称?|要確認|ダミー|サンプル|TBD)\s*[)\]】]/i,
  /(?:ダミー|サンプル)(?:テキスト|文章)/,
  /(?:文|文章|テキスト)が入ります/,
  /ここに(?:文|文章|テキスト|説明文?|紹介文|名前|店名|会社名|会場名|住所|タイトル)を(?:入れ|入力|記入|書)/,
  /lorem ipsum/i,
  /\/\/(?:[\w-]+\.)*example\.(?:com|net|org|jp|co\.jp)(?![\w.-])/i,
];

/** 全角・半角と、続いた空白をそろえる（改行は残す） */
export const evened = (text: string) => text.normalize('NFKC').replace(/[ \t]+/g, ' ');

/** initial は、編集画面で部品・行・説明を足したときに、その欄に入る文（省くと、そのまま使える文か、空） */
export const isPlaceholder = (text: string, initial?: string): boolean =>
  text.trim() === initial || PLACEHOLDERS.some((placeholder) => placeholder.test(evened(text)));

/** 続けて見せる文（見出しと文、ボタンの名前と URL）の 1 つずつ。[文, その欄に始めに入る文] */
type Part = [string, string?];

const entry = (name: string, ...parts: Part[]): PageText => ({
  name,
  text: parts
    .map(([text]) => text)
    .filter((text) => text.trim() !== '')
    .join('\n'),
  placeholder: parts.some((part) => isPlaceholder(...part)),
});

/** 日付を確かめる側（dateChecks.ts）が、どの文かを見分ける名前 */
export const COUNTDOWN_AT_NAME = 'カウントダウンの日時';
export const OVERVIEW_NAME = '開催概要: ';

const WEEKDAYS = '日月火水木金土';

/** 日付と曜日の食い違いに気づけるように、曜日を付ける */
function dateWithWeekday(at: string): string {
  const date = new Date(`${at}:00Z`);
  const day = `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
  return `${day}（${WEEKDAYS[date.getUTCDay()]}）${at.slice(11)}（日本時間）`;
}

function blockTexts(block: LpBlock): PageText[] {
  switch (block.type) {
    case 'image':
      return [entry('画像の読み上げの文', [block.alt])];
    case 'logo':
      return [entry('ロゴの読み上げの文', [block.alt])];
    case 'heading':
      return [entry('見出し', [block.text, '見出し'])];
    case 'text':
      return [entry('文', [block.text, '文'])];
    case 'list':
      return block.items.map((item) => entry('箇条書き', [item, '項目']));
    case 'button':
      return [entry('開始ボタン', [block.text])];
    case 'note':
      return [entry('注意書き', [block.text, '注意書き'])];
    case 'share':
      return [entry('共有ボタン', [block.text])];
    case 'faq':
      return block.questions.flatMap(({ question, answer }) => [
        entry('質問', [question, '質問']),
        entry('質問の答え', [answer, '答え']),
      ]);
    case 'overview':
      return block.rows.map(({ label, value }) => {
        const row = entry(`${OVERVIEW_NAME}${label}`, [value, '内容']);
        return { ...row, placeholder: row.placeholder || isPlaceholder(label, '項目') };
      });
    case 'steps':
      return block.steps.flatMap(({ title, detail }, i) => [
        entry(`流れ ${i + 1}`, [title, '手順']),
        entry(`流れ ${i + 1} の説明`, [detail]),
      ]);
    case 'photos':
      return block.photos.map(({ caption }) => entry('写真の説明', [caption]));
    case 'countdown':
      return [
        entry('カウントダウン', [block.label]),
        entry(COUNTDOWN_AT_NAME, [dateWithWeekday(block.at)]),
        entry('過ぎた後の文', [block.done]),
      ];
    case 'callout':
      return [entry('お知らせの枠', [block.title], [block.text, '文'])];
    case 'lineup':
      return block.entries.flatMap(({ name, sub, detail, badge }, i) => [
        entry(`紹介 ${i + 1}`, [name, '名前']),
        entry(`紹介 ${i + 1} の印`, [badge?.text ?? '']),
        entry(`紹介 ${i + 1} の一言`, [sub]),
        entry(`紹介 ${i + 1} の説明`, [detail]),
      ]);
    case 'stats':
      return block.figures.map(({ value, label }) => {
        const figure = entry(`数字: ${label}`, [value, '0']);
        return { ...figure, placeholder: figure.placeholder || isPlaceholder(label, '項目') };
      });
    case 'voices':
      return block.voices.flatMap(({ text, by }, i) => [
        entry(`お客様の声 ${i + 1}`, [text, '感想']),
        entry(`お客様の声 ${i + 1} の話した人`, [by]),
      ]);
    case 'schedule':
      return block.plans.flatMap(({ time, title, detail }, i) => [
        entry(`予定 ${i + 1} の日時`, [time, '日時']),
        entry(`予定 ${i + 1}`, [title, '予定']),
        entry(`予定 ${i + 1} の説明`, [detail]),
      ]);
    case 'logos':
      return [
        entry('ロゴの並びの見出し', [block.title]),
        ...block.logos.map(({ name }, i) => entry(`ロゴ ${i + 1} の読み上げの文`, [name])),
      ];
    case 'compare':
      return [
        entry('見比べる写真の左の名前', [block.beforeLabel]),
        entry('見比べる写真の右の名前', [block.afterLabel]),
        entry('見比べる写真の説明', [block.caption]),
      ];
    case 'howTo':
    case 'spacer':
    case 'divider':
      return [];
  }
}

const infoTexts = (name: string, info: Info | null | undefined): PageText[] =>
  info == null ? [] : [entry(`${name}の説明`, [info.heading, '見出し'], [info.text])];

/** 名前が無い物は、画面でも一覧でも番号でしか呼べないので、番号は飛ばさずに付ける */
function objectTexts(config: Ar360Config): PageText[] {
  const decoys = hasDecoys(config);
  return config.objects.flatMap(({ label, info, decoy }, i) => {
    const name = `物 ${i + 1}`;
    return [
      entry(decoys && decoy === true ? `${name}（はずれ）` : name, [label]),
      ...infoTexts(`${name} `, info),
    ];
  });
}

function clearTexts({ features }: Ar360Config): PageText[] {
  const { findGame, completion } = features;
  if (!findGame || completion?.type !== 'message') return [];
  return [
    entry('見出し', [completion.heading]),
    entry('文', [completion.text]),
    entry('コード', [completion.code ?? '']),
  ];
}

const photoTexts = ({ ui }: Ar360Config): PageText[] =>
  showsPhoto(ui.photo) ? [entry('写真の文字', [ui.photoCaption ?? ''])] : [];

function partTexts(part: ImageTrackingPart): PageText[] {
  switch (part.type) {
    case 'text':
      return [entry('文字', [part.text, 'テキスト']), ...infoTexts('文字', part.info)];
    case 'shape':
      return infoTexts('3D の形', part.info);
    case 'image':
      return infoTexts('画像', part.info);
    case 'card':
      return [
        entry('解説カードの見出し', [part.heading, '見出し']),
        entry('解説カードの文', [part.text]),
        ...part.links.map(({ label, url }) => entry('リンク', [label], [url])),
      ];
    case 'character':
      return part.lines.map((line) => entry('吹き出し', [line]));
    case 'link':
      return [entry('リンクのボタン', [part.label], [part.url])];
    case 'video':
    case 'slides':
    case 'narration':
      return [];
  }
}

function contents(config: Ar360Config | ImageTrackingConfig): PageTextSection[] {
  if (isImageTracking(config)) {
    return [{ heading: '画像の上に出る物', items: config.parts.flatMap(partTexts) }];
  }
  return [
    { heading: '置いた物', items: objectTexts(config) },
    { heading: 'クリアのカード', items: clearTexts(config) },
    { heading: '記念写真', items: photoTexts(config) },
  ];
}

/** 書き出した AR ページに出る、作る人が決めた文。ページに出ない文は入れない */
export function pageTexts(config: ArConfig): PageTextSection[] {
  const page = [entry('ページの名前', [config.title]), entry('ページの説明', [config.description])];
  return [
    { heading: 'ページ', items: page },
    { heading: '開始画面', items: config.lp.blocks.flatMap(blockTexts) },
    ...contents(config),
  ]
    .map(({ heading, items }) => ({ heading, items: items.filter(({ text }) => text !== '') }))
    .filter(({ items }) => items.length > 0);
}

export const countPlaceholders = (sections: PageTextSection[]): number =>
  sections.flatMap(({ items }) => items).filter(({ placeholder }) => placeholder).length;

/** メールやチャットに貼る文字。続きの行は字下げして、次の文と見分けられるようにする */
export const plainTexts = (sections: PageTextSection[]): string =>
  sections
    .map(({ heading, items }) =>
      [
        `【${heading}】`,
        ...items.map(({ name, text }) => `・${name}: ${text.replaceAll('\n', '\n　')}`),
      ].join('\n'),
    )
    .join('\n\n');
