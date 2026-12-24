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

/** 伏せ字 1 つ。漢数字の続きの 〇 は数（二〇二七年・一〇〇円）なので除く */
const M = '(?<![一二三四五六七八九十百千〇])[〇○◯●△]';
/** 同じ行の空白 */
const S = '[ \\t]*';

const pattern = (...parts: string[]) => new RegExp(parts.join(S), 'm');

/**
 * 差し替え忘れた仮の文の形（docs/specs/publish-text-check.md の「仮の文の見分け方」）。文は NFKC でそろえてから見る。
 * 伏せ字 1 つは箇条書きの印（●日時）・営業日の印（○月・水 ×火）と同じ形なので、日付・時刻・数の並びのときだけ当てはめる
 */
const PLACEHOLDERS = [
  /(?<![一二三四五六七八九十百千〇])([〇○◯●△×])\1/,
  pattern(M, '年', '(?:[〇○◯●△]|\\d{1,2})', '月'),
  pattern('\\d年', M, '月'),
  pattern(M, '月', '(?:[〇○◯●△]|\\d{1,2})', '日(?!曜)'),
  pattern('\\d', '月', M, '日(?!曜)'),
  pattern(M, '月', '(?:[上中下]旬|頃|ごろ)'),
  pattern(M, '時', '(?:[〇○◯●△]|\\d{1,2})', '分'),
  pattern('\\d', '時', M, '分'),
  pattern(M, '時(?:から|まで|より|[~〜-])'),
  pattern(M, '(?:円(?!形)|名様|日間|%)'),
  pattern('(?:先着|定員|限定|抽選で|合計|最大|約|第)', ':?', M, '[名人個円回分組枚階日]'),
  pattern('^', M, '[年月日時分円名人個回組枚階]', '$'),
  /(?<![A-Za-z])[Xx]{2,}(?![A-Za-z])/,
  /[([【]\s*(?:仮|要確認|ダミー|サンプル|TBD)\s*[)\]】]/i,
  /(?:ダミー|サンプル)の?(?:テキスト|文章)/,
  /(?:文|文章|テキスト|説明)が入ります/,
  /ここに.{0,12}(?:文|文章|テキスト|説明|名前|タイトル)を?(?:入れ|入力|記入|書)/,
  /lorem ipsum/i,
  /\/\/(?:[\w-]+\.)*example\.(?:com|net|org|jp|co\.jp)(?![\w.-])/i,
];

/** initial は、編集画面で部品・行・説明を足したときに、その欄に入る文（省くと、そのまま使える文か、空） */
export const isPlaceholder = (text: string, initial?: string): boolean =>
  text.trim() === initial ||
  PLACEHOLDERS.some((placeholder) => placeholder.test(text.normalize('NFKC')));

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
        const row = entry(`開催概要: ${label}`, [value, '内容']);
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
        entry('カウントダウンの日時', [dateWithWeekday(block.at)]),
        entry('過ぎた後の文', [block.done]),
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
  const { findGame } = config.features;
  const decoys = hasDecoys(config);
  return config.objects.flatMap(({ label, info, decoy }, i) => {
    const name = `物 ${i + 1}`;
    return [
      entry(decoys && decoy === true ? `${name}（はずれ）` : name, [label]),
      // 押すと出る説明は、見つけるゲームが ON の間は出ない
      ...infoTexts(`${name} `, findGame ? null : info),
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
