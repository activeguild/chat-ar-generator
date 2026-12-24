import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { stubMatchMedia } from '../../../test/matchMedia';
import { ApiError, downloadZip, NETWORK_ERROR } from '../../lib/api/projects';
import { PreviewPanel } from './PreviewPanel';

vi.mock('../../lib/api/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api/projects')>()),
  downloadZip: vi.fn(),
}));

const share = {
  status: 'ready' as const,
  url: 'https://192.168.1.2:3000/ar/p1/',
  qr: 'data:image/png;base64,AA',
  secure: true,
};

describe('PreviewPanel', () => {
  it('書き出す前は案内を出し、iframe も切り替えも共有も出さない', () => {
    render(<PreviewPanel projectId="p1" version={0} share={share} />);
    expect(screen.getByText('設定が決まると、ここにプレビューが出ます')).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('group', { name: 'プレビューの切り替え' })).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText('印刷用の QR コードを作る')).toBeNull();
    expect(screen.queryByText('サイトに埋め込むコードを作る')).toBeNull();
  });

  it('書き出した後は、ZIP の次に印刷用の QR コードの欄を閉じて出す', () => {
    render(<PreviewPanel projectId="p1" version={1} share={null} />);
    const details = screen.getByText('印刷用の QR コードを作る').closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(
      screen.getByRole('button', { name: 'ZIP でダウンロード' }).parentElement?.nextElementSibling,
    ).toBe(details);
  });

  it('印刷用の QR コードの次に、埋め込むコードの欄を閉じて出し、AR のタイトルを渡す', async () => {
    const user = userEvent.setup();
    const picture = { kind: 'scene', file: 'scene-beach-day.jpg' } as const;
    const poster = { title: '宝探し', color: '#e52e2e', textColor: '#ffffff', picture };
    render(<PreviewPanel projectId="p1" version={1} share={null} poster={poster} />);
    const summary = screen.getByText('サイトに埋め込むコードを作る');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(details?.previousElementSibling).toBe(
      screen.getByText('印刷用の QR コードを作る').closest('details'),
    );
    await user.click(summary);
    await user.type(
      within(details as HTMLElement).getByRole('textbox', { name: '置いた先の URL' }),
      'https://example.com/{Enter}',
    );
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: '埋め込むコード' }).value,
    ).toContain(' title="宝探し" ');
  });

  it('埋め込むコードの次に、カードを付ける欄を閉じて出す。書き出す前・設定を読めないときは出さない', () => {
    const picture = { kind: 'scene', file: 'scene-beach-day.jpg' } as const;
    const poster = { title: '宝探し', color: '#e52e2e', textColor: '#ffffff', picture };
    const summary = () => screen.queryByText('リンクを送ったときのカードを付ける');
    const { rerender } = render(
      <PreviewPanel projectId="p1" version={1} share={null} poster={poster} />,
    );
    const details = summary()?.closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(details?.previousElementSibling).toBe(
      screen.getByText('サイトに埋め込むコードを作る').closest('details'),
    );
    rerender(<PreviewPanel projectId="p1" version={0} share={null} poster={poster} />);
    expect(summary()).toBeNull();
    rerender(<PreviewPanel projectId="p1" version={1} share={null} />);
    expect(summary()).toBeNull();
  });

  it('設定をまだ読めていないときは、埋め込むコードのタイトルを「AR」にする', async () => {
    const user = userEvent.setup();
    render(<PreviewPanel projectId="p1" version={1} share={null} />);
    const summary = screen.getByText('サイトに埋め込むコードを作る');
    await user.click(summary);
    await user.type(
      within(summary.closest('details') as HTMLElement).getByRole('textbox', {
        name: '置いた先の URL',
      }),
      'https://example.com/{Enter}',
    );
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: '埋め込むコード' }).value,
    ).toContain(' title="AR" ');
  });

  it('渡された「前の内容に戻す」の欄は、書き出した後にだけ、ZIP と印刷用の QR コードの間に出す', () => {
    const history = <p>履歴</p>;
    const { rerender } = render(
      <PreviewPanel projectId="p1" version={0} share={null} history={history} />,
    );
    expect(screen.queryByText('履歴')).toBeNull();
    rerender(<PreviewPanel projectId="p1" version={1} share={null} history={history} />);
    const shown = screen.getByText('履歴');
    expect(shown.previousElementSibling).toContainElement(
      screen.getByRole('button', { name: 'ZIP でダウンロード' }),
    );
    expect(shown.nextElementSibling).toBe(
      screen.getByText('印刷用の QR コードを作る').closest('details'),
    );
  });

  it('既定は「両方」で、左に LP・右に体験画面を出す', () => {
    render(<PreviewPanel projectId="p1" version={3} share={null} />);
    const group = screen.getByRole('group', { name: 'プレビューの切り替え' });
    const buttons = [...group.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['LP', '体験画面', '両方']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
    expect(buttons.map((b) => b.type)).toEqual(['button', 'button', 'button']);
    const frames = [...document.querySelectorAll('iframe')];
    expect(frames.map((f) => [f.title, f.getAttribute('src')])).toEqual([
      ['LP のプレビュー', '/ar/p1/?v=3'],
      ['体験画面のプレビュー', '/ar/p1/?v=3&mode=experience'],
    ]);
    for (const f of frames) {
      expect(f).toHaveAttribute(
        'allow',
        'camera; gyroscope; accelerometer; magnetometer; autoplay',
      );
      expect(f).toHaveClass('frame');
    }
    expect(frames[0]?.parentElement).toHaveClass('frameBox');
    expect(frames[0]?.parentElement?.parentElement).toHaveClass('frames');
    expect(screen.queryByText('スマホで開く')).toBeNull();
  });

  it('切り替えで片方だけを出し、書き出し直しても選んだ方のまま読み直す', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PreviewPanel projectId="p1" version={1} share={null} />);
    await user.click(screen.getByRole('button', { name: '体験画面' }));
    expect(screen.getByRole('button', { name: '体験画面' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '両方' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTitle('LP のプレビュー')).toBeNull();
    const first = screen.getByTitle('体験画面のプレビュー');
    expect(first).toHaveAttribute('src', '/ar/p1/?v=1&mode=experience');

    rerender(<PreviewPanel projectId="p1" version={2} share={null} />);
    const reloaded = screen.getByTitle('体験画面のプレビュー');
    expect(reloaded).toHaveAttribute('src', '/ar/p1/?v=2&mode=experience');
    expect(reloaded).not.toBe(first);
    expect(screen.queryByTitle('LP のプレビュー')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'LP' }));
    expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2');
    const lp = screen.getByTitle('LP のプレビュー');
    rerender(<PreviewPanel projectId="p1" version={3} share={null} />);
    expect(screen.getByTitle('LP のプレビュー')).not.toBe(lp);
    expect(screen.queryByTitle('体験画面のプレビュー')).toBeNull();

    await user.click(screen.getByRole('button', { name: '両方' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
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

  it('切り替えと ZIP は文字の前にアイコンを添える', () => {
    render(<PreviewPanel projectId="p1" version={1} share={null} />);
    const looksOf = (b: HTMLElement) => [b.textContent, iconOf(b)];
    const views = screen.getByRole('group', { name: 'プレビューの切り替え' });
    expect(within(views).getAllByRole('button').map(looksOf)).toEqual([
      ['LP', 'panels-top-left'],
      ['体験画面', 'box'],
      ['両方', 'columns-2'],
    ]);
    expect(looksOf(screen.getByRole('button', { name: 'ZIP でダウンロード' }))).toEqual([
      'ZIP でダウンロード',
      'download',
    ]);
  });

  describe('URL をコピー（R8・決定 220）', () => {
    const writeText = vi.fn<(text: string) => Promise<void>>();
    const setClipboard = (value: unknown) =>
      Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
    beforeEach(() => {
      writeText.mockReset();
      setClipboard({ writeText });
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      setClipboard(undefined);
      // タイマーの関数の監視を、偽のタイマーを戻す前に外す（後で外すと偽の setTimeout が残り、後のテストが止まる）
      vi.restoreAllMocks();
      vi.useRealTimers();
    });
    const copyButton = () => screen.getByRole('button', { name: /URL をコピー|コピーしました/ });
    const click = async () => {
      await act(async () => {
        fireEvent.click(copyButton());
      });
    };

    it('押すと URL をクリップボードに書き、2 秒だけ「コピーしました」にする', async () => {
      vi.useFakeTimers();
      writeText.mockResolvedValue(undefined);
      render(<PreviewPanel projectId="p1" version={1} share={share} />);
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      await click();
      expect(writeText).toHaveBeenCalledWith(share.url);
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
      act(() => vi.advanceTimersByTime(1999));
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
      act(() => vi.advanceTimersByTime(1));
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('コピーしました の間に閉じても、残ったタイマーで更新しない', async () => {
      vi.useFakeTimers();
      writeText.mockResolvedValue(undefined);
      const set = vi.spyOn(globalThis, 'setTimeout');
      const clear = vi.spyOn(globalThis, 'clearTimeout');
      const { unmount } = render(<PreviewPanel projectId="p1" version={1} share={share} />);
      await click();
      const index = set.mock.calls.findIndex((call) => call[1] === 2000);
      const timer = set.mock.results[index]?.value;
      expect(timer).toBeDefined();
      expect(clear).not.toHaveBeenCalledWith(timer);
      unmount();
      expect(clear).toHaveBeenCalledWith(timer);
    });

    it('書けなかったら案内を出して原因をログに出し、次にコピーできたら消す', async () => {
      const cause = new Error('NotAllowedError');
      writeText.mockRejectedValueOnce(cause).mockResolvedValueOnce(undefined);
      render(<PreviewPanel projectId="p1" version={1} share={share} />);
      await click();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'コピーできませんでした。URL を選んでコピーしてください',
      );
      expect(console.error).toHaveBeenCalledWith(cause);
      expect(copyButton()).toBeEnabled();
      expect(copyButton()).toHaveAccessibleName('URL をコピー');
      expect(iconOf(copyButton())).toBe('link');
      expect(screen.queryByText('コピーしました')).toBeNull();
      await click();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(copyButton()).toHaveAccessibleName('コピーしました');
      expect(iconOf(copyButton())).toBe('check');
      expect(screen.getByText('コピーしました')).toBeVisible();
    });

    it('クリップボードが使えないブラウザでも同じ案内を出す', async () => {
      setClipboard(undefined);
      render(<PreviewPanel projectId="p1" version={1} share={share} />);
      await click();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'コピーできませんでした。URL を選んでコピーしてください',
      );
      expect(console.error).toHaveBeenCalledWith(expect.any(Error));
    });

    it('URL が無いとき（準備中・公開できていない・書き出す前）は出さない', () => {
      for (const [version, current] of [
        [1, { status: 'starting' }],
        [1, { status: 'unavailable', reason: 'x' }],
        [0, share],
        [1, null],
      ] as const) {
        const { unmount } = render(
          <PreviewPanel projectId="p1" version={version} share={current} />,
        );
        expect(screen.queryByRole('button', { name: 'URL をコピー' })).toBeNull();
        unmount();
      }
    });
  });

  it('公開できているときは理由を出さない', () => {
    render(<PreviewPanel projectId="p1" version={1} share={share} />);
    expect(screen.queryByText(/公開できていません/)).toBeNull();
  });

  describe('鉛筆のボタン', () => {
    it('LP と体験画面の右上に出し、押すとそれぞれの編集を開く', async () => {
      stubMatchMedia(true);
      const onEdit = vi.fn();
      render(<PreviewPanel projectId="p1" version={2} share={null} onEdit={onEdit} />);
      const lp = screen.getByRole('button', { name: 'LP を編集' });
      const scene = screen.getByRole('button', { name: '3D を編集' });
      expect(lp).toHaveClass('pencil');
      expect(lp.parentElement?.querySelector('iframe')?.title).toBe('LP のプレビュー');
      expect(scene.parentElement?.querySelector('iframe')?.title).toBe('体験画面のプレビュー');
      expect(lp).toHaveAttribute('type', 'button');
      expect(lp).toHaveAttribute('title', 'LP を編集');
      expect(lp).toHaveTextContent('');
      expect(iconOf(lp)).toBe('pencil');
      expect(lp).toBeEnabled();
      await userEvent.click(lp);
      expect(onEdit).toHaveBeenLastCalledWith('lp');
      await userEvent.click(scene);
      expect(onEdit).toHaveBeenLastCalledWith('scene');
    });

    it('押すと、どちらのプレビューにも環境音を止める知らせを送ってから開く（ar360-ambient-sound.md の R14）', async () => {
      stubMatchMedia(true);
      const onEdit = vi.fn();
      render(<PreviewPanel projectId="p1" version={2} share={null} onEdit={onEdit} />);
      const posts = [...document.querySelectorAll('iframe')].map((frame) =>
        vi.spyOn(frame.contentWindow as Window, 'postMessage').mockImplementation(() => {}),
      );
      expect(posts).toHaveLength(2);
      for (const [name, target] of [
        ['3D を編集', 'scene'],
        ['LP を編集', 'lp'],
      ] as const) {
        await userEvent.click(screen.getByRole('button', { name }));
        expect(onEdit).toHaveBeenCalledExactlyOnceWith(target);
        for (const post of posts) {
          expect(post).toHaveBeenCalledExactlyOnceWith(
            { type: 'ar-quiet' },
            window.location.origin,
          );
          expect(post).toHaveBeenCalledBefore(onEdit);
          post.mockClear();
        }
        onEdit.mockClear();
      }
    });

    it('出ている方にだけ出す', async () => {
      stubMatchMedia(true);
      render(<PreviewPanel projectId="p1" version={2} share={null} onEdit={() => {}} />);
      await userEvent.click(screen.getByRole('button', { name: 'LP' }));
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '3D を編集' })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '体験画面' }));
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      expect(screen.getByRole('button', { name: '3D を編集' })).toBeInTheDocument();
    });

    it('押せないときは disabled', () => {
      stubMatchMedia(true);
      const onEdit = vi.fn();
      render(<PreviewPanel projectId="p1" version={2} share={null} onEdit={onEdit} editDisabled />);
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '3D を編集' })).toBeDisabled();
    });

    it('幅 768px 未満・編集できない（onEdit なし）・書き出す前は出さない', () => {
      const media = stubMatchMedia(false);
      const { rerender } = render(
        <PreviewPanel projectId="p1" version={2} share={null} onEdit={() => {}} />,
      );
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      media.set(true);
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeInTheDocument();
      rerender(<PreviewPanel projectId="p1" version={2} share={null} />);
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      rerender(<PreviewPanel projectId="p1" version={0} share={null} onEdit={() => {}} />);
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
    });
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

    it('書き出した後は、LAN の公開と関係なくボタンと案内を出す', () => {
      for (const current of [
        share,
        null,
        { status: 'starting' } as const,
        { status: 'unavailable', reason: '3001 番を使えませんでした' } as const,
      ]) {
        const { unmount } = render(<PreviewPanel projectId="p1" version={2} share={current} />);
        const button = screen.getByRole('button', { name: 'ZIP でダウンロード' });
        expect(button).toHaveAttribute('type', 'button');
        expect(button).toHaveClass('download');
        expect(button).toBeEnabled();
        expect(screen.getByText(NOTE)).toHaveClass('note');
        expect(button.closest('div')).toHaveClass('downloadBox');
        unmount();
      }
    });

    it('返答待ち（鉛筆を押せない）の間も押せる', () => {
      render(<PreviewPanel projectId="p1" version={2} share={null} editDisabled />);
      expect(screen.getByRole('button', { name: 'ZIP でダウンロード' })).toBeEnabled();
    });

    it('書き出す前は出さない', () => {
      render(<PreviewPanel projectId="p1" version={0} share={share} />);
      expect(screen.queryByRole('button', { name: 'ZIP でダウンロード' })).toBeNull();
      expect(screen.queryByText(NOTE)).toBeNull();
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
      render(<PreviewPanel projectId="p1" version={2} share={null} />);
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
      const { unmount } = render(<PreviewPanel projectId="p1" version={2} share={null} />);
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
      render(<PreviewPanel projectId="p1" version={2} share={null} />);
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
      render(<PreviewPanel projectId="p1" version={2} share={null} />);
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
      const { unmount } = render(<PreviewPanel projectId="p1" version={2} share={null} />);
      await userEvent.click(screen.getByRole('button', { name: 'ZIP でダウンロード' }));
      unmount();
      expect(signal?.aborted).toBe(true);
      await Promise.resolve();
      expect(log).not.toHaveBeenCalled();
    });
  });
});
