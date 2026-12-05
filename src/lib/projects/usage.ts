import type { Usage } from './types';

export const EMPTY_USAGE: Usage = {
  inputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  cacheWrite1hTokens: 0,
  outputTokens: 0,
};

/** claude-opus-5-5 の API の料金（米ドル / 100 万トークン） */
const PRICE_PER_MTOK = {
  input: 4,
  cacheRead: 0.2,
  cacheWrite5m: 5,
  cacheWrite1h: 8,
  output: 20,
};

export function costUsd(usage: Usage): number {
  const cacheWrite5m = usage.cacheWriteTokens - usage.cacheWrite1hTokens;
  return (
    (usage.inputTokens * PRICE_PER_MTOK.input +
      usage.cacheReadTokens * PRICE_PER_MTOK.cacheRead +
      cacheWrite5m * PRICE_PER_MTOK.cacheWrite5m +
      usage.cacheWrite1hTokens * PRICE_PER_MTOK.cacheWrite1h +
      usage.outputTokens * PRICE_PER_MTOK.output) /
    1_000_000
  );
}

const KEYS = Object.keys(EMPTY_USAGE) as (keyof Usage)[];

export function addUsage(a: Usage, b: Usage): Usage {
  return Object.fromEntries(KEYS.map((k) => [k, a[k] + b[k]])) as Usage;
}

/** Messages API の返答の usage */
export type ApiUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_creation?: {
    ephemeral_5m_input_tokens?: number;
    ephemeral_1h_input_tokens?: number;
  } | null;
};

export function usageFromApi(raw: ApiUsage): Usage {
  return {
    inputTokens: raw.input_tokens,
    cacheReadTokens: raw.cache_read_input_tokens ?? 0,
    cacheWriteTokens: raw.cache_creation_input_tokens ?? 0,
    cacheWrite1hTokens: raw.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    outputTokens: raw.output_tokens,
  };
}

/** 区分ごとに大きい方。Claude Code は 1 回の返答をブロックごとのメッセージに分けて送り、それぞれに usage が付くため */
export function maxUsage(a: Usage, b: Usage): Usage {
  return Object.fromEntries(KEYS.map((k) => [k, Math.max(a[k], b[k])])) as Usage;
}
