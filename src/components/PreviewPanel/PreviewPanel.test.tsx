import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { iconOf } from '../../../test/iconOf';
import { stubMatchMedia } from '../../../test/matchMedia';
import { stopSoundSample } from '../../lib/ui/soundSample';
import { PreviewPanel } from './PreviewPanel';

vi.mock('../../lib/ui/soundSample', () => ({ stopSoundSample: vi.fn() }));

describe('PreviewPanel', () => {
  it('書き出す前は案内だけを出し、iframe も切り替えも渡されたボタンも出さない', () => {
    render(
      <PreviewPanel projectId="p1" version={0} actions={<button type="button">公開</button>} />,
    );
    expect(screen.getByText('設定が決まると、ここにプレビューが出ます')).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.queryByRole('group', { name: 'プレビューの切り替え' })).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('書き出した後は、渡されたボタンを切り替えと同じ行の右に出す。無ければ場所も作らない', () => {
    const { rerender } = render(
      <PreviewPanel projectId="p1" version={1} actions={<button type="button">公開</button>} />,
    );
    const box = screen.getByRole('button', { name: '公開' }).parentElement;
    expect(box).toHaveClass('actions');
    expect(box?.previousElementSibling).toBe(
      screen.getByRole('group', { name: 'プレビューの切り替え' }),
    );
    rerender(<PreviewPanel projectId="p1" version={1} />);
    expect(document.querySelector('.actions')).toBeNull();
  });

  it('幅 768px 未満では 1 つずつ出し、最初は LP。広げると「両方」に戻る（R9）', async () => {
    const media = stubMatchMedia(false);
    render(<PreviewPanel projectId="p1" version={1} />);
    const views = () =>
      within(screen.getByRole('group', { name: 'プレビューの切り替え' }))
        .getAllByRole('button')
        .map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
    const titles = () => [...document.querySelectorAll('iframe')].map((f) => f.title);
    expect(views()).toEqual([
      ['LP', 'true'],
      ['体験画面', 'false'],
    ]);
    expect(titles()).toEqual(['LP のプレビュー']);
    media.set(true);
    expect(views()).toEqual([
      ['LP', 'false'],
      ['体験画面', 'false'],
      ['両方', 'true'],
    ]);
    expect(titles()).toEqual(['LP のプレビュー', '体験画面のプレビュー']);
    media.set(false);
    await userEvent.click(screen.getByRole('button', { name: '体験画面' }));
    expect(titles()).toEqual(['体験画面のプレビュー']);
    media.set(true);
    expect(titles()).toEqual(['体験画面のプレビュー']);
  });

  it('既定は「両方」で、左に LP・右に体験画面を出す', () => {
    render(<PreviewPanel projectId="p1" version={3} />);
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
  });

  it('切り替えで片方だけを出し、書き出し直しても選んだ方のまま読み直す', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PreviewPanel projectId="p1" version={1} />);
    await user.click(screen.getByRole('button', { name: '体験画面' }));
    expect(screen.getByRole('button', { name: '体験画面' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '両方' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTitle('LP のプレビュー')).toBeNull();
    const first = screen.getByTitle('体験画面のプレビュー');
    expect(first).toHaveAttribute('src', '/ar/p1/?v=1&mode=experience');

    rerender(<PreviewPanel projectId="p1" version={2} />);
    const reloaded = screen.getByTitle('体験画面のプレビュー');
    expect(reloaded).toHaveAttribute('src', '/ar/p1/?v=2&mode=experience');
    expect(reloaded).not.toBe(first);
    expect(screen.queryByTitle('LP のプレビュー')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'LP' }));
    expect(screen.getByTitle('LP のプレビュー')).toHaveAttribute('src', '/ar/p1/?v=2');
    const lp = screen.getByTitle('LP のプレビュー');
    rerender(<PreviewPanel projectId="p1" version={3} />);
    expect(screen.getByTitle('LP のプレビュー')).not.toBe(lp);
    expect(screen.queryByTitle('体験画面のプレビュー')).toBeNull();

    await user.click(screen.getByRole('button', { name: '両方' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
  });

  it('切り替えは文字の前にアイコンを添える', () => {
    render(<PreviewPanel projectId="p1" version={1} />);
    const looksOf = (b: HTMLElement) => [b.textContent, iconOf(b)];
    const views = screen.getByRole('group', { name: 'プレビューの切り替え' });
    expect(within(views).getAllByRole('button').map(looksOf)).toEqual([
      ['LP', 'panels-top-left'],
      ['体験画面', 'box'],
      ['両方', 'columns-2'],
    ]);
  });

  describe('体験中に押した物（chat-point-object.md の R1・R8）', () => {
    const tapObject = (title: string, detail: unknown) =>
      (screen.getByTitle(title) as HTMLIFrameElement).contentWindow?.dispatchEvent(
        new CustomEvent('ar-touch-object', { detail }),
      );

    it('どちらのプレビューからも、最後に渡した関数に 1 回だけ伝える', () => {
      const first = vi.fn();
      const last = vi.fn();
      const { rerender } = render(
        <PreviewPanel projectId="p1" version={2} onTouchObject={first} />,
      );
      rerender(<PreviewPanel projectId="p1" version={2} onTouchObject={last} />);
      for (const frame of document.querySelectorAll('iframe')) fireEvent.load(frame);
      tapObject('体験画面のプレビュー', 1);
      expect(last).toHaveBeenCalledExactlyOnceWith(1);
      tapObject('LP のプレビュー', 0);
      expect(last).toHaveBeenLastCalledWith(0);
      expect(last).toHaveBeenCalledTimes(2);
      expect(first).not.toHaveBeenCalled();
    });

    it('この画面に届いたものは伝えず、受け取る関数が無くても止まらない', () => {
      const onTouchObject = vi.fn();
      const { rerender } = render(
        <PreviewPanel projectId="p1" version={2} onTouchObject={onTouchObject} />,
      );
      window.dispatchEvent(new CustomEvent('ar-touch-object', { detail: 1 }));
      rerender(<PreviewPanel projectId="p1" version={2} />);
      tapObject('体験画面のプレビュー', 1);
      expect(onTouchObject).not.toHaveBeenCalled();
    });
  });

  describe('鉛筆のボタン', () => {
    it('LP と体験画面の右上に出し、押すとそれぞれの編集を開く', async () => {
      stubMatchMedia(true);
      const onEdit = vi.fn();
      render(<PreviewPanel projectId="p1" version={2} onEdit={onEdit} />);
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
      render(<PreviewPanel projectId="p1" version={2} onEdit={onEdit} />);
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

    it('プレビューに指を置くと試し聞きを止める。表示を切り替えた後・中のページが入れ替わった後も同じ（sound-choice-samples.md の R3）', async () => {
      stubMatchMedia(true);
      render(<PreviewPanel projectId="p1" version={2} />);
      const frame = (title: string) => screen.getByTitle(title) as HTMLIFrameElement;
      const touch = (title: string) =>
        (frame(title).contentWindow as Window).dispatchEvent(new Event('pointerdown'));
      touch('LP のプレビュー');
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
      await userEvent.click(screen.getByRole('button', { name: 'LP' }));
      await userEvent.click(screen.getByRole('button', { name: '体験画面' }));
      touch('体験画面のプレビュー');
      expect(stopSoundSample).toHaveBeenCalledTimes(2);
      const next = new EventTarget();
      vi.spyOn(frame('体験画面のプレビュー'), 'contentWindow', 'get').mockReturnValue(
        next as Window,
      );
      fireEvent.load(frame('体験画面のプレビュー'));
      next.dispatchEvent(new Event('pointerdown'));
      expect(stopSoundSample).toHaveBeenCalledTimes(3);
    });

    it('中のページが触れた知らせを止める所（こすって出す面）に触れても、試し聞きを止める', () => {
      stubMatchMedia(true);
      render(<PreviewPanel projectId="p1" version={2} />);
      const frame = screen.getByTitle('体験画面のプレビュー') as HTMLIFrameElement;
      const page = frame.contentDocument as Document;
      page.addEventListener('pointerdown', (event) => event.stopImmediatePropagation());
      page.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
    });

    it('読み込みに失敗したプレビューに触れられなくても、画面は止まらず、理由を残す', () => {
      stubMatchMedia(true);
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      render(<PreviewPanel projectId="p1" version={2} />);
      const failure = new DOMException('cross-origin', 'SecurityError');
      const frame = screen.getByTitle('LP のプレビュー');
      vi.spyOn(frame as HTMLIFrameElement, 'contentWindow', 'get').mockImplementation(() => {
        throw failure;
      });
      fireEvent.load(frame);
      expect(error).toHaveBeenCalledWith(failure);
    });

    it('押すと、チャットの試し聞きも止める（sound-choice-samples.md の R3）', async () => {
      stubMatchMedia(true);
      render(<PreviewPanel projectId="p1" version={2} onEdit={vi.fn()} />);
      expect(stopSoundSample).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: '3D を編集' }));
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
    });

    it('出ている方にだけ出す', async () => {
      stubMatchMedia(true);
      render(<PreviewPanel projectId="p1" version={2} onEdit={() => {}} />);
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
      render(<PreviewPanel projectId="p1" version={2} onEdit={onEdit} editDisabled />);
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '3D を編集' })).toBeDisabled();
    });

    it('幅 768px 未満・編集できない（onEdit なし）・書き出す前は出さない', () => {
      const media = stubMatchMedia(false);
      const { rerender } = render(<PreviewPanel projectId="p1" version={2} onEdit={() => {}} />);
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      media.set(true);
      expect(screen.getByRole('button', { name: 'LP を編集' })).toBeInTheDocument();
      rerender(<PreviewPanel projectId="p1" version={2} />);
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
      rerender(<PreviewPanel projectId="p1" version={0} onEdit={() => {}} />);
      expect(screen.queryByRole('button', { name: 'LP を編集' })).toBeNull();
    });
  });
});
