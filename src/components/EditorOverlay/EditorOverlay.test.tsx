import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import { EditorOverlay, NARROW_MESSAGE } from './EditorOverlay';

type Props = ComponentProps<typeof EditorOverlay>;

function setup(overrides: Partial<Props> = {}) {
  const props: Props = {
    projectId: 'p1',
    target: 'lp',
    config: editConfig,
    uploads: editUploads,
    hidden: false,
    error: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onUpload: vi.fn(),
    ...overrides,
  };
  const view = render(<EditorOverlay {...props} />);
  return { props, ...view };
}

const frame = () => document.querySelector('iframe') as HTMLIFrameElement;
/** プレビューに渡している設定（srcdoc の中の JSON） */
function shown() {
  const html = frame().getAttribute('srcdoc') as string;
  const json = /<script type="application\/json" id="ar-config">(.*?)<\/script>/.exec(html)?.[1];
  return JSON.parse(json as string);
}
function post(
  data: unknown,
  source: Window | null = frame().contentWindow,
  origin = window.location.origin,
) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source, origin }));
  });
}
const from = (message: object) => ({ source: 'ar360-editor', ...message });

describe('EditorOverlay', () => {
  it('画面いっぱいの編集画面: 見出し、左にプレビュー（編集中の設定）、右に LP のパネル', () => {
    stubMatchMedia(true);
    setup();
    const dialog = screen.getByRole('dialog', { name: 'LP の編集' });
    expect(dialog).toHaveClass('overlay');
    expect(dialog).not.toHaveAttribute('hidden');
    expect(within(dialog).getByRole('heading', { name: 'LP の編集' })).toBeInTheDocument();
    expect(frame().title).toBe('LP の編集のプレビュー');
    const html = frame().getAttribute('srcdoc') as string;
    expect(html).toContain('<base href="/ar/p1/">');
    expect(shown().editor).toEqual({ mode: 'lp', view: null, selected: null });
    expect(shown().title).toBe('夜の森');
    expect(screen.getByRole('group', { name: '部品' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'オブジェクト' })).toBeNull();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
  });

  it('直すとプレビューが変わり、確定で編集中の設定を渡す', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(shown().editor.selected).toBe(0);
    const text = screen.getByLabelText('文言（40 文字まで）');
    await userEvent.clear(text);
    await userEvent.type(text, '星の森');
    expect(shown().lp.blocks[0].text).toBe('星の森');
    expect(shown().editor.selected).toBe(0);
    const confirm = screen.getByRole('button', { name: '確定' });
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(props.onConfirm).toHaveBeenCalledWith({
      ...editConfig,
      lp: {
        ...editConfig.lp,
        blocks: [
          { type: 'heading', text: '星の森', size: 'large' },
          ...editConfig.lp.blocks.slice(1),
        ],
      },
    });
  });

  it('誤りがあれば一覧で示し、確定を押せない', async () => {
    stubMatchMedia(true);
    setup();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    await userEvent.clear(screen.getByLabelText('文言（40 文字まで）'));
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.getByText('確定する前に直してください').parentElement).toHaveTextContent(
      'lp.blocks.0.text: 1 文字以上にしてください',
    );
  });

  it('閉じる: 変更が無ければそのまま、あれば確かめてから捨てる', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    const ask = screen.getByRole('alertdialog', { name: '編集した内容を捨てますか？' });
    expect(ask).toHaveTextContent('編集した内容を捨てますか？');
    await userEvent.click(within(ask).getByRole('button', { name: '編集を続ける' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText('揃え')).toHaveValue('left');
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    await userEvent.click(screen.getByRole('button', { name: '捨てる' }));
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('確定を送っている間は隠し、断られた文言を出す', () => {
    stubMatchMedia(true);
    const { rerender, props } = setup({ hidden: true });
    expect(screen.getByRole('dialog', { hidden: true })).toHaveAttribute('hidden');
    rerender(
      <EditorOverlay
        {...props}
        hidden={false}
        error="編集中に設定が変わりました。開き直してください"
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      '編集中に設定が変わりました。開き直してください',
    );
  });

  it('幅 768px 未満では案内を出し、編集中の内容は残して幅を戻すと続けられる', async () => {
    const media = stubMatchMedia(true);
    setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    media.set(false);
    expect(screen.getByText(NARROW_MESSAGE)).toHaveClass('narrow');
    expect(NARROW_MESSAGE).toBe('編集は幅 768px 以上の画面で使えます');
    expect(screen.queryByRole('button', { name: '確定' })).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
    media.set(true);
    expect(screen.getByLabelText('揃え')).toHaveValue('left');
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
  });

  it('LP のプレビューで部品を押すと、その部品を選んでプレビューにも示す', () => {
    stubMatchMedia(true);
    setup();
    post(from({ type: 'select', index: 1 }));
    expect(screen.getByRole('group', { name: '2 番目: 文' })).toBeInTheDocument();
    expect(shown().editor.selected).toBe(1);
    // 3D の操作は LP では受け取らない
    post(from({ type: 'move', index: 0, azimuth: 10, height: 1 }));
    expect(shown().objects).toEqual(editConfig.objects);
  });

  it('プレビュー以外からの知らせ・形の違う知らせは無視する', () => {
    stubMatchMedia(true);
    setup();
    post(from({ type: 'select', index: 1 }), window);
    post(from({ type: 'select', index: 1 }), null);
    post(from({ type: 'select', index: 1 }), frame().contentWindow, 'https://evil.example');
    post({ source: 'other', type: 'select', index: 1 });
    post(null);
    post(from({ type: 'select', index: 3 }));
    post(from({ type: 'select', index: -1 }));
    post(from({ type: 'select', index: 0.5 }));
    post(from({ type: 'select', index: '1' }));
    post(from({ type: 'unknown', index: 1 }));
    expect(screen.queryByRole('group', { name: /番目/ })).toBeNull();
    expect(shown().editor.selected).toBeNull();
  });

  it('3D: プレビューで選ぶとパネルで選び（プレビューは読み直さない）、ドラッグで動かす。見ていた向きは次の読み直しで使う', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'オブジェクト' })).toBeInTheDocument();
    expect(shown().editor).toEqual({ mode: 'scene', view: null, selected: null });
    const before = frame().getAttribute('srcdoc');
    post(from({ type: 'select', index: 1 }));
    expect(screen.getByRole('button', { name: '2. 円すい' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(frame().getAttribute('srcdoc')).toBe(before);
    post(from({ type: 'view', yaw: 30, pitch: -10 }));
    expect(frame().getAttribute('srcdoc')).toBe(before);
    post(from({ type: 'move', index: 2, azimuth: 200.04, height: 1.5 }));
    expect(shown().layout).toEqual({ type: 'manual' });
    expect(shown().objects[2]).toMatchObject({ azimuth: 200, height: 1.5, distance: 6 });
    expect(shown().editor).toEqual({ mode: 'scene', view: { yaw: 30, pitch: -10 }, selected: 2 });
    expect(screen.getByRole('button', { name: '3. C' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
    // パネルで選んだときはプレビューにも示す
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    expect(shown().editor.selected).toBe(0);
    // パネルで直したときは、それまでにプレビューで選んだものを示す
    post(from({ type: 'select', index: 3 }));
    fireEvent.change(screen.getByLabelText('色'), { target: { value: '#123456' } });
    expect(shown().editor.selected).toBe(3);
  });

  it('3D: 形の違う動かす・向きの知らせは無視する', () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    post(from({ type: 'move', index: 9, azimuth: 10, height: 1 }));
    post(from({ type: 'move', index: 0, azimuth: Number.NaN, height: 1 }));
    post(from({ type: 'move', index: 0, azimuth: 10, height: '1' }));
    post(from({ type: 'move', index: 0, azimuth: 10, height: Number.POSITIVE_INFINITY }));
    expect(shown().layout).toEqual(editConfig.layout);
    post(from({ type: 'view', yaw: '30', pitch: 0 }));
    post(from({ type: 'view', yaw: 30, pitch: null }));
    post(from({ type: 'select', index: 0 }));
    fireEvent.change(screen.getByLabelText('色'), { target: { value: '#123456' } });
    expect(shown().editor.view).toBeNull();
    post(from({ type: 'select', index: 4 }));
    expect(screen.getByRole('button', { name: '1. A' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('画像のアップロードは渡された関数で送る', async () => {
    stubMatchMedia(true);
    const onUpload = vi.fn(async () => editUploads[1] as never);
    setup({ target: 'scene', onUpload });
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(onUpload).toHaveBeenCalledWith(expect.any(File), 'background');
  });

  it('閉じたら知らせを聞くのをやめる', () => {
    stubMatchMedia(true);
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = setup();
    unmount();
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
  });
});
