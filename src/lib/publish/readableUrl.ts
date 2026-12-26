/** % の形で書いた、半角でない文字の続き */
const ENCODED = /(?:%[89a-f][0-9a-f])+/gi;
/**
 * 元の文字で書く文字（ひらがな・全角のカタカナ・漢字と、「ー」「・」「々」「〆」「ゝ」「ゞ」「ヽ」「ヾ」）。
 * 全角の英数字・半角のカタカナ・分かれた濁点・見えない文字・似た字のある「〇」「﨑」などは、見たとおりに打っても別の URL になるので入れない
 */
const TYPEABLE = /^[ぁ-ゖゝゞァ-ヺ・ーヽヾ々〆\u3400-\u4DBF\u4E00-\u9FFF\u{20000}-\u{2A6DF}]+$/u;

function decodeRun(encoded: string): string {
  const bytes = encoded.slice(1).split('%');
  // 既定では先頭の BOM が黙って消え、% の形と違う URL になる
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  const text = decoder.decode(Uint8Array.from(bytes, (byte) => Number.parseInt(byte, 16)));
  return TYPEABLE.test(text) ? text : encoded;
}

/** 紙や画像に書く、人が読んで打てる形の URL（docs/specs/readable-url.md）。リンクや QR コードには使わない */
export const readableUrl = (url: string): string => url.replace(ENCODED, decodeRun);
