import { describe, expect, it } from 'vitest';
import {
  addUsage,
  costUsd,
  EMPTY_USAGE,
  isZeroUsage,
  usageFromApi,
  usageFromModelUsage,
  usageSince,
} from './usage';

const usage = (
  inputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  cacheWrite1hTokens: number,
  outputTokens: number,
) => ({ inputTokens, cacheReadTokens, cacheWriteTokens, cacheWrite1hTokens, outputTokens });

describe('costUsd', () => {
  it('100 万トークンあたり 入力 $4・キャッシュの読み込み $0.20・書き込み 5 分 $5 / 1 時間 $8・出力 $20 で計算する', () => {
    expect(costUsd(usage(1_000_000, 0, 0, 0, 0))).toBeCloseTo(4, 10);
    expect(costUsd(usage(0, 1_000_000, 0, 0, 0))).toBeCloseTo(0.2, 10);
    expect(costUsd(usage(0, 0, 1_000_000, 0, 0))).toBeCloseTo(5, 10);
    expect(costUsd(usage(0, 0, 1_000_000, 1_000_000, 0))).toBeCloseTo(8, 10);
    expect(costUsd(usage(0, 0, 0, 0, 1_000_000))).toBeCloseTo(20, 10);
  });

  it('区分を足し合わせ、書き込みは 1 時間の分を除いた残りを 5 分の値段にする', () => {
    // 4 + 0.2 + (5×0.5 + 8×0.5) + 20 = 30.7（各 100 万、書き込みは 100 万のうち半分が 1 時間）
    expect(costUsd(usage(1_000_000, 1_000_000, 1_000_000, 500_000, 1_000_000))).toBeCloseTo(
      30.7,
      10,
    );
  });

  it('0 なら $0', () => {
    expect(costUsd(EMPTY_USAGE)).toBe(0);
    expect(EMPTY_USAGE).toEqual(usage(0, 0, 0, 0, 0));
  });
});

describe('addUsage', () => {
  it('区分ごとに足す', () => {
    expect(addUsage(usage(1, 2, 3, 4, 5), usage(10, 20, 30, 40, 50))).toEqual(
      usage(11, 22, 33, 44, 55),
    );
  });
});

describe('isZeroUsage', () => {
  it('すべての区分が 0 のときだけ true', () => {
    expect(isZeroUsage(EMPTY_USAGE)).toBe(true);
    expect(isZeroUsage(usage(1, 0, 0, 0, 0))).toBe(false);
    expect(isZeroUsage(usage(0, 1, 0, 0, 0))).toBe(false);
    expect(isZeroUsage(usage(0, 0, 1, 0, 0))).toBe(false);
    expect(isZeroUsage(usage(0, 0, 0, 1, 0))).toBe(false);
    expect(isZeroUsage(usage(0, 0, 0, 0, 1))).toBe(false);
  });
});

describe('usageFromApi', () => {
  it('API の usage を 4 区分にし、1 時間のキャッシュの書き込みを分けて持つ', () => {
    expect(
      usageFromApi({
        input_tokens: 10,
        output_tokens: 20,
        cache_read_input_tokens: 30,
        cache_creation_input_tokens: 40,
        cache_creation: { ephemeral_5m_input_tokens: 25, ephemeral_1h_input_tokens: 15 },
      }),
    ).toEqual(usage(10, 30, 40, 15, 20));
  });

  it('キャッシュの項目が無い・null なら 0', () => {
    expect(usageFromApi({ input_tokens: 7, output_tokens: 8 })).toEqual(usage(7, 0, 0, 0, 8));
    expect(
      usageFromApi({
        input_tokens: 7,
        output_tokens: 8,
        cache_read_input_tokens: null,
        cache_creation_input_tokens: null,
        cache_creation: null,
      }),
    ).toEqual(usage(7, 0, 0, 0, 8));
    expect(
      usageFromApi({
        input_tokens: 7,
        output_tokens: 8,
        cache_creation_input_tokens: 9,
        cache_creation: {},
      }),
    ).toEqual(usage(7, 0, 9, 0, 8));
  });
});

describe('usageFromModelUsage', () => {
  it('モデルごとの累計を足し合わせる', () => {
    expect(
      usageFromModelUsage({
        'claude-opus-5-5': {
          inputTokens: 1,
          outputTokens: 2,
          cacheReadInputTokens: 3,
          cacheCreationInputTokens: 4,
          cacheCreationEphemeral1hInputTokens: 1,
        },
        'claude-haiku-5-5': {
          inputTokens: 10,
          outputTokens: 20,
          cacheReadInputTokens: 30,
          cacheCreationInputTokens: 40,
        },
      }),
    ).toEqual(usage(11, 33, 44, 1, 22));
  });

  it('モデルが無ければ 0', () => {
    expect(usageFromModelUsage({})).toEqual(EMPTY_USAGE);
  });
});

describe('usageSince', () => {
  it('前回の累計が無ければ、いまの累計をそのまま返す', () => {
    expect(usageSince(usage(5, 6, 7, 1, 8), null)).toEqual(usage(5, 6, 7, 1, 8));
  });

  it('前回の累計からの差を返す（同じ値なら 0）', () => {
    expect(usageSince(usage(15, 16, 17, 2, 18), usage(5, 6, 7, 1, 8))).toEqual(
      usage(10, 10, 10, 1, 10),
    );
    expect(usageSince(usage(5, 6, 7, 1, 8), usage(5, 6, 7, 1, 8))).toEqual(EMPTY_USAGE);
  });

  it.each([
    ['入力', usage(4, 6, 7, 1, 8)],
    ['キャッシュの読み込み', usage(5, 5, 7, 1, 8)],
    ['キャッシュの書き込み', usage(5, 6, 6, 1, 8)],
    ['1 時間の書き込み', usage(5, 6, 7, 0, 8)],
    ['出力', usage(5, 6, 7, 1, 7)],
  ])('%sが前回より減っていたら、引き継がれなかったものとして全部を返す', (_, current) => {
    expect(usageSince(current, usage(5, 6, 7, 1, 8))).toEqual(current);
  });
});
