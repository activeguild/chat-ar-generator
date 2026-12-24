import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useImagePaste } from './useImagePaste';

const png = new File(['a'], 'logo.png', { type: 'image/png' });
const logo = new File(['c'], 'ロゴ 1.png', { type: 'image/png' });
const other = new File(['b'], 'b.png', { type: 'image/png' });

function paste(
  target: EventTarget,
  files: File[],
  text = '',
  data = true,
  folder = false,
  html = '',
) {
  const event = new Event('paste', { bubbles: true, cancelable: true, composed: true });
  const items = files.map(() => ({ webkitGetAsEntry: () => ({ isDirectory: folder }) }));
  const clipboardData = data
    ? { files, items, getData: (type: string) => (type === 'text/html' ? html : text) }
    : null;
  Object.defineProperty(event, 'clipboardData', { value: clipboardData });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

function setup(accepting = true) {
  const composer = document.body.appendChild(document.createElement('textarea'));
  const onPaste = vi.fn();
  const hook = renderHook(() => useImagePaste(accepting, { current: composer }, onPaste));
  return { composer, onPaste, ...hook };
}

describe('useImagePaste', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('メッセージの欄と、入力欄でない所に貼り付けた画像を渡す', () => {
    const { composer, onPaste } = setup();
    expect(paste(composer, [png])).toBe(true);
    expect(paste(document.body, [other])).toBe(true);
    expect(paste(document, [png])).toBe(true);
    expect(onPaste.mock.calls).toEqual([
      [[png], false],
      [[other], false],
      [[png], false],
    ]);
  });

  it('文字も入っているときは、文字の貼り付けに任せる', () => {
    const { composer, onPaste } = setup();
    expect(paste(composer, [png], '売上 100')).toBe(false);
    expect(paste(composer, [png], 'logo.png\n売上 100')).toBe(false);
    expect(paste(composer, [png], 'https://example.com/ を見て')).toBe(false);
    expect(paste(composer, [], '売上 100')).toBe(false);
    expect(onPaste).not.toHaveBeenCalled();
  });

  it.each([
    ['名前', 'logo.png', [png]],
    ['場所', 'file:///Users/me/logo.png\n', [png]],
    ['符号になった場所', 'file:///home/me/%E3%83%AD%E3%82%B4%201.png', [logo]],
    ['符号として読めない場所', 'file:///home/100%/logo.png', [png]],
    ['Windows の場所', 'C:\\Users\\me\\logo.png', [png]],
    ['/ で書いた Windows の場所', 'C:/Users/me/logo.png', [png]],
    ['社内の共有フォルダの場所', '\\\\nas\\design\\logo.png', [png]],
    ['\\ を含む名前の場所', '/home/me/a\\b.png', [new File(['d'], 'a\\b.png')]],
    ['Linux の場所', '/home/me/logo.png', [png]],
    ['画像の URL', 'https://example.com/assets/main.jpg', [png]],
    ['2 つの名前', 'logo.png\r\nb.png', [png, other]],
  ])('ファイルをコピーしたときに一緒に入る%sは、文字とみなさない', (_, text, files) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { composer, onPaste } = setup();
    expect(paste(composer, files, text)).toBe(true);
    expect(onPaste).toHaveBeenCalledWith(files, false);
  });

  it('URL だけの文字は、Web の画像のコピーなら画像を、表計算ソフトのセルなら文字を優先する', () => {
    const { composer, onPaste } = setup();
    const url = 'https://example.com/shop';
    const cell = `<table><tr><td>${url}</td></tr></table>`;
    expect(paste(composer, [png], url, true, false, cell)).toBe(false);
    expect(onPaste).not.toHaveBeenCalled();
    expect(paste(composer, [png], url, true, false, `<img src="${url}">`)).toBe(true);
    expect(onPaste).toHaveBeenCalledWith([png], false);
  });

  it.each(['https://shop.example/img/logo.png', '商品logo.png', '画像は logo.png'])(
    'ファイル名で終わるだけの文字「%s」は、文字の貼り付けに任せる',
    (text) => {
      const { composer, onPaste } = setup();
      const cell = `<table><tr><td>${text}</td></tr></table>`;
      expect(paste(composer, [png], text, true, false, cell)).toBe(false);
      expect(onPaste).not.toHaveBeenCalled();
    },
  );

  it('フォルダを貼り付けたことを伝える', () => {
    const { composer, onPaste } = setup();
    const folder = new File([], '写真');
    expect(paste(composer, [folder], '写真', true, true)).toBe(true);
    expect(onPaste).toHaveBeenCalledWith([folder], true);
  });

  it('濁点を分けて書いた名前（Mac）でも見分ける', () => {
    const { composer, onPaste } = setup();
    const file = new File(['a'], 'ポスター.png'.normalize('NFD'), { type: 'image/png' });
    expect(paste(composer, [file], 'ポスター.png'.normalize('NFC'))).toBe(true);
    expect(onPaste).toHaveBeenCalledWith([file], false);
  });

  it('ほかの入力欄（影の DOM の中も）への貼り付けには手を出さない', () => {
    const { onPaste } = setup();
    const input = document.body.appendChild(document.createElement('input'));
    expect(paste(input, [png])).toBe(false);
    const host = document.body.appendChild(document.createElement('div'));
    const hidden = document.createElement('textarea');
    host.attachShadow({ mode: 'open' }).append(hidden);
    expect(paste(hidden, [png])).toBe(false);
    expect(onPaste).not.toHaveBeenCalled();
  });

  it('受け付けない間・中身が分からないとき・画面を離れた後は何もしない', () => {
    const off = setup(false);
    expect(paste(off.composer, [png])).toBe(false);
    off.unmount();
    const on = setup();
    expect(paste(on.composer, [png], '', false)).toBe(false);
    on.unmount();
    expect(paste(on.composer, [png])).toBe(false);
    expect(off.onPaste).not.toHaveBeenCalled();
    expect(on.onPaste).not.toHaveBeenCalled();
  });
});
