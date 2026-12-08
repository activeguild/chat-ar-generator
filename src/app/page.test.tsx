import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';

vi.mock('../components/ProjectList/ProjectList', () => ({
  ProjectList: () => <p>一覧</p>,
}));

describe('トップページ', () => {
  it('見出しとプロジェクトの一覧をカードに入れて出す', () => {
    render(<Home />);

    expect(screen.getByRole('main')).toHaveClass('page', { exact: true });
    const heading = screen.getByRole('heading', { level: 1, name: 'チャットで 360 度 AR を作る' });
    expect(heading).toHaveClass('title', { exact: true });
    expect(heading.parentElement).toHaveClass('card', { exact: true });
    expect(heading.parentElement).toContainElement(screen.getByText('一覧'));
  });
});
