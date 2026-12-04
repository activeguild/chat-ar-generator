import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';

vi.mock('../components/HealthStatus/HealthStatus', () => ({
  HealthStatus: () => <p>状態</p>,
}));

describe('トップページ', () => {
  it('見出しと状態の表示をカードに入れて出す', () => {
    render(<Home />);

    expect(screen.getByRole('main')).toHaveClass('page', { exact: true });
    const heading = screen.getByRole('heading', { level: 1, name: 'ar-studio' });
    expect(heading).toHaveClass('title', { exact: true });
    expect(heading.parentElement).toHaveClass('card', { exact: true });
    expect(heading.parentElement).toContainElement(screen.getByText('状態'));
  });
});
