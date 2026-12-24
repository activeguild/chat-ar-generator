import { type ArConfig, isImageTracking } from '../ar/config';
import {
  type Ar360Config,
  hasDecoys,
  type Info,
  type Lp,
  type LpBlock,
  showsPhoto,
} from '../ar360/config';
import type { ImageTrackingConfig, ImageTrackingPart } from '../imageTracking/config';

export type PageText = {
  /** 文の種類の名前（「見出し」など） */
  name: string;
  text: string;
  /** 「〇〇店」のような、仮の文かもしれないもの */
  placeholder: boolean;
};

export type PageTextSection = { heading: string; items: PageText[] };

/** [種類の名前, 文] */
type Entry = [string, string];

/** 差し替え忘れた仮の文の形（docs/specs/publish-text-check.md の「仮の文の見分け方」） */
const PLACEHOLDERS = [
  // 漢数字の続きの 〇 は数（二〇二七年・一〇〇円）なので、漢数字の後ろからは数えない
  /(?<![一二三四五六七八九十百千〇])([〇○◯●△×])\1/,
  /(?<![一二三四五六七八九十百千〇])[〇○◯●△]\s*[年月日時分円名様階%％](?!曜)/,
  /(?<![A-Za-zＡ-Ｚａ-ｚ])[XxＸｘ]{2,}(?![A-Za-zＡ-Ｚａ-ｚ])/,
  /[（(［[【]\s*(?:仮|要確認|ダミー|サンプル|TBD)\s*[）)］\]】]/i,
  /(?:ダミー|サンプル)の?(?:テキスト|文章)/,
  /(?:文|文章|テキスト|説明)が入ります/,
  /ここに.{0,12}(?:文|文章|テキスト|説明|名前|タイトル)を?(?:入れ|入力|記入|書)/,
  /lorem ipsum/i,
  /\/\/(?:[\w-]+\.)*example\.(?:com|net|org|jp|co\.jp)(?![\w.-])/i,
];

export const isPlaceholder = (text: string): boolean =>
  PLACEHOLDERS.some((pattern) => pattern.test(text));

const WEEKDAYS = '日月火水木金土';

/** 日付と曜日の食い違いに気づけるように、曜日を付ける */
function dateWithWeekday(at: string): string {
  const date = new Date(`${at}:00Z`);
  const day = `${date.getUTCFullYear()}年${date.getUTCMonth() + 1}月${date.getUTCDate()}日`;
  return `${day}（${WEEKDAYS[date.getUTCDay()]}）${at.slice(11)}（日本時間）`;
}

function blockTexts(block: LpBlock): Entry[] {
  switch (block.type) {
    case 'image':
      return [['画像の読み上げの文', block.alt]];
    case 'logo':
      return [['ロゴの読み上げの文', block.alt]];
    case 'heading':
      return [['見出し', block.text]];
    case 'text':
      return [['文', block.text]];
    case 'list':
      return block.items.map((item) => ['箇条書き', item]);
    case 'button':
      return [['開始ボタン', block.text]];
    case 'note':
      return [['注意書き', block.text]];
    case 'share':
      return [['共有ボタン', block.text]];
    case 'faq':
      return block.questions.flatMap(({ question, answer }): Entry[] => [
        ['質問', question],
        ['質問の答え', answer],
      ]);
    case 'overview':
      return block.rows.map(({ label, value }) => [`開催概要: ${label}`, value]);
    case 'steps':
      return block.steps.flatMap(({ title, detail }, i): Entry[] => [
        [`流れ ${i + 1}`, title],
        [`流れ ${i + 1} の説明`, detail],
      ]);
    case 'photos':
      return block.photos.map(({ caption }) => ['写真の説明', caption]);
    case 'countdown':
      return [
        ['カウントダウン', block.label],
        ['カウントダウンの日時', dateWithWeekday(block.at)],
        ['過ぎた後の文', block.done],
      ];
    case 'howTo':
    case 'spacer':
    case 'divider':
      return [];
  }
}

const lines = (...texts: string[]) => texts.filter((text) => text.trim() !== '').join('\n');

const infoTexts = (name: string, info: Info | null | undefined): Entry[] =>
  info == null ? [] : [[`${name}の説明`, lines(info.heading, info.text)]];

/** 名前が無い物は、画面でも一覧でも番号でしか呼べないので、番号は飛ばさずに付ける */
function objectTexts(config: Ar360Config): Entry[] {
  const { findGame } = config.features;
  const decoys = hasDecoys(config);
  return config.objects.flatMap(({ label, info, decoy }, i): Entry[] => {
    const name = `物 ${i + 1}`;
    return [
      [decoys && decoy === true ? `${name}（はずれ）` : name, label],
      // 押すと出る説明は、見つけるゲームが ON の間は出ない
      ...infoTexts(`${name} `, findGame ? null : info),
    ];
  });
}

function clearTexts({ features }: Ar360Config): Entry[] {
  const { findGame, completion } = features;
  if (!findGame || completion?.type !== 'message') return [];
  return [
    ['見出し', completion.heading],
    ['文', completion.text],
    ['コード', completion.code ?? ''],
  ];
}

const photoTexts = ({ ui }: Ar360Config): Entry[] =>
  showsPhoto(ui.photo) ? [['写真の文字', ui.photoCaption ?? '']] : [];

function partTexts(part: ImageTrackingPart): Entry[] {
  switch (part.type) {
    case 'text':
      return [['文字', part.text], ...infoTexts('文字', part.info)];
    case 'shape':
      return infoTexts('3D の形', part.info);
    case 'image':
      return infoTexts('画像', part.info);
    case 'card':
      return [
        ['解説カードの見出し', part.heading],
        ['解説カードの文', part.text],
        ...part.links.map(({ label, url }): Entry => ['リンク', lines(label, url)]),
      ];
    case 'character':
      return part.lines.map((line) => ['吹き出し', line]);
    case 'link':
      return [['リンクのボタン', lines(part.label, part.url)]];
    case 'video':
    case 'slides':
    case 'narration':
      return [];
  }
}

function contents(config: Ar360Config | ImageTrackingConfig): [string, Entry[]][] {
  if (isImageTracking(config)) return [['画像の上に出る物', config.parts.flatMap(partTexts)]];
  return [
    ['置いた物', objectTexts(config)],
    ['クリアのカード', clearTexts(config)],
    ['記念写真', photoTexts(config)],
  ];
}

const lpTexts = ({ blocks }: Lp): Entry[] => blocks.flatMap(blockTexts);

/** 書き出した AR ページに出る、作る人が決めた文。ページに出ない文は入れない */
export function pageTexts(config: ArConfig): PageTextSection[] {
  const page: Entry[] = [
    ['ページの名前', config.title],
    ['ページの説明', config.description],
  ];
  const sections: [string, Entry[]][] = [
    ['ページ', page],
    ['開始画面', lpTexts(config.lp)],
    ...contents(config),
  ];
  return sections
    .map(([heading, entries]) => ({
      heading,
      items: entries
        .filter(([, text]) => text.trim() !== '')
        .map(([name, text]) => ({ name, text, placeholder: isPlaceholder(text) })),
    }))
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
