import { describe, expect, it } from 'vitest';
import { addUsage, costUsd, EMPTY_USAGE, maxUsage, usageFromApi } from './usage';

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

describe('maxUsage', () => {
  it('区分ごとに大きい方を取る', () => {
    expect(maxUsage(usage(1, 20, 3, 40, 5), usage(10, 2, 30, 4, 50))).toEqual(
      usage(10, 20, 30, 40, 50),
    );
  });
});
