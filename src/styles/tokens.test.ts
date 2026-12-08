// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./_variables.scss', import.meta.url), 'utf8');

const color = (name: string): string => {
  const line = source.split('\n').find((l) => l.startsWith(`$${name}: `));
  const value = /^\S+: (#[0-9a-f]{6});$/.exec(line ?? '')?.[1];
  if (value === undefined) throw new Error(`トークン $${name} が _variables.scss にない`);
  return value;
};

const channel = (value: number) => {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
  );
};

const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

// 仕様書 ui-refresh.md の R2。文字色と、その文字が載り得る背景色の組
const PAIRS: [text: string, background: string][] = [
  ['color-black', 'color-white'],
  ['color-black', 'color-gray-100'],
  ['color-gray-600', 'color-white'],
  ['color-gray-600', 'color-gray-100'],
  ['color-gray-600', 'color-disabled-bg'],
  ['color-error', 'color-white'],
  ['color-error', 'color-gray-100'],
  ['color-primary', 'color-white'],
  ['color-primary', 'color-gray-100'],
  ['color-white', 'color-primary'],
  ['color-white', 'color-primary-strong'],
  ['color-white', 'color-error'],
  ['color-primary-strong', 'color-gray-100'],
  ['color-gray-600', 'color-gray-200'],
  ['color-black', 'color-gray-200'],
  ['color-success', 'color-white'],
  ['color-success', 'color-gray-100'],
  ['color-white', 'color-stage'],
  ['color-stage-text', 'color-stage'],
  ['color-disabled-text', 'color-disabled-bg'],
];

describe('デザイントークンのコントラスト比', () => {
  it.each(PAIRS)('%s on %s は 4.5:1 以上', (text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it('計算式は WCAG の値と一致する（黒と白は 21:1、同じ色は 1:1）', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#336699', '#336699')).toBeCloseTo(1, 5);
  });
});
