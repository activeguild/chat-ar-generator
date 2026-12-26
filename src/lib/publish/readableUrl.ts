/** % の形で書いた、半角でない文字の続き */
const ENCODED = /(?:%[89a-f][0-9a-f])+/gi;
/** 見えない・打てない文字（制御文字・空白・ゼロ幅の文字・絵文字の形を変える印など） */
const UNSEEN = /[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}]/u;
/** 濁点・アクセントなど、前の文字に付く記号。続きの頭にあると、前の半角の文字と合わさって別の URL になる */
const JOINS_BEFORE = /^\p{M}/u;

function decodeRun(encoded: string): string {
  const bytes = encoded.slice(1).split('%');
  const text = new TextDecoder().decode(
    Uint8Array.from(bytes, (byte) => Number.parseInt(byte, 16)),
  );
  // 打った文字は濁点が合わさった形（NFC）で送られる。同じ URL に戻らない文字は、元の文字で書かない
  const typed = encodeURIComponent(text.normalize('NFC'));
  const same = typed === encoded.toUpperCase();
  return same && !UNSEEN.test(text) && !JOINS_BEFORE.test(text) ? text : encoded;
}

/** 紙や画像に書く、人が読んで打てる形の URL（docs/specs/readable-url.md）。リンクや QR コードには使わない */
export const readableUrl = (url: string): string => url.replace(ENCODED, decodeRun);
