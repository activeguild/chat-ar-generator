/**
 * Claude から届く文字列に、UTF-8 の文字を Windows-1252 として読んだ形の文字化け（「ツアー」→「ãƒ„ã‚¢ãƒ¼」）が
 * 混じることがある（アプリの外、Claude Code かモデルの側で起きる）。アプリの入口で元の文字に戻す
 */

export const MOJIBAKE_ERROR = '文字化けした文字が含まれています。正しい文字で出し直してください。';

// UTF-8 に現れるのは 0xF4 まで（0xF5〜0xFF は使われないので、化けの始まりにも数えない）
const BYTE_OF = new Map<string | undefined, number>();
{
  const cp1252 = new TextDecoder('windows-1252');
  for (let byte = 0x80; byte <= 0xf4; byte++) BYTE_OF.set(cp1252.decode(Uint8Array.of(byte)), byte);
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

/** start から始まる化けを 1 文字分戻す（戻せなければ undefined）。UTF-8 の 1 文字は 2〜4 バイト */
function decodeAt(chars: string[], start: number): { text: string; length: number } | undefined {
  for (let length = 2; length <= 4; length++) {
    const bytes = Array.from({ length }, (_, k) => BYTE_OF.get(chars[start + k]));
    if (bytes.includes(undefined)) return undefined;
    try {
      return { text: utf8.decode(Uint8Array.from(bytes as number[])), length };
    } catch {
      // この長さでは UTF-8 にならない。1 バイト長くして試す
    }
  }
  return undefined;
}

export function repairMojibake(text: string): string {
  const chars = Array.from(text);
  let repaired = '';
  let i = 0;
  while (i < chars.length) {
    const decoded = decodeAt(chars, i);
    repaired += decoded?.text ?? chars[i];
    i += decoded?.length ?? 1;
  }
  return repaired;
}

// 2 バイトの始まり（0xC2〜0xDF）は続きが 1 つあれば必ず戻せるので、残り得るのは 3・4 バイトの始まりだけ
const isLead = (byte: number | undefined) => byte !== undefined && byte >= 0xe0;
const isContinuation = (byte: number | undefined) => byte !== undefined && byte <= 0xbf;

/** 戻した後も化けの始まりと続きの組が残っているか（途中が欠けていて戻せなかった） */
function hasBrokenMojibake(text: string): boolean {
  const bytes = Array.from(text, (c) => BYTE_OF.get(c));
  return bytes.some((byte, i) => isLead(byte) && isContinuation(bytes[i + 1]));
}

type RepairResult = { ok: true; value: unknown } | { ok: false };

/** ツールの引数の文字列をすべて戻す。戻せない化けが残れば ok: false（Claude に出し直させる） */
export function repairInput(input: unknown): RepairResult {
  let broken = false;
  const walk = (value: unknown): unknown => {
    if (typeof value === 'string') {
      const repaired = repairMojibake(value);
      if (hasBrokenMojibake(repaired)) broken = true;
      return repaired;
    }
    if (Array.isArray(value)) return value.map(walk);
    if (typeof value === 'object' && value !== null) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item)]));
    }
    return value;
  };
  const value = walk(input);
  return broken ? { ok: false } : { ok: true, value };
}
