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

export function isZeroUsage(usage: Usage): boolean {
  return KEYS.every((k) => usage[k] === 0);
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

/** Agent SDK の result の modelUsage（モデルごとの累計） */
export type ModelUsageLike = {
  inputTokens: number;
  outputTokens: number;
  cacheReadInputTokens: number;
  cacheCreationInputTokens: number;
  cacheCreationEphemeral1hInputTokens?: number;
};

export function usageFromModelUsage(models: Record<string, ModelUsageLike>): Usage {
  return Object.values(models).reduce<Usage>(
    (sum, m) =>
      addUsage(sum, {
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cacheReadInputTokens,
        cacheWriteTokens: m.cacheCreationInputTokens,
        cacheWrite1hTokens: m.cacheCreationEphemeral1hInputTokens ?? 0,
        outputTokens: m.outputTokens,
      }),
    EMPTY_USAGE,
  );
}

/**
 * Claude Code の会話の累計 current のうち、前回の累計 previous より後に増えた分。
 * 会話を引き継ぐと累計も引き継がれるが、引き継がれずに 0 から数え直すこともあるので、
 * どれかが減っていたら数え直したものとして全部を返す
 */
export function usageSince(current: Usage, previous: Usage | null): Usage {
  if (previous === null || KEYS.some((k) => current[k] < previous[k])) return current;
  return Object.fromEntries(KEYS.map((k) => [k, current[k] - previous[k]])) as Usage;
}
