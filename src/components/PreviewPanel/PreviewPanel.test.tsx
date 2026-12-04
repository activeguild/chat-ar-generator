import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PreviewPanel } from './PreviewPanel';

const share = {
  status: 'ready' as const,
  url: 'https://192.168.1.2:3000/ar/p1/',
  qr: 'data:image/png;base64,AA',
  secure: true,
};

describe('PreviewPanel', () => {
  it('書き出す前は案内を出し、iframe も共有も出さない', () => {
    render(<PreviewPanel projectId="p1" version={0} share={share} />);
    expect(screen.getByText('設定が決まると、ここにプレビューが出ます')).toBeInTheDocument();
    expect(screen.queryByTitle('AR のプレビュー')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('書き出した版のページを iframe で出す', () => {
    render(<PreviewPanel projectId="p1" version={3} share={null} />);
    const frame = screen.getByTitle('AR のプレビュー');
    expect(frame).toHaveAttribute('src', '/ar/p1/?v=3');
    expect(frame).toHaveAttribute(
      'allow',
      'camera; gyroscope; accelerometer; magnetometer; autoplay',
    );
    expect(screen.queryByText('スマホで開く')).toBeNull();
  });

  it('スマホで開く URL と QR を出す。HTTPS なら注意は出さない', () => {
    render(<PreviewPanel projectId="p1" version={1} share={share} />);
    expect(screen.getByRole('img', { name: 'スマホで開く QR コード' })).toHaveAttribute(
      'src',
      share.qr,
    );
    const link = screen.getByRole('link', { name: share.url });
    expect(link).toHaveAttribute('href', share.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.queryByText(/pnpm dev:https/)).toBeNull();
  });

  it('HTTP なら HTTPS で起動するよう案内する', () => {
    render(<PreviewPanel projectId="p1" version={1} share={{ ...share, secure: false }} />);
    const note = screen.getByText('pnpm dev:https').closest('p');
    expect(note).toHaveTextContent(
      'スマホのカメラとセンサーを使うには pnpm dev:https で起動してください',
    );
  });

  it('LAN に公開できていなければ、理由を出して URL と QR は出さない（書き出す前でも）', () => {
    for (const version of [0, 2]) {
      const { unmount } = render(
        <PreviewPanel
          projectId="p1"
          version={version}
          share={{ status: 'unavailable', reason: '3001 番を使えませんでした' }}
        />,
      );
      expect(
        screen.getByText('生成ページを LAN に公開できていません（3001 番を使えませんでした）'),
      ).toHaveClass('note');
      expect(screen.queryByRole('img')).toBeNull();
      expect(screen.queryByText('スマホで開く')).toBeNull();
      unmount();
    }
  });

  it('LAN のサーバーが起動中なら、書き出した後だけ準備中と出す', () => {
    const starting = { status: 'starting' } as const;
    const { unmount } = render(<PreviewPanel projectId="p1" version={1} share={starting} />);
    expect(screen.getByText('生成ページを LAN に公開する準備をしています')).toHaveClass('note');
    expect(screen.queryByRole('img')).toBeNull();
    unmount();
    render(<PreviewPanel projectId="p1" version={0} share={starting} />);
    expect(screen.queryByText(/準備をしています/)).toBeNull();
  });

  it('公開できているときは理由を出さない', () => {
    render(<PreviewPanel projectId="p1" version={1} share={share} />);
    expect(screen.queryByText(/公開できていません/)).toBeNull();
  });
});
