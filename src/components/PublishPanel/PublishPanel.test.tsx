import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { ApiError, downloadZip, NETWORK_ERROR } from '../../lib/api/projects';
import { exampleConfig } from '../../lib/ar360/examples';
import { PublishPanel } from './PublishPanel';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/projects')>()),
  downloadZip: vi.fn(),
  fetchDateMarks: vi.fn(async () => ({ version: 0, marks: [] })),
}));

const picture = { kind: 'scene', file: 'scene-beach-day.jpg' } as const;
const poster = { title: '宝探し', color: '#e52e2e', textColor: '#ffffff', picture };
const config = exampleConfig('starHunt');
const TEXTS = '公開の前に、文を確かめる';
const PRINT = '印刷用の QR コードを作る';
const EMBED = 'サイトに埋め込むコードを作る';
const CARD = 'リンクを送ったときのカードを付ける';
const ANNOUNCE = '告知の文を作る';

const embedCode = async () => {
  const summary = screen.getByText(EMBED);
  await userEvent.click(summary);
  await userEvent.type(
    within(summary.closest('details') as HTMLElement).getByRole('textbox', {
      name: '置いた先の URL',
    }),
    'https://example.com/{Enter}',
  );
  return screen.getByRole<HTMLTextAreaElement>('textbox', { name: '埋め込むコード' }).value;
};

