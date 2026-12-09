import { z } from 'zod';

/**
 * Claude から届く文字列に、UTF-8 の文字を Windows-1252 として読んだ形の文字化け（「ツアー」→「ãƒ„ã‚¢ãƒ¼」）が
 * 混じることがある（アプリの外、Claude Code かモデルの側で起きる）。アプリの入口で元の文字に戻す。
 * 戻せない並び（途中が欠けたもの・化けていない文字列）はそのまま残す（正しいラテン文字の文と区別できないため）
 */

// UTF-8 に現れるのは 0xF4 まで（0xF5〜0xFF は使われない）
const BYTE_OF = new Map<string | undefined, number>();
{
  const cp1252 = new TextDecoder('windows-1252');
  for (let byte = 0x80; byte <= 0xf4; byte++) BYTE_OF.set(cp1252.decode(Uint8Array.of(byte)), byte);
}

// 失敗を例外にせず U+FFFD に置き換える。BOM（U+FEFF）も 1 文字として残す
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });

// 2 バイトの化けは、Â・Ã で始まるもの（° × é などの化け）だけを戻す。それ以外（«ÉTÉ» の É» など）は
// 正しいラテン文字の並びと区別できず、日本語の文で 2 バイトの化けが出るのはほぼこの 2 つのため
const TWO_BYTE_LEADS = new Set([0xc2, 0xc3]);

type Decoded = { text: string; length: number };

/** start から始まる化けを 1 文字分戻す（戻せなければ undefined）。UTF-8 の 1 文字は 2〜4 バイト */
function decodeAt(chars: string[], start: number): Decoded | undefined {
  for (let length = 2; length <= 4; length++) {
    const bytes = Array.from({ length }, (_, k) => BYTE_OF.get(chars[start + k]));
    if (bytes.includes(undefined)) return undefined;
    const text = utf8.decode(Uint8Array.from(bytes as number[]));
    if (text.includes('\ufffd')) continue;
    return length === 2 && !TWO_BYTE_LEADS.has(bytes[0] as number) ? undefined : { text, length };
  }
  return undefined;
}

/**
 * 英小文字の直後の、1 文字だけの 3・4 バイトの化けは、正しいラテン文字の文（「Café……」の é…… など）とみなす。
 * バイトの並びは同じで（é…… は「酅」になる）、よく使う漢字にも同じ並びになるものが多く、前後で見分けるしかない
 */
function looksLatin(previous: string | undefined, decoded: Decoded[]): boolean {
  return (
    decoded.length === 1 && (decoded[0] as Decoded).length >= 3 && /^[a-z]$/.test(previous ?? '')
  );
}

export function repairMojibake(text: string): string {
  const chars = Array.from(text);
  let repaired = '';
  let i = 0;
  while (i < chars.length) {
    const start = i;
    const decoded: Decoded[] = [];
    for (let next = decodeAt(chars, i); next !== undefined; next = decodeAt(chars, i)) {
      decoded.push(next);
      i += next.length;
    }
    if (decoded.length === 0) {
      repaired += chars[i];
      i += 1;
    } else if (looksLatin(chars[start - 1], decoded)) {
      repaired += chars.slice(start, i).join('');
    } else {
      repaired += decoded.map((d) => d.text).join('');
    }
  }
  return repaired;
}

/** 値の中の文字列をすべて戻す（入れ子の配列・オブジェクトも。文字列以外はそのまま） */
export function repairStrings(value: unknown): unknown {
  if (typeof value === 'string') return repairMojibake(value);
  if (Array.isArray(value)) return value.map(repairStrings);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, repairStrings(item)]),
    );
  }
  return value;
}

/**
 * Agent SDK のツールに渡す shape の各項目を、文字化けを戻してから検証するようにする。
 * SDK はハンドラを呼ぶ前にこの shape で引数を検証するため、そのままだと化けて長くなった文字列
 * （1 文字が 3 文字になる）が文字数の上限で弾かれ、ハンドラで戻す前に落ちる
 */
export function repairingShape(shape: z.ZodRawShape): z.ZodRawShape {
  return Object.fromEntries(
    Object.entries(shape).map(([key, schema]) => [key, z.preprocess(repairStrings, schema)]),
  );
}
