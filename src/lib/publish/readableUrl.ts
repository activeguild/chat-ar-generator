/** % の形で書いた、半角でない文字の続き */
const ENCODED = /(?:%[89a-f][0-9a-f])+/gi;

/** JIS の第 1・第 2 水準の漢字（EUC-JP の 16〜84 区）。「髙」「﨑」「𠮷」のような、よく似た別の字を含まない */
function commonKanji(): string {
  const bytes: number[] = [];
  for (let row = 0xb0; row <= 0xf4; row += 1) {
    for (let cell = 0xa1; cell <= 0xfe; cell += 1) bytes.push(row, cell);
  }
  // 字の割り当てが無い所は U+FFFD になる
  return new TextDecoder('euc-jp').decode(Uint8Array.from(bytes)).replaceAll('\uFFFD', '');
}

/**
 * 元の文字で書く文字。全角の英数字・半角のカタカナ・分かれた濁点・見えない文字・似た字のある「〇」「ヾ」などは、
 * 見たとおりに打っても別の URL になるので入れない
 * 半角の文字のすぐ後の「ー」「・」も、「-」「･」と見分けられないので戻さない
 */
const TYPEABLE = new RegExp(`^(?![・ー])[ぁ-ゖゝゞァ-ヺ・ー々〆${commonKanji()}]+$`, 'u');

function decodeRun(encoded: string): string {
  const bytes = encoded.slice(1).split('%');
  // 既定では先頭の BOM が黙って消え、% の形と違う URL になる
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const text = decoder.decode(Uint8Array.from(bytes, (byte) => Number.parseInt(byte, 16)));
  return TYPEABLE.test(text) ? text : encoded;
}

/** 紙や画像に書く、人が読んで打てる形の URL（docs/specs/readable-url.md）。リンクや QR コードには使わない */
export const readableUrl = (url: string): string => url.replace(ENCODED, decodeRun);