describe('PublishPanel', () => {
  it('ZIP の上に文を確かめる欄、下に印刷・埋め込み・カード・告知の文の欄を、閉じてこの順に並べる', () => {
    render(
      <PublishPanel
        open
        updating={false}
        projectId="p1"
        version={1}
        poster={poster}
        config={config}
      />,
    );
    const boxes = [...document.querySelectorAll('details')];
    expect(boxes.map((d) => d.querySelector('summary')?.textContent)).toEqual([
      TEXTS,
      PRINT,
      EMBED,
      CARD,
      ANNOUNCE,
    ]);
    for (const box of boxes) expect(box).not.toHaveAttribute('open');
    const zip = screen.getByRole('button', { name: 'ZIP でダウンロード' });
    expect(boxes[0]?.nextElementSibling).toContainElement(zip);
    expect(boxes[1]?.previousElementSibling).toContainElement(zip);
  });

  it('埋め込むコードに AR のタイトルを渡す', async () => {
    render(
      <PublishPanel
        open
        updating={false}
        projectId="p1"
        version={1}
        poster={poster}
        config={config}
      />,
    );
    expect(await embedCode()).toContain(' title="宝探し" ');
  });

  it('設定を読めないときは、文を確かめる欄・カードの欄・告知の文の欄を出さず、埋め込むコードのタイトルを「AR」にする', async () => {
    render(<PublishPanel open updating={false} projectId="p1" version={1} config={null} />);
    expect(screen.queryByText(CARD)).toBeNull();
    expect(screen.queryByText(TEXTS)).toBeNull();
    expect(screen.queryByText(ANNOUNCE)).toBeNull();
    expect(screen.getByText(PRINT)).toBeInTheDocument();
    expect(await embedCode()).toContain(' title="AR" ');
  });

  it('返答を待っている間は、告知の文をコピーさせない', async () => {
    render(<PublishPanel open updating={true} projectId="p1" version={1} config={config} />);
    const summary = screen.getByText(ANNOUNCE);
    await userEvent.click(summary);
    await userEvent.type(
      within(summary.closest('details') as HTMLElement).getByRole('textbox', {
        name: '置いた先の URL',
      }),
      'https://example.com/{Enter}',
    );
    expect(screen.getByRole('button', { name: '短い文をコピー' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'くわしい文をコピー' })).toBeDisabled();
  });

  it('仮の文が残っていても、ZIP は押せる', () => {
    render(
      <PublishPanel
        open
        updating={false}
        projectId="p1"
        version={1}
        config={{ ...config, title: '〇〇店' }}
      />,
    );
    expect(screen.getByText('確かめる所 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ZIP でダウンロード' })).toBeEnabled();
  });

  describe('ZIP のダウンロード', () => {
    const NOTE =
      'Web サーバー（HTTPS）に置くと、スマホで開けます。ファイルを直接開いても動きません';

    beforeEach(() => {
      vi.mocked(downloadZip).mockReset();
    });

    function stubSave() {
      const create = vi.fn(() => 'blob:zip');
      const revoke = vi.fn();
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
      );
      const clicked: HTMLAnchorElement[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        clicked.push(this);
      });
      return { create, revoke, clicked };
    }

    it('ボタンと、置き方の案内を出す', () => {
      render(<PublishPanel open updating={false} projectId="p1" version={2} config={null} />);
      const button = screen.getByRole('button', { name: 'ZIP でダウンロード' });
      expect(button).toHaveAttribute('type', 'button');
      expect(button).toBeEnabled();
      expect(iconOf(button)).toBe('download');
      expect(screen.getByText(NOTE)).toHaveClass('note');
    });

    it('押すと受け取るまで押せなくし、受け取った ZIP を ar-<ID>.zip で保存する', async () => {
      const { create, clicked } = stubSave();
      const blob = new Blob(['zip']);
      let resolve: (value: Blob) => void = () => {};
      vi.mocked(downloadZip).mockReturnValue(
        new Promise((r) => {
          resolve = r;
        }),
      );
      render(<PublishPanel open updating={false} projectId="p1" version={2} config={null} />);
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      const waiting = screen.getByRole('button', { name: 'ダウンロードしています…' });
      expect(waiting).toBeDisabled();
      expect(vi.mocked(downloadZip).mock.calls[0]?.[0]).toBe('p1');
      expect(vi.mocked(downloadZip).mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal);
      resolve(blob);
      expect(await screen.findByRole('button', { name: 'ZIP でダウンロード' })).toBeEnabled();
      expect(create).toHaveBeenCalledWith(blob);
      expect(clicked.map((a) => [a.download, a.getAttribute('href')])).toEqual([
        ['ar-p1.zip', 'blob:zip'],
      ]);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('保存に使った URL はすぐには捨てず、次のダウンロードと閉じたときに捨てる', async () => {
      const { create, revoke } = stubSave();
      create.mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second');
      vi.mocked(downloadZip).mockResolvedValue(new Blob(['zip']));
      const { unmount } = render(
        <PublishPanel open updating={false} projectId="p1" version={2} config={null} />,
      );
      const button = screen.getByRole('button', { name: 'ZIP でダウンロード' });
      await userEvent.click(button);
      await screen.findByRole('button', { name: 'ZIP でダウンロード' });
      expect(create).toHaveBeenCalledTimes(1);
      expect(revoke).not.toHaveBeenCalled();
      await userEvent.click(button);
      await screen.findByRole('button', { name: 'ZIP でダウンロード' });
      expect(create).toHaveBeenCalledTimes(2);
      expect(revoke.mock.calls).toEqual([['blob:first']]);
      unmount();
      expect(revoke.mock.calls).toEqual([['blob:first'], ['blob:second']]);
    });

    it('失敗したら文言を出してボタンを戻し、押し直すと文言を消す', async () => {
      stubSave();
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const cause = new ApiError('AR ページを書き出している途中です', 409);
      vi.mocked(downloadZip).mockRejectedValueOnce(cause);
      render(<PublishPanel open updating={false} projectId="p1" version={2} config={null} />);
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'AR ページを書き出している途中です',
      );
      expect(screen.getByRole('alert')).toHaveClass('error');
      expect(log).toHaveBeenCalledWith(cause);
      expect(screen.getByRole('button', { name: 'ZIP でダウンロード' })).toBeEnabled();

      vi.mocked(downloadZip).mockResolvedValueOnce(new Blob(['zip']));
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      await screen.findByRole('button', { name: 'ZIP でダウンロード' });
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('ApiError でない失敗は定型の文言にする', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(downloadZip).mockRejectedValueOnce(new Error('boom'));
      render(<PublishPanel open updating={false} projectId="p1" version={2} config={null} />);
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(NETWORK_ERROR);
    });

    it('待っている間に閉じたら通信を中断し、中断を誤りとして扱わない', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      let signal: AbortSignal | undefined;
      vi.mocked(downloadZip).mockImplementation(
        (_id, s) =>
          new Promise((_resolve, reject) => {
            signal = s;
            s?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      );
      const { unmount } = render(
        <PublishPanel open updating={false} projectId="p1" version={2} config={null} />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      unmount();
      expect(signal?.aborted).toBe(true);
      await Promise.resolve();
      expect(log).not.toHaveBeenCalled();
    });
  });
});
