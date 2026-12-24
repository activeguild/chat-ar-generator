import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';

vi.mock('../components/ProjectList/ProjectList', () => ({
  ProjectList: () => <p>一覧</p>,
}));

describe('トップページ', () => {
  it('ロゴを見出しにして、その下にプロジェクトの一覧を出す', () => {
    render(<Home />);

    const main = screen.getByRole('main');
    expect(main).toHaveClass('page', { exact: true });
    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Chat de AR チャットで AR を作る',
    });
    expect(within(heading).getByRole('img')).toBeVisible();
    expect(heading.compareDocumentPosition(screen.getByText('一覧'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
