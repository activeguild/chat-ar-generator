import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useFileDrop } from './useFileDrop';

const png = new File(['a'], 'a.png', { type: 'image/png' });

type Data = { types?: string[]; files?: File[]; folder?: boolean | null };

function fire(type: string, target: EventTarget = document.body, data: Data | null = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const { types = ['Files'], files = [png], folder = false } = data ?? {};
  const transfer = {
    types,
    files,
    items: files.map(() => ({
      webkitGetAsEntry: () => (folder === null ? null : { isDirectory: folder }),
    })),
    dropEffect: 'move',
  };
  Object.defineProperty(event, 'dataTransfer', { value: data === null ? null : transfer });
  act(() => {
    target.dispatchEvent(event);
  });
  return { prevented: event.defaultPrevented, dropEffect: transfer.dropEffect };
}

function setup(accepting = true) {
  const onDrop = vi.fn();
  const hook = renderHook(({ ok }) => useFileDrop(ok, onDrop), { initialProps: { ok: accepting } });
  return { ...hook, onDrop };
}

describe('useFileDrop', () => {
  it('ファイルが画面に入っている間だけ true。部品の間を移っても途切れない', () => {
    const { result } = setup();
    const inner = document.body.appendChild(document.createElement('p'));
    expect(result.current).toBe(false);
    expect(fire('dragenter').prevented).toBe(true);
    expect(result.current).toBe(true);
    fire('dragenter', inner);
    fire('dragleave', document.body);
    expect(result.current).toBe(true);
    fire('dragleave', inner);
    expect(result.current).toBe(false);
    inner.remove();
  });

  it('落としたファイルを渡し、ブラウザには開かせない', () => {
    const { result, onDrop } = setup();
    fire('dragenter');
    expect(fire('dragover')).toEqual({ prevented: true, dropEffect: 'copy' });
    expect(fire('drop').prevented).toBe(true);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith([png], false);
    expect(result.current).toBe(false);
  });

  it('フォルダを見分ける。種類を調べられないものはファイルとして渡す', () => {
    const { onDrop } = setup();
    fire('drop', document.body, { folder: true });
    expect(onDrop).toHaveBeenLastCalledWith([png], true);
    fire('drop', document.body, { folder: null });
    expect(onDrop).toHaveBeenLastCalledWith([png], false);
  });

  it('中身の無いものを落としたときは何も渡さない', () => {
    const { onDrop } = setup();
    expect(fire('drop', document.body, { files: [] }).prevented).toBe(true);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('受け付けない間は落とさせないが、ブラウザに開かせることも止める', () => {
    const { result, onDrop, rerender } = setup(false);
    fire('dragenter');
    expect(result.current).toBe(true);
    expect(fire('dragover')).toEqual({ prevented: true, dropEffect: 'none' });
    expect(fire('drop').prevented).toBe(true);
    expect(onDrop).not.toHaveBeenCalled();
    rerender({ ok: true });
    expect(fire('dragover').dropEffect).toBe('copy');
  });

  it('文字のドラッグには何もしない', () => {
    const { result } = setup();
    expect(fire('dragenter', document.body, { types: ['text/plain'] }).prevented).toBe(false);
    expect(fire('dragenter', document.body, null).prevented).toBe(false);
    expect(result.current).toBe(false);
  });

  it('ページの中の画像（プレビューの中のものも）のドラッグは受け取らず、ブラウザにも開かせない', () => {
    const { result, onDrop } = setup();
    const image = { types: ['text/uri-list', 'text/html', 'Files'] };
    expect(fire('dragenter', document.body, image).prevented).toBe(true);
    expect(result.current).toBe(false);
    expect(fire('dragover', document.body, image).dropEffect).toBe('none');
    expect(fire('drop', document.body, image).prevented).toBe(true);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('画面を離れたら受け取らない', () => {
    const { onDrop, unmount } = setup();
    unmount();
    expect(fire('drop').prevented).toBe(false);
    expect(onDrop).not.toHaveBeenCalled();
  });
});
