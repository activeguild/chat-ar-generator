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

// 仕様書 futuristic-ui.md の R6。文字色と、その文字が載り得る背景色の組（4.5:1）
const TEXT_PAIRS: [text: string, background: string][] = [
  ['color-text', 'color-bg'],
  ['color-text', 'color-surface'],
  ['color-text', 'color-surface-raised'],
  ['color-text-muted', 'color-bg'],
  ['color-text-muted', 'color-surface'],
  ['color-text-muted', 'color-surface-raised'],
  ['color-accent', 'color-bg'],
  ['color-accent', 'color-surface'],
  ['color-accent', 'color-surface-raised'],
  ['color-accent-strong', 'color-surface'],
  ['color-accent-2', 'color-surface'],
  ['color-accent-2', 'color-surface-raised'],
  ['color-on-accent', 'color-accent'],
  ['color-on-accent', 'color-accent-strong'],
  ['color-error', 'color-bg'],
  ['color-error', 'color-surface'],
  ['color-error', 'color-surface-raised'],
  ['color-success', 'color-surface'],
  ['color-text', 'color-stage'],
  ['color-stage-text', 'color-stage'],
  ['color-disabled-text', 'color-disabled-bg'],
];

// アイコン・操作できる要素の枠線・フォーカスのリングと、それが載る背景色の組（3:1）
const NON_TEXT_PAIRS: [part: string, background: string][] = [
  ['color-border-strong', 'color-bg'],
  ['color-border-strong', 'color-surface'],
  ['color-border-strong', 'color-surface-raised'],
  ['color-accent', 'color-bg'],
  ['color-accent', 'color-surface'],
  ['color-accent', 'color-surface-raised'],
  ['color-accent', 'color-stage'],
  ['color-accent-2', 'color-surface'],
  ['color-error', 'color-surface'],
  ['color-success', 'color-surface'],
];

describe('デザイントークンのコントラスト比', () => {
  it.each(TEXT_PAIRS)('文字 %s on %s は 4.5:1 以上', (text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT_PAIRS)('アイコン・枠線・リング %s on %s は 3:1 以上', (part, background) => {
    expect(contrast(color(part), color(background))).toBeGreaterThanOrEqual(3);
  });

  it('計算式は WCAG の値と一致する（黒と白は 21:1、同じ色は 1:1）', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#336699', '#336699')).toBeCloseTo(1, 5);
  });
});
