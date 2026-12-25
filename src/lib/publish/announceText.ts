import { type ArConfig, isImageTracking } from '../ar/config';

/** X に投稿できる長さ（xLength で数える） */
export const X_LIMIT = 280;
/** X は、URL を長さに関わらず短縮 URL の長さで数える */
const X_URL_LENGTH = 23;

const HTTP_URL = /https?:\/\/[!-~]+/g;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
/** 2 と数える文字。X が公開している twitter-text の設定（v3）で、1 と数える範囲に入らないもの */
const WIDE = /[\u1100-\u1FFF\u200E\u200F\u2020-\u2031\u2038-\u{10FFFF}]/u;

/** X の数え方の長さ。日本語は 2、組み合わせた絵文字も 1 つで 2（docs/specs/announce-text.md の「X の数え方」） */
export function xLength(text: string): number {
  let length = 0;
  const rest = text.normalize('NFC').replace(HTTP_URL, () => {
    length += X_URL_LENGTH;
    return '';
  });
  for (const { segment } of new Intl.Segmenter('ja').segment(rest)) {
    if (EMOJI.test(segment)) length += 2;
    else for (const character of segment) length += WIDE.test(character) ? 2 : 1;
  }
  return length;
}

export type AnnounceTexts = {
  /** X などに投稿する短い文 */
  short: string;
  /** 短い文に、説明・開催概要の一部が入り切らなかった */
  shortened: boolean;
  /** LINE・メール・Instagram に載せるくわしい文 */
  long: string;
};

/** まとまりの間を 1 行空ける。空のまとまりは詰める */
const paragraphs = (parts: string[]): string => parts.filter((part) => part !== '').join('\n\n');

const lines = (...parts: string[]): string => parts.filter((part) => part !== '').join('\n');

/** 書き出した内容を、そのまま貼れる告知の文に並べる。書いていないことは足さない */
export function announceTexts(config: ArConfig, url: string): AnnounceTexts {
  const { title, lp } = config;
  const description = config.description.trim();
  const rows = lp.blocks
    .flatMap((block) => (block.type === 'overview' ? block.rows : []))
    .map(({ label, value }) => `${label}: ${value.replaceAll('\n', '\n　')}`);
  const callouts = lp.blocks.flatMap((block) =>
    block.type === 'callout' ? [lines(`■ ${block.title}`, block.text.trim())] : [],
  );
  const tracking = isImageTracking(config);

  const shortOf = (about: string, shown: string[]) =>
    paragraphs([
      lines(title, about),
      lines(...shown),
      lines(
        tracking
          ? 'アプリ不要・スマホのブラウザで開き、対象の絵にかざすと体験できます'
          : 'アプリ不要・スマホのブラウザで体験できます',
        url,
      ),
    ]);
  const fits = (about: string, shown: string[]) => xLength(shortOf(about, shown)) <= X_LIMIT;
  const about = fits(description, []) ? description : '';
  let count = 0;
  while (count < rows.length && fits(about, rows.slice(0, count + 1))) count += 1;

  return {
    short: shortOf(about, rows.slice(0, count)),
    shortened: about !== description || count < rows.length,
    long: paragraphs([
      title,
      description,
      rows.length > 0 ? lines('■ 開催概要', ...rows) : '',
      ...callouts,
      lines(
        '■ 体験のしかた',
        tracking
          ? 'スマホで下の URL を開き、開始ボタンを押して、対象の絵（ポスターなど）にかざすと始まります。アプリは要りません'
          : 'スマホで下の URL を開き、開始ボタンを押すと始まります。アプリは要りません',
        url,
      ),
    ]),
  };
}
