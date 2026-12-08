import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { EMPTY_USAGE } from '../../lib/projects/usage';
import { formatUsd, UsageSummary } from './UsageSummary';

const usage = {
  inputTokens: 12_345,
  cacheReadTokens: 234_567,
  cacheWriteTokens: 34_567,
  cacheWrite1hTokens: 0,
  outputTokens: 1_234,
};

const row = (label: string) => {
  const term = screen.getByText(label, { selector: 'dt' });
  return term.nextElementSibling;
};

const open = async () => {
  await userEvent.click(screen.getByText('Claude の使用量', { selector: 'summary' }));
};

describe('UsageSummary', () => {
  it('閉じているあいだは金額の 1 行だけが見え、内訳と注記は見えない', () => {
    render(<UsageSummary usage={usage} backend="claude-code" />);
    const summary = screen.getByText('Claude の使用量', { selector: 'summary' });
    expect(summary).toBeVisible();
    expect(summary).toHaveTextContent('Claude の使用量 $0.294');
    expect(row('入力')).not.toBeVisible();
    expect(screen.getByText(/API で払った場合の目安です/)).not.toBeVisible();
  });

  it('要約を押すと開き、もう一度押すと閉じる', async () => {
    render(<UsageSummary usage={usage} backend="api" />);
    await open();
    expect(row('入力')).toBeVisible();
    await open();
    expect(row('入力')).not.toBeVisible();
  });

  it('合計の金額と 4 区分のトークン数を出す（API の経路）', async () => {
    render(<UsageSummary usage={usage} backend="api" />);
    await open();
    const box = screen.getByRole('region', { name: 'Claude の使用量' });
    // 12345×4 + 234567×0.2 + 34567×5 + 1234×20 = 293,808.4（100 万トークンあたりの値段）→ $0.294
    expect(within(box).getByText('$0.294')).toBeInTheDocument();
    expect(row('入力')).toHaveTextContent('12,345 トークン');
    expect(row('キャッシュの読み込み')).toHaveTextContent('234,567 トークン');
    expect(row('キャッシュの書き込み')).toHaveTextContent('34,567 トークン');
    expect(row('出力')).toHaveTextContent('1,234 トークン');
    expect(box).not.toHaveTextContent('目安');
  });

  it('Claude Code の経路では、実際の請求ではない目安だと書く', async () => {
    render(<UsageSummary usage={usage} backend="claude-code" />);
    await open();
    const box = screen.getByRole('region', { name: 'Claude の使用量' });
    expect(box).toHaveTextContent(
      'API で払った場合の目安です。Claude Code のログインで動いているため、実際の請求ではありません',
    );
  });

  it('0 なら $0.000 と 0 トークン', async () => {
    render(<UsageSummary usage={EMPTY_USAGE} backend="api" />);
    await open();
    expect(screen.getByText('$0.000')).toBeInTheDocument();
    for (const label of ['入力', 'キャッシュの読み込み', 'キャッシュの書き込み', '出力']) {
      expect(row(label)).toHaveTextContent(/^0 トークン$/);
    }
  });
});

describe('formatUsd', () => {
  it('1 ドル未満は小数 3 桁、1 ドル以上は小数 2 桁', () => {
    expect(formatUsd(0)).toBe('$0.000');
    expect(formatUsd(0.0123)).toBe('$0.012');
    expect(formatUsd(0.9994)).toBe('$0.999');
    expect(formatUsd(0.9996)).toBe('$1.00');
    expect(formatUsd(1)).toBe('$1.00');
    expect(formatUsd(12.345)).toBe('$12.35');
  });
});
