import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import type { ImageTrackingPart } from '../../lib/imageTracking/config';
import { EditorOverlay, NARROW_MESSAGE } from './EditorOverlay';

type Props = ComponentProps<typeof EditorOverlay>;

function setup(overrides: Partial<Props> = {}) {
  const props: Props = {
    projectId: 'p1',
    target: 'lp',
    config: editConfig,
    uploads: editUploads,
    media: [],
    hidden: false,
    error: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    onUpload: vi.fn(),
    onUploadMedia: vi.fn(),
    ...overrides,
  };
  const view = render(<EditorOverlay {...props} />);
  return { props, ...view };
}

const frame = () => document.querySelector('iframe') as HTMLIFrameElement;
/** キャンバスに渡している設定（srcdoc の中の JSON） */
function shown() {
  const html = frame().getAttribute('srcdoc') as string;
  const json = /<script type="application\/json" id="ar-config">(.*?)<\/script>/.exec(html)?.[1];
  return JSON.parse(json as string);
}
function post(data: unknown) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'ar360-editor', ...(data as object) },
        source: frame().contentWindow,
        origin: window.location.origin,
      }),
    );
  });
}

describe('EditorOverlay', () => {
  it('LP: 画面いっぱいに、左に部品の一覧・中央にキャンバス・右に全体の見た目', () => {
    stubMatchMedia(true);
    setup();
    const dialog = screen.getByRole('dialog', { name: 'LP の編集' });
    expect(dialog).toHaveClass('overlay');
    expect(dialog).not.toHaveAttribute('hidden');
    expect(within(dialog).getByRole('heading', { name: 'LP の編集' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: '部品の一覧' });
    expect(nav.parentElement).toHaveClass('side');
    expect(frame().title).toBe('LP のキャンバス');
    expect(frame().getAttribute('srcdoc')).toContain('<base href="/ar/p1/">');
    expect(shown().editor).toEqual({ mode: 'lp', view: null, selected: null, focus: false });
    const look = screen.getByRole('group', { name: '全体の見た目' });
    expect(look.parentElement).toHaveClass('side');
    expect(look.parentElement).not.toBe(nav.parentElement);
    expect(screen.queryByRole('navigation', { name: '一覧' })).toBeNull();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    // 開いた直後は、捨てるかの確認も断られた文言も出さない
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('LP: 一覧で選んで右で直すとキャンバスが変わり、確定で編集中の設定を渡す', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(shown().editor.selected).toBe(0);
    const text = screen.getByLabelText('文言（40 文字まで）');
    await userEvent.clear(text);
    await userEvent.type(text, '星の森');
    expect(shown().lp.blocks[0].text).toBe('星の森');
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

  it('LP: キャンバスで書き換えた文字も確定に入る', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    post({ type: 'select', index: 0 });
    post({ type: 'text', index: 0, text: '星の森' });
    expect(screen.getByLabelText('文言（40 文字まで）')).toHaveValue('星の森');
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        lp: expect.objectContaining({
          blocks: [
            { type: 'heading', text: '星の森', size: 'large' },
            ...editConfig.lp.blocks.slice(1),
          ],
        }),
      }),
    );
  });

  it('誤りがあれば右の列に一覧で示し、確定を押せない', async () => {
    stubMatchMedia(true);
    setup();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    await userEvent.clear(screen.getByLabelText('文言（40 文字まで）'));
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
    expect(errors).toHaveTextContent('lp.blocks.0.text: 1 文字以上にしてください');
    expect(errors.parentElement).toContainElement(
      screen.getByRole('group', { name: '1 番目: 見出し' }),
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

  it('3D: 左にヒエラルキー・中央に 3D ビュー・右にインスペクター。ビューで選ぶと右に出る', async () => {
    stubMatchMedia(true);
    const { props } = setup({ target: 'scene' });
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '一覧' }).parentElement).toHaveClass('side');
    expect(frame().title).toBe('3D ビュー');
    expect(
      screen.getByText('左の一覧か 3D ビューで、直すものを選んでください').parentElement,
    ).toHaveClass('side');
    post({ type: 'select', index: 1 });
    expect(screen.getByRole('button', { name: '2. 円すい' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('group', { name: '2. 円すい' })).toBeInTheDocument();
    post({
      type: 'transform',
      index: 1,
      position: { x: 3, y: 1, z: 0 },
      rotation: { x: 0, y: 90, z: 0 },
      scale: 2,
    });
    expect(screen.getByLabelText('X（右が +）')).toHaveValue(3);
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ layout: { type: 'manual' } }),
    );
  });

  it('画像トラッキング: LP は画像トラッキングのページで編集する', () => {
    stubMatchMedia(true);
    setup({ config: itConfig, target: 'lp' });
    expect(frame().title).toBe('LP のキャンバス');
    expect(frame().getAttribute('srcdoc')).toContain('<body class="image-tracking">');
    expect(shown().lp).toEqual(itConfig.lp);
    expect(screen.getByRole('navigation', { name: '部品の一覧' })).toBeInTheDocument();
  });

  it('画像トラッキングの 3D: 左に部品の一覧・中央に机の 3D ビュー・右に部品の設定。直して確定で渡す（R15）', async () => {
    stubMatchMedia(true);
    const media = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1, seconds: 5 }];
    const { props } = setup({ config: itConfig, target: 'scene', media });
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toBeInTheDocument();
    expect(frame().title).toBe('3D ビュー');
    expect(shown().editor).toMatchObject({ mode: 'parts', still: true });
    expect(screen.getByRole('navigation', { name: '一覧' }).parentElement).toHaveClass('side');
    await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
    const heading = screen.getByLabelText('見出し（30 文字まで）');
    await userEvent.clear(heading);
    // 見出しが空なら誤りの一覧に出し、確定を押せない
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    await userEvent.type(heading, '新商品');
    expect(shown().parts[1].heading).toBe('新商品');
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        parts: [itConfig.parts[0], expect.objectContaining({ heading: '新商品' })],
      }),
    );
  });

  it('画像トラッキングの 3D: 動画のアップロードを待つ間は編集・確定・閉じるをできなくし、終わったら欄に入る', async () => {
    stubMatchMedia(true);
    let finish = (_: unknown) => {};
    const onUploadMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    const media = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1, seconds: 5 }];
    const { props, rerender } = setup({ config: itConfig, target: 'scene', media, onUploadMedia });
    await userEvent.click(screen.getByRole('button', { name: '1. 動画' }));
    await userEvent.upload(
      screen.getByLabelText('動画をアップロード'),
      new File(['x'], 'a.mp4', { type: 'video/mp4' }),
    );
    expect(onUploadMedia).toHaveBeenCalledWith(expect.any(File), 'video');
    expect(screen.getByRole('status')).toHaveTextContent('動画をアップロードしています…');
    expect(screen.getByRole('button', { name: '閉じる' })).toBeDisabled();
    const added = { file: 'video-2.mp4', kind: 'video' as const, bytes: 1, seconds: 3 };
    rerender(<EditorOverlay {...props} media={[...media, added]} />);
    await act(async () => finish(added));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByLabelText('動画')).toHaveValue('video-2.mp4');
  });

  it('画像トラッキングの 3D: 声のアップロードを待つ間は「声をアップロードしています…」', async () => {
    stubMatchMedia(true);
    const onUploadMedia = vi.fn(() => new Promise(() => {}) as never);
    const character = {
      type: 'character',
      media: 'image',
      file: 'image-1.png',
      lines: ['やあ'],
      x: 0,
      y: 0,
      z: 0,
      size: 0.5,
      tilt: 90,
      appear: 'fade',
    } as ImageTrackingPart;
    setup({ config: { ...itConfig, parts: [character] }, target: 'scene', onUploadMedia });
    await userEvent.click(screen.getByRole('button', { name: '1. キャラクター' }));
    await userEvent.upload(
      screen.getByLabelText('声をアップロード'),
      new File(['x'], 'a.mp3', { type: 'audio/mpeg' }),
    );
    expect(onUploadMedia).toHaveBeenCalledWith(expect.any(File), 'audio');
    expect(screen.getByRole('status')).toHaveTextContent('声をアップロードしています…');
  });

  it('画像トラッキングの 3D: 動画のアップロードに失敗しても待ちの表示を消す', async () => {
    stubMatchMedia(true);
    const onUploadMedia = vi.fn(async () => {
      throw new Error('動画は 60 秒以下にしてください');
    });
    const media = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1, seconds: 5 }];
    setup({ config: itConfig, target: 'scene', media, onUploadMedia });
    await userEvent.click(screen.getByRole('button', { name: '1. 動画' }));
    await userEvent.upload(
      screen.getByLabelText('動画をアップロード'),
      new File(['x'], 'a.mp4', { type: 'video/mp4' }),
    );
    expect(await screen.findByText('動画は 60 秒以下にしてください')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled();
  });

  it('画像のアップロードは渡された関数で送る', async () => {
    stubMatchMedia(true);
    const onUpload = vi.fn(async () => editUploads[1] as never);
    setup({ target: 'scene', onUpload });
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(onUpload).toHaveBeenCalledWith(expect.any(File), 'background');
  });

  it('アップロードを待つ間は「画像をアップロードしています…」を出し、編集・確定・閉じるをできなくする', async () => {
    stubMatchMedia(true);
    let finish = (_: unknown) => {};
    const onUpload = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    const { props } = setup({ target: 'scene', onUpload });
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent('画像をアップロードしています…');
    const body = screen.getByRole('status').parentElement as HTMLElement;
    expect(body.querySelector('[inert]')).not.toBeNull();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();

    await act(async () => finish({ file: 'image-2.png', width: 8192, height: 4096, bytes: 10 }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ background: { type: 'image', file: 'image-2.png' } }),
    );
  });

  it('アップロードに失敗しても待ちの表示を消し、編集を続けられる', async () => {
    stubMatchMedia(true);
    const onUpload = vi.fn(async () => {
      throw new Error('保存できませんでした');
    });
    setup({ target: 'scene', onUpload });
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(await screen.findByText('保存できませんでした')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled();
  });
});
