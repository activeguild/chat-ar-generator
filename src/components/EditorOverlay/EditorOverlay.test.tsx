import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { iconOf } from '../../../test/iconOf';
import { itConfig } from '../../../test/imageTrackingConfig';
import { stubMatchMedia } from '../../../test/matchMedia';
import type { Ar360Config } from '../../lib/ar360/config';
import { placeObjectAt } from '../../lib/ar360/editing';
import { cutOutImage } from '../../lib/images/cutOutImage';
import { readImageColors } from '../../lib/images/readImageColors';
import type { ImageTrackingPart } from '../../lib/imageTracking/config';
import { playSoundSample, stopSoundSample } from '../../lib/ui/soundSample';
import { EditorOverlay, NARROW_MESSAGE } from './EditorOverlay';

vi.mock('../../lib/images/cutOutImage', () => ({ cutOutImage: vi.fn() }));
vi.mock('../../lib/images/readImageColors', () => ({ readImageColors: vi.fn() }));
vi.mock('../../lib/ui/soundSample', () => ({
  playClearSoundSample: vi.fn(),
  playSoundSample: vi.fn(),
  playTapSoundSample: vi.fn(),
  stopSoundSample: vi.fn(),
}));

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

/** 触れるほうのページ（直した後は、描き終わるまで前のページも残っている） */
const frame = () => document.querySelector('iframe:not([inert])') as HTMLIFrameElement;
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
    expect(shown().editor).toEqual({
      mode: 'lp',
      view: null,
      selected: null,
      focus: false,
      revision: 0,
    });
    const look = screen.getByRole('group', { name: '全体の見た目' });
    expect(look.parentElement).toHaveClass('side');
    expect(look.parentElement).not.toBe(nav.parentElement);
    // 狭い画面でも細くしすぎないのは、右の設定だけ
    expect(look.parentElement).toHaveClass('settings');
    expect(nav.parentElement).not.toHaveClass('settings');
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
    expect(iconOf(confirm)).toBe('check');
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

  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])('LP（%s）: スマホと PC を切り替えただけでは、直したことにならない', async (_, config) => {
    stubMatchMedia(true);
    const { props } = setup({ config });
    expect(screen.getByRole('button', { name: 'スマホ' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'PC' }));
    expect(frame()).toHaveStyle({ width: '1280px', height: '720px' });
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('LP: PC に切り替えて元に戻すと文字だけが戻り、確定を断られて戻っても PC のまま', async () => {
    stubMatchMedia(true);
    const { props, rerender } = setup();
    post({ type: 'select', index: 0 });
    post({ type: 'text', index: 0, text: '星の森' });
    await userEvent.click(screen.getByRole('button', { name: 'PC' }));
    await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
    expect(shown().lp.blocks[0].text).toBe('夜の森');
    expect(screen.getByRole('button', { name: 'PC' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'やり直す' }));
    rerender(<EditorOverlay {...props} hidden />);
    rerender(<EditorOverlay {...props} error="確定できませんでした" />);
    expect(shown().lp.blocks[0].text).toBe('星の森');
    expect(screen.getByRole('button', { name: 'PC' })).toHaveAttribute('aria-pressed', 'true');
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
    expect(within(errors).getByRole('listitem')).toHaveTextContent(
      '1 番目: 見出し1 文字以上にしてください',
    );
    expect(errors).not.toHaveTextContent('lp.blocks');
    expect(errors.closest('.side')).toContainElement(
      screen.getByRole('group', { name: '1 番目: 見出し' }),
    );
  });

  describe('直す所を開く（editor-open-errors.md）', () => {
    const opener = () => screen.queryByRole('button', { name: /^直す所を開く/ });

    it('LP: 直す所の数を出し、押すたびに順に開いて、誤りの欄に入力できる（R1・R2）', async () => {
      stubMatchMedia(true);
      setup();
      expect(opener()).toBeNull();
      const color = screen.getByLabelText('文字の色');
      await userEvent.clear(color);
      await userEvent.type(color, '#12');
      expect(opener()).toHaveTextContent('直す所を開く（1）');
      await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
      await userEvent.clear(screen.getByLabelText('文言（40 文字まで）'));
      expect(opener()).toHaveTextContent('直す所を開く（2）');
      await userEvent.click(screen.getByRole('button', { name: '文: 本文' }));

      const open = opener() as HTMLElement;
      await userEvent.click(open);
      expect(screen.getByLabelText('文字の色')).toHaveFocus();
      await userEvent.click(open);
      expect(screen.getByLabelText('文言（40 文字まで）')).toHaveFocus();
      await userEvent.click(open);
      expect(screen.getByLabelText('文字の色')).toHaveFocus();
    });

    it('LP: 1 つだけなら同じ所を開き直し、直すとボタンが消える。元に戻す 1 回で直す前に戻る（R1・R2・R6）', async () => {
      stubMatchMedia(true);
      setup();
      await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
      await userEvent.clear(screen.getByLabelText('文言（40 文字まで）'));
      await userEvent.click(opener() as HTMLElement);
      expect(screen.getByLabelText('文言（40 文字まで）')).toHaveFocus();
      await userEvent.click(screen.getByRole('button', { name: 'ページ全体' }));
      await userEvent.click(opener() as HTMLElement);
      expect(screen.getByLabelText('文言（40 文字まで）')).toHaveFocus();
      await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
      expect(screen.getByLabelText('文言（40 文字まで）')).toHaveValue('夜の森');
      expect(opener()).toBeNull();
    });

    it('360 度: 一覧の名前を押すと、そのオブジェクトの誤りの欄に入力できる（R3）', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene' });
      await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
      await userEvent.clear(screen.getByLabelText('大きさ（0.2〜3 倍）'));
      await userEvent.click(screen.getByRole('button', { name: '背景' }));
      const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
      expect(errors).not.toHaveTextContent('objects');
      await userEvent.click(within(errors).getByRole('button', { name: '2. 円すい を開く' }));
      expect(screen.getByLabelText('大きさ（0.2〜3 倍）')).toHaveFocus();
    });

    it('画像トラッキング: 部品の誤りの欄を開く（R2・R3）', async () => {
      stubMatchMedia(true);
      const media = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1, seconds: 5 }];
      setup({ config: itConfig, target: 'scene', media });
      await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
      await userEvent.clear(screen.getByLabelText('見出し（30 文字まで）'));
      await userEvent.click(screen.getByRole('button', { name: '配色' }));
      await userEvent.click(opener() as HTMLElement);
      expect(screen.getByLabelText('見出し（30 文字まで）')).toHaveFocus();
      // 見出しが空の間、左の一覧の名前は種類になる。直す所の名前も同じ
      await userEvent.click(screen.getByRole('button', { name: '配色' }));
      const left = within(screen.getByRole('navigation', { name: '一覧' }));
      const name = left.getByRole('button', { name: /^2\. / }).textContent;
      await userEvent.click(screen.getByRole('button', { name: `${name} を開く` }));
      expect(screen.getByLabelText('見出し（30 文字まで）')).toHaveFocus();
    });

    it('Enter を押し続けて開いても、開いた欄に改行を入れない。押し直した Enter は入る（R6）', async () => {
      stubMatchMedia(true);
      setup();
      await userEvent.click(screen.getByRole('button', { name: '文: 本文' }));
      await userEvent.clear(screen.getByLabelText(/^文言/));
      await userEvent.click(screen.getByRole('button', { name: 'ページ全体' }));
      await userEvent.click(opener() as HTMLElement);
      const text = screen.getByLabelText(/^文言/);
      expect(text).toHaveFocus();
      // fireEvent は、既定の動き（改行）を止めたときに false を返す
      expect(fireEvent.keyDown(text, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(text, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(text, { key: 'Enter' })).toBe(true);
      expect(fireEvent.keyDown(text, { key: 'Enter', repeat: true })).toBe(true);
    });

    it('同じ所に誤りの欄が 2 つあれば、1 行にまとめて、上の欄を開く（R3）', async () => {
      stubMatchMedia(true);
      const lp = { ...editConfig.lp, textColor: '#12', buttonColor: '#12' };
      setup({ config: { ...editConfig, lp } });
      const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
      const item = within(errors).getByRole('listitem');
      expect(item.textContent).toMatch(/^ページ全体/);
      expect(item.textContent?.match(/#RRGGBB/g)).toHaveLength(1);
      expect(opener()).toHaveTextContent('直す所を開く（1）');
      await userEvent.click(opener() as HTMLElement);
      expect(screen.getByLabelText('文字の色')).toHaveFocus();
    });

    it('開く先が決まらない誤りは文だけを出し、押すと一覧へ移る（R4）', async () => {
      stubMatchMedia(true);
      const objects = editConfig.objects.map((o) => ({ ...o, decoy: true }));
      const features = { ...editConfig.features, findGame: true };
      setup({ config: { ...editConfig, objects, features }, target: 'scene' });
      const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
      expect(within(errors).getByRole('listitem')).toHaveTextContent(/^探す物が 1 つもありません/);
      expect(within(errors).queryByRole('button')).toBeNull();
      expect(opener()).toHaveTextContent('直す所を開く（1）');
      await userEvent.click(opener() as HTMLElement);
      expect(errors).toHaveFocus();
    });

    it('開いた先に誤りの欄が無ければ、一覧へ移る（R4）', async () => {
      stubMatchMedia(true);
      setup({
        config: { ...editConfig, ui: { ...editConfig.ui, reticle: true } },
        target: 'scene',
      });
      await userEvent.click(opener() as HTMLElement);
      expect(screen.getByRole('button', { name: '体験中の UI' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByText('確定する前に直してください').parentElement).toHaveFocus();
    });

    it('アップロードを待つ間は押せず、狭い画面では出さない（R5）', async () => {
      stubMatchMedia(true);
      const broken = { ...editConfig, lp: { ...editConfig.lp, textColor: '#12' } };
      const { unmount } = setup({
        config: broken,
        onUpload: vi.fn(() => new Promise(() => {}) as never),
      });
      expect(opener()).toBeEnabled();
      await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
      await userEvent.upload(
        screen.getByLabelText('背景の画像をアップロード'),
        new File(['x'], 'a.png', { type: 'image/png' }),
      );
      expect(screen.getByRole('status')).toBeInTheDocument();
      expect(opener()).toBeDisabled();
      // 一覧の名前は、編集をまとめて止めている中にある
      const place = screen.getByText('ページ全体', { selector: '[aria-label]' });
      expect(place.closest('[inert]')).not.toBeNull();
      unmount();
      stubMatchMedia(false);
      setup({ config: broken });
      expect(opener()).toBeNull();
    });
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
    expect(screen.queryByLabelText('X（右が +）')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '位置（m）' }));
    expect(screen.getByLabelText('X（右が +）')).toHaveValue(3);
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ layout: { type: 'manual' } }),
    );
  });

  it('3D: すべての物をはずれにすると、理由を出して確定を押せない（find-game-decoy.md の R8）', async () => {
    stubMatchMedia(true);
    const objects = editConfig.objects.map((o, i) => (i === 0 ? o : { ...o, decoy: true }));
    const features = { ...editConfig.features, findGame: true };
    setup({ config: { ...editConfig, objects, features }, target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: /^1\. A/ }));
    const decoy = screen.getByRole('checkbox', { name: 'はずれにする' });
    await userEvent.click(decoy);
    const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
    expect(errors).toHaveTextContent('探す物が 1 つもありません');
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    await userEvent.click(decoy);
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
  });

  it('3D: 背景を、全部見つけたときの景色と同じにすると、理由を出して確定を押せない（find-game-clear-scene.md の R8）', async () => {
    stubMatchMedia(true);
    const features = { ...editConfig.features, findGame: true, clearScene: 'beach-day' as const };
    const background = { type: 'scene', scene: 'pirate-cave' } as const;
    setup({ config: { ...editConfig, background, features }, target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    const errors = screen.getByText('確定する前に直してください').parentElement as HTMLElement;
    expect(errors).toHaveTextContent('背景と同じ景色です');
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '竹林の道' }));
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
  });

  it('画像トラッキング: LP は画像トラッキングのページで編集する', () => {
    stubMatchMedia(true);
    setup({ config: itConfig, target: 'lp' });
    expect(frame().title).toBe('LP のキャンバス');
    expect(frame().getAttribute('srcdoc')).toContain('<body class="image-tracking ');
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

describe('EditorOverlay の元に戻す・やり直す', () => {
  /** 「個別に指定」で置いた設定 */
  const onFloor = (objects: Ar360Config['objects']): Ar360Config => ({
    ...editConfig,
    layout: { type: 'manual' },
    objects: objects.map((o, i) => ({ ...o, azimuth: i * 90, distance: 5 })),
  });
  const undo = () => screen.getByRole('button', { name: '元に戻す' });
  const redo = () => screen.getByRole('button', { name: 'やり直す' });
  /** 直した時刻を進める（続けて直した分にまとめない） */
  function clock() {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return (ms: number) => {
      now += ms;
    };
  }
  const press = (target: Window | Element, options: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...options });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  };
  /** 組み直したページが開いた（jsdom の srcdoc はすぐには開かない） */
  const nextPage = () =>
    Object.defineProperty(frame(), 'contentDocument', {
      value: document.implementation.createHTMLDocument(),
      configurable: true,
    });
  /** 自分あての知らせを届ける（jsdom の postMessage は送り主とオリジンを付けない） */
  const deliver = (data: unknown) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data, source: window, origin: window.location.origin }),
      );
    });
  /** 中央のページの中でキーを押し、そのキーの知らせが順番どおり届くまで進める */
  const pressInFrame = (options: KeyboardEventInit) => {
    const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    const event = press(frame().contentWindow as Window, options);
    const sent = send.mock.calls as unknown[][];
    for (const [data, origin] of sent) {
      expect(origin).toBe(window.location.origin);
      deliver(data);
    }
    send.mockRestore();
    return event;
  };
  const CTRL_Z = { key: 'z', ctrlKey: true };
  const CTRL_SHIFT_Z = { key: 'Z', ctrlKey: true, shiftKey: true };

  it('左に閉じる、右に元に戻す・やり直す・確定が並び、開いた直後はどちらも押せない。1 回分ずつ戻る・進む', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    const names = screen.getAllByRole('button').map((b) => b.title || b.textContent);
    expect(names.slice(0, 4)).toEqual([
      '閉じる',
      '元に戻す（Ctrl+Z / ⌘Z）',
      'やり直す（Ctrl+Shift+Z / ⌘⇧Z）',
      '確定',
    ]);
    expect(undo()).toBeDisabled();
    expect(redo()).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    expect(shown().lp.align).toBe('left');
    expect(redo()).toBeDisabled();
    await userEvent.click(undo());
    expect(screen.getByLabelText('揃え')).toHaveValue('center');
    expect(shown().lp.align).toBe('center');
    expect(undo()).toBeDisabled();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
    await userEvent.click(redo());
    expect(shown().lp.align).toBe('left');
    expect(redo()).toBeDisabled();
    await userEvent.click(undo());
    // すべて戻したら、変更が無いときと同じく確かめずに閉じる
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('配色は続けて押しても 1 回ずつ戻り、同じ配色を押し直しても戻す回数は増えない', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    const palette = (name: string) => screen.getByRole('button', { name });
    await userEvent.click(palette('配色'));
    await userEvent.click(palette('海'));
    await userEvent.click(palette('海'));
    await userEvent.click(palette('森'));
    expect(palette('森')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(palette('海')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(palette('海')).toHaveAttribute('aria-pressed', 'false');
    expect(undo()).toBeDisabled();
  });

  it('季節・行事は続けて押しても 1 回ずつ戻り、同じものを押し直しても戻す回数は増えない', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    const button = (name: string) => screen.getByRole('button', { name });
    await userEvent.click(button('季節・行事'));
    await userEvent.click(button('お正月'));
    await userEvent.click(button('お正月'));
    await userEvent.click(button('紅葉'));
    expect(button('紅葉')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'false');
    expect(undo()).toBeDisabled();
  });

  describe('機能を OFF にしたときの、体験中の UI の片付け（editor-feature-off.md）', () => {
    const game: Ar360Config = {
      ...editConfig,
      features: { ...editConfig.features, findGame: true, fireworks: true },
      ui: { ...editConfig.ui, compass: 'top', sound: 'bottom', counter: 'top', reticle: true },
    };
    const open = (name: string) => userEvent.click(screen.getByRole('button', { name }));
    const toggle = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }));
    /** 体験中の UI を開いて [目盛り, 音のボタン, 見つけた数, 照準] を読み、「機能」に戻る */
    async function ui() {
      await open('体験中の UI');
      const values = ['目盛り', '音のボタン', '見つけた数'].map(
        (name) => (screen.getByRole('combobox', { name }) as HTMLSelectElement).value,
      );
      const { checked } = screen.getByRole('checkbox', { name: '照準を出す' }) as HTMLInputElement;
      await open('機能');
      return [...values, checked];
    }
    const SHOWN = ['top', 'bottom', 'top', true];

    async function start(config = game) {
      const media = stubMatchMedia(true);
      const tick = clock();
      const { props } = setup({ target: 'scene', config });
      await open('機能');
      return { media, tick, props };
    }

    it('R1〜R4: OFF にするとそのまま確定でき、ON に戻すと元の場所に戻る。どちらも 1 回で戻せる', async () => {
      const { props } = await start();
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(['top', 'bottom', 'none', false]);
      await toggle('花火');
      expect(await ui()).toEqual(['top', 'none', 'none', false]);
      expect(screen.queryByText('確定する前に直してください')).toBeNull();
      await open('確定');
      expect(props.onConfirm).toHaveBeenCalledWith({
        ...game,
        features: editConfig.features,
        ui: { ...editConfig.ui, compass: 'top' },
      });
      await userEvent.click(undo());
      expect(await ui()).toEqual(['top', 'bottom', 'none', false]);
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(SHOWN);
    });

    it('R3: OFF → ON の後に「元に戻す」を押しても、もう一度 ON にすれば戻る', async () => {
      await start();
      await toggle('見つけるゲーム');
      await toggle('見つけるゲーム');
      await userEvent.click(undo());
      expect(await ui()).toEqual(['top', 'bottom', 'none', false]);
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(SHOWN);
    });

    it('R3: 取り消した置き場所には戻さない', async () => {
      await start(editConfig);
      await toggle('見つけるゲーム');
      await open('体験中の UI');
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '見つけた数' }), 'top');
      await open('機能');
      await toggle('見つけるゲーム');
      for (let i = 0; i < 3; i += 1) await userEvent.click(undo());
      expect(undo()).toBeDisabled();
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(['none', 'none', 'none', false]);
    });

    it.each([
      ['すぐに', 0],
      ['間を空けて', 2000],
    ])('R3: OFF の間に自分で%s選び直した物は、戻さない', async (_, ms) => {
      const { tick } = await start();
      await toggle('花火');
      await open('体験中の UI');
      const sound = () => screen.getByRole('combobox', { name: '音のボタン' });
      await userEvent.selectOptions(sound(), 'top');
      expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
      tick(ms);
      await userEvent.selectOptions(sound(), 'none');
      await open('機能');
      await toggle('花火');
      expect(await ui()).toEqual(['top', 'none', 'top', true]);
    });

    it('R3: OFF を取り消した後に選び直した場所を、次の OFF → ON で残す', async () => {
      await start();
      await toggle('見つけるゲーム');
      await userEvent.click(undo());
      await open('体験中の UI');
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '見つけた数' }), 'none');
      await open('機能');
      await toggle('見つけるゲーム');
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(['top', 'bottom', 'none', true]);
    });

    it('R3: 途中で画面が狭くなっても、ON に戻すと戻る', async () => {
      const { media } = await start();
      await toggle('見つけるゲーム');
      media.set(false);
      media.set(true);
      await toggle('見つけるゲーム');
      expect(await ui()).toEqual(SHOWN);
    });

    it('R3: 音は、環境音を選んでも・季節のセットで付けても戻る', async () => {
      await start();
      await toggle('花火');
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '環境音' }), 'waves');
      expect(await ui()).toEqual(SHOWN);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: '環境音' }), 'none');
      expect(await ui()).toEqual(['top', 'none', 'top', true]);
      await open('季節・行事');
      await open('雪');
      expect(await ui()).toEqual(SHOWN);
    });
  });

  it('画像トラッキングでも、季節・行事は続けて押すと 1 回ずつ戻り、打ちかけの色の誤りも消える', async () => {
    stubMatchMedia(true);
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
    const parts = [{ type: 'shape', shape: 'box', spin: true, color: '#FF', ...at } as const];
    setup({ target: 'scene', config: { ...itConfig, parts, ui: { sound: 'none' } } });
    const button = (name: string) => screen.getByRole('button', { name });
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    await userEvent.click(button('季節・行事'));
    await userEvent.click(button('お正月'));
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    await userEvent.click(button('お正月'));
    await userEvent.click(button('紅葉'));
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'false');
    expect(undo()).toBeDisabled();
  });

  it('画像トラッキングで、変わるのが周囲の演出だけのセットを続けて押しても、1 回ずつ戻る', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene', config: { ...itConfig, parts: [], ui: { sound: 'none' } } });
    const button = (name: string) => screen.getByRole('button', { name });
    await userEvent.click(button('季節・行事'));
    // この 3 つは環境音が同じ
    for (const name of ['お正月', 'バレンタイン', 'さくら']) await userEvent.click(button(name));
    await userEvent.click(undo());
    expect(button('バレンタイン')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('お正月')).toHaveAttribute('aria-pressed', 'false');
    expect(undo()).toBeDisabled();
  });

  it('見つけたときの光の見本は、続けて押しても 1 回ずつ戻り、いまの光では増えない。開いたかどうかは移っても続く（editor-found-light-picker.md の R4・R6）', async () => {
    stubMatchMedia(true);
    const config: Props['config'] = { ...itConfig, parts: [], ui: { sound: 'none' } };
    const { unmount } = setup({ target: 'scene', config });
    const field = () => screen.getByLabelText('見つけたときの光');
    const list = () => screen.queryByRole('list', { name: '見つけたときの光の見本' });
    const press = (name: string) =>
      userEvent.click(within(list() as HTMLElement).getByRole('button', { name }));
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    await userEvent.click(
      within(field().closest('[data-picker]') as HTMLElement).getByRole('button', {
        name: '見本から選ぶ',
      }),
    );
    await press('なし');
    expect(undo()).toBeDisabled();
    await press('縁を走る光');
    await press('横切る光');
    await userEvent.click(undo());
    expect(field()).toHaveValue('frame');
    await userEvent.click(undo());
    expect(field()).toHaveValue('none');
    expect(undo()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '配色' }));
    expect(list()).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(list()).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'タップの演出の見本' })).toBeNull();
    unmount();
    setup({ target: 'scene', config });
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(field()).toHaveValue('none');
    expect(list()).toBeNull();
  });

  it('花火の色を打っている途中で花火を OFF にすると確定でき、「元に戻す」1 回で打っていた色に戻る（firework-colors.md の R6）', async () => {
    stubMatchMedia(true);
    const features = {
      ...itConfig.features,
      fireworks: true,
      fireworkColors: ['#0068B7', '#FF'],
    };
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
    const parts = [{ type: 'shape', shape: 'box', spin: true, color: '#000000', ...at } as const];
    setup({ target: 'scene', config: { ...itConfig, parts, features, ui: { sound: 'none' } } });
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '花火' }));
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    await userEvent.click(undo());
    expect(screen.getByLabelText('花火の色 1')).toHaveValue('#0068B7');
    expect(screen.getByLabelText('花火の色 2')).toHaveValue('#FF');
    expect(undo()).toBeDisabled();
  });

  it('画像トラッキングでも、配色は続けて押すと 1 回ずつ戻り、打ちかけの色の誤りも消える', async () => {
    stubMatchMedia(true);
    const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
    const shape = { type: 'shape', shape: 'box', spin: true, ...at } as const;
    const parts = [
      { ...shape, color: '#FF' },
      { ...shape, color: '#000000' },
    ];
    const tap = { type: 'confetti' as const, colors: ['#AAAAAA', '#BBBBBB'] };
    const features = { ...itConfig.features, tap };
    setup({ target: 'scene', config: { ...itConfig, parts, features, ui: { sound: 'none' } } });
    const button = (name: string) => screen.getByRole('button', { name });
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    await userEvent.click(button('配色'));
    await userEvent.click(button('海'));
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    await userEvent.click(button('海'));
    await userEvent.click(button('森'));
    await userEvent.click(undo());
    expect(button('海')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('海')).toHaveAttribute('aria-pressed', 'false');
    expect(undo()).toBeDisabled();
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    await userEvent.click(button('機能'));
    expect(screen.getByDisplayValue('#AAAAAA')).toBeInTheDocument();
    expect(screen.getByDisplayValue('#BBBBBB')).toBeInTheDocument();
  });

  it('景色は続けて押しても 1 回ずつ戻り、同じ景色を押し直しても戻す回数は増えない', async () => {
    stubMatchMedia(true);
    clock();
    const background = { type: 'scene' as const, scene: 'beach-day' as const };
    setup({ target: 'scene', config: { ...editConfig, background } });
    const button = (name: string) => screen.getByRole('button', { name });
    await userEvent.click(button('背景'));
    expect(button('昼の海辺')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(button('竹林の道'));
    await userEvent.click(button('お菓子の国'));
    await userEvent.click(button('お菓子の国'));
    expect(button('お菓子の国')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('竹林の道')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(button('昼の海辺')).toHaveAttribute('aria-pressed', 'true');
    expect(undo()).toBeDisabled();
  });

  it('LP の見た目のセットは続けて押しても 1 回ずつ戻り、同じセットを押し直しても戻す回数は増えない', async () => {
    stubMatchMedia(true);
    clock();
    setup();
    const theme = (name: string) => screen.getByRole('button', { name });
    const textColor = () => screen.getByLabelText('文字の色');
    await userEvent.click(theme('海'));
    await userEvent.click(theme('森'));
    await userEvent.click(theme('森'));
    expect(textColor()).toHaveValue('#1F2C20');
    await userEvent.click(undo());
    expect(textColor()).toHaveValue('#042534');
    expect(theme('海')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(textColor()).toHaveValue(editConfig.lp.textColor);
    expect(undo()).toBeDisabled();
  });

  it('ロゴの色の配色は、続けて押しても 1 回ずつ戻る（茶のロゴでは、白地と淡い色は背景の色しか違わない）', async () => {
    stubMatchMedia(true);
    clock();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('png')),
    );
    vi.mocked(readImageColors).mockResolvedValue({ main: [{ color: '#7B4A12', share: 100 }] });
    const logo = { type: 'logo' as const, file: 'image-2.png', alt: '' };
    const { lp } = editConfig;
    setup({ config: { ...editConfig, lp: { ...lp, blocks: [logo, ...lp.blocks] } } });
    const ground = () => screen.getByLabelText('背景の色');
    await userEvent.click(await screen.findByRole('button', { name: '白地' }));
    await userEvent.click(screen.getByRole('button', { name: '淡い色' }));
    await userEvent.click(undo());
    expect(ground()).toHaveValue('#FFFFFF');
    expect(screen.getByRole('button', { name: '白地' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(ground()).toHaveValue('#FBF7EF');
    expect(undo()).toBeDisabled();
    vi.unstubAllGlobals();
  });

  it('読みにくい色の知らせは確定を止めず、直した分は 1 回で前の色と知らせに戻る', async () => {
    stubMatchMedia(true);
    const wait = clock();
    setup();
    const textColor = () => screen.getByLabelText('文字の色');
    const { color } = editConfig.lp.background as { color: string };
    fireEvent.change(textColor(), { target: { value: color } });
    const hint = '文字と背景の明るさが近く、屋外のスマホなどで読みにくくなります';
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
    wait(1001);
    await userEvent.click(screen.getByRole('button', { name: '文字を濃い灰色にする' }));
    expect(textColor()).toHaveValue('#222222');
    expect(screen.queryByText(hint)).toBeNull();
    await userEvent.click(undo());
    expect(textColor()).toHaveValue(color);
    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it.each([
    ['配色', '海'],
    ['季節・行事', 'あじさい'],
  ])('打ちかけの色の誤りは、%sを選ぶと消えて確定できる', async (section, set) => {
    stubMatchMedia(true);
    const [first, ...rest] = editConfig.objects;
    const typing = { ...editConfig, objects: [{ ...first, color: '#FF' }, ...rest] };
    setup({ target: 'scene', config: typing as typeof editConfig });
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: section }));
    await userEvent.click(screen.getByRole('button', { name: set }));
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    expect(screen.getByRole('button', { name: '確定' })).toBeEnabled();
  });

  it('キャンバスと右の設定で直した分が 1 本の順番で戻り、誤りの一覧も消える', async () => {
    stubMatchMedia(true);
    const wait = clock();
    setup();
    post({ type: 'select', index: 0 });
    post({ type: 'text', index: 0, text: '' });
    expect(screen.getByText('確定する前に直してください')).toBeInTheDocument();
    wait(2000);
    await userEvent.click(screen.getByRole('button', { name: 'ページ全体' }));
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    await userEvent.click(undo());
    expect(shown().lp.align).toBe('center');
    expect(shown().lp.blocks[0].text).toBe('');
    await userEvent.click(undo());
    expect(shown().lp.blocks[0].text).toBe('夜の森');
    expect(screen.queryByText('確定する前に直してください')).toBeNull();
    // 直す直前に選んでいた見出しが選ばれている
    expect(screen.getByLabelText('文言（40 文字まで）')).toHaveValue('夜の森');
  });

  it('3D: 消したオブジェクトが戻り、消す直前に選んでいたものが選ばれる。やり直すと戻す直前のもの', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    await userEvent.click(screen.getByRole('button', { name: '選んだオブジェクトを削除' }));
    expect(screen.queryByRole('button', { name: '2. 円すい' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.click(undo());
    expect(screen.getByRole('button', { name: '2. 円すい' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(redo());
    expect(screen.queryByRole('button', { name: '2. 円すい' })).toBeNull();
    expect(screen.getByRole('button', { name: '背景' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('3D: 続けて並べ替えても 1 つずつ戻り、動かした物が選ばれたままになる', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    const selected = (name: string) =>
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    const backward = () => screen.getByRole('button', { name: '選んだオブジェクトの順番を後ろへ' });
    await userEvent.click(backward());
    await userEvent.click(backward());
    selected('3. A');
    await userEvent.click(undo());
    selected('2. A');
    await userEvent.click(undo());
    selected('1. A');
    expect(undo()).toBeDisabled();
    await userEvent.click(redo());
    await userEvent.click(redo());
    selected('3. A');
    expect(screen.getByRole('button', { name: '1. 円すい' })).toBeInTheDocument();
  });

  it('画像トラッキングの 3D でも、選んでいた部品ごと戻る', async () => {
    stubMatchMedia(true);
    setup({ config: itConfig, target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
    const heading = screen.getByLabelText('見出し（30 文字まで）');
    await userEvent.type(heading, '！');
    expect(shown().parts[1].heading).toBe('新発売！');
    await userEvent.click(undo());
    expect(shown().parts[1].heading).toBe('新発売');
    expect(screen.getByLabelText('見出し（30 文字まで）')).toHaveValue('新発売');
  });

  it('入力欄でのキーも編集画面の取り消しになり、ブラウザの取り消しは働かせない', async () => {
    stubMatchMedia(true);
    setup();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    const text = screen.getByLabelText('文言（40 文字まで）');
    await userEvent.type(text, 'へよう');
    expect(press(text, CTRL_Z).defaultPrevented).toBe(true);
    expect(text).toHaveValue('夜の森');
    expect(text).toHaveFocus();
    expect(press(text, CTRL_SHIFT_Z).defaultPrevented).toBe(true);
    expect(text).toHaveValue('夜の森へよう');
    press(text, CTRL_Z);
    // 戻せる分が無くても、ブラウザの取り消しに渡さない
    expect(press(text, CTRL_Z).defaultPrevented).toBe(true);
    expect(text).toHaveValue('夜の森');
    expect(press(text, { key: 'z' }).defaultPrevented).toBe(false);
  });

  it('キャンバスの中のキーでも戻り、組み直したらフォーカスを編集画面に移して続けて使える', () => {
    stubMatchMedia(true);
    const wait = clock();
    setup();
    post({ type: 'select', index: 0 });
    post({ type: 'text', index: 0, text: '星' });
    wait(2000);
    post({ type: 'text', index: 0, text: '星空' });
    frame().focus();
    const event = pressInFrame(CTRL_Z);
    expect(event.defaultPrevented).toBe(true);
    expect(shown().lp.blocks[0].text).toBe('星');
    const dialog = screen.getByRole('dialog', { name: 'LP の編集' });
    expect(dialog).toHaveFocus();
    press(dialog, CTRL_Z);
    expect(shown().lp.blocks[0].text).toBe('夜の森');
  });

  it('3D ビューの中のキーで戻しても、組み直さないのでフォーカスは移さない（W・E・R を続けて使える）', () => {
    stubMatchMedia(true);
    const { props } = setup({ target: 'scene' });
    post({
      type: 'transform',
      index: 1,
      position: { x: 3, y: 1, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 2,
    });
    expect(undo()).toBeEnabled();
    pressInFrame(CTRL_Z);
    expect(undo()).toBeDisabled();
    expect(redo()).toBeEnabled();
    expect(screen.getByRole('dialog', { name: '3D の編集' })).not.toHaveFocus();
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ['360 度の 3D', { target: 'scene' as const }, '2. 円すい', '選んだオブジェクトを複製'],
    [
      '画像トラッキングの 3D',
      {
        target: 'scene' as const,
        config: {
          ...itConfig,
          parts: [{ ...itConfig.parts[1], links: [], afterVideo: undefined }],
        },
      },
      '1. 新発売',
      '選んだ部品を複製',
    ],
    ['LP', { target: 'lp' as const }, '見出し: 夜の森', '選んだ部品を複製'],
  ])(
    '%s で続けて複製しても 1 つずつ戻り、直前の複製が選ばれる（editor-duplicate.md の R6）',
    async (_, options, item, copyName) => {
      stubMatchMedia(true);
      setup(options as never);
      const label = item.replace(/^\d+\. /, '');
      const rows = () =>
        within(screen.getByRole('navigation'))
          .getAllByRole('button', { pressed: undefined })
          .filter((b) => b.hasAttribute('aria-pressed') && b.textContent?.endsWith(label));
      const pressed = () => rows().map((b) => b.getAttribute('aria-pressed'));
      await userEvent.click(screen.getByRole('button', { name: item }));
      const copy = () => screen.getByRole('button', { name: copyName });
      await userEvent.click(copy());
      const once = pressed();
      expect(once).toEqual(['false', 'true']);
      await userEvent.click(copy());
      expect(rows()).toHaveLength(3);
      await userEvent.click(undo());
      expect(pressed()).toEqual(once);
      await userEvent.click(undo());
      expect(pressed()).toEqual(['true']);
      expect(undo()).toBeDisabled();
    },
  );

  it('9 か所のボタンは、続けて押しても 1 回ずつ戻り、いまの場所を押しても 1 回分にならない（part-place-picker.md の R4）', async () => {
    stubMatchMedia(true);
    const part = {
      type: 'text',
      text: 'あ',
      color: '#000000',
      x: 0,
      y: 0,
      z: 0,
      size: 0.5,
      tilt: 90,
      appear: 'fade',
    } as const;
    const uploads = [{ file: 'image-1.jpg', width: 2000, height: 3000, bytes: 1 }];
    setup({ target: 'scene', config: { ...itConfig, parts: [part] }, uploads });
    await userEvent.click(screen.getByRole('button', { name: '1. あ' }));
    await userEvent.click(screen.getByRole('button', { name: '置き場所' }));
    const place = (name: string) => screen.getByRole('button', { name: `${name}に置く` });
    await userEvent.click(place('中央'));
    expect(undo()).toBeDisabled();
    await userEvent.click(place('右上'));
    await userEvent.click(place('左下'));
    expect(place('左下')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(place('右上')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(place('中央')).toHaveAttribute('aria-pressed', 'true');
    expect(undo()).toBeDisabled();
  });

  it('形の見本は、キーで続けて選んでも 1 回ずつ戻り、いまの形を押しても 1 回分にならない。開き直すと閉じている（editor-shape-picker.md の R4〜R6）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '形の見本' })).getByRole('button', { name });
    await userEvent.click(sample('円すい'));
    expect(undo()).toBeDisabled();
    sample('ハート').focus();
    await userEvent.tab();
    expect(sample('星')).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(sample('星')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(sample('三日月')).toHaveAttribute('aria-pressed', 'true');
    expect(sample('三日月')).toHaveFocus();
    await userEvent.click(undo());
    expect(sample('星')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(undo());
    expect(sample('円すい')).toHaveAttribute('aria-pressed', 'true');
    expect(undo()).toBeDisabled();
    unmount();
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    expect(screen.getByRole('button', { name: '見本から選ぶ' })).toBeInTheDocument();
  });

  it('並べ方の見本は、続けて押しても 1 回ずつ戻り、手で決めた場所にも戻る。開閉は形の見本と別に覚える（editor-layout-picker.md の R4・R6）', async () => {
    stubMatchMedia(true);
    const placed = {
      ...editConfig,
      layout: { type: 'manual' as const },
      objects: editConfig.objects.map((o, n) => ({ ...o, azimuth: n * 40, distance: 3 + n })),
    };
    const { unmount } = setup({ target: 'scene', config: placed });
    const position = async () => {
      await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
      return ['X（右が +）', 'Z（手前が +）'].map(
        (name) => (screen.getByLabelText(name) as HTMLInputElement).value,
      );
    };
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    await userEvent.click(screen.getByRole('button', { name: '位置（m）' }));
    const before = await position();
    const layout = () => screen.getByRole('button', { name: '並べ方' });
    await userEvent.click(layout());
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '並べ方の見本' })).getByRole('button', { name });
    await userEvent.click(sample('正面に弧'));
    await userEvent.click(sample('らせん'));
    await userEvent.click(sample('らせん'));
    expect(screen.getByLabelText('並べ方')).toHaveValue('spiral');
    await userEvent.click(undo());
    expect(screen.getByLabelText('並べ方')).toHaveValue('arc');
    await userEvent.click(undo());
    expect(screen.getByLabelText('並べ方')).toHaveValue('manual');
    expect(undo()).toBeDisabled();
    expect(await position()).toEqual(before);
    expect(screen.getByRole('button', { name: '見本から選ぶ' })).toBeInTheDocument();
    await userEvent.click(layout());
    expect(sample('らせん')).toBeInTheDocument();
    unmount();
    setup({ target: 'scene' });
    await userEvent.click(layout());
    expect(screen.getByRole('button', { name: '見本から選ぶ' })).toBeInTheDocument();
  });

  it('揺れ方の見本は、続けて押しても 1 回ずつ戻り、いまの揺れ方では増えない。開閉は形の見本と別に覚える（editor-motion-picker.md の R4・R6）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup({ target: 'scene' });
    const select = (name: string) => userEvent.click(screen.getByRole('button', { name }));
    await select('2. 円すい');
    await select('動き');
    const motion = () => screen.getByRole('combobox', { name: '揺れ方' });
    const before = (motion() as HTMLSelectElement).value;
    const toggles = () => screen.getAllByRole('button', { name: '見本から選ぶ' });
    const total = toggles().length;
    await userEvent.click(toggles()[total - 1] as HTMLElement);
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '揺れ方の見本' })).getByRole('button', { name });
    await userEvent.click(
      within(motion().closest('fieldset') as HTMLElement).getByRole('button', { pressed: true }),
    );
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('弾む'));
    await userEvent.click(sample('脈打つ'));
    await userEvent.click(sample('脈打つ'));
    await userEvent.click(undo());
    expect(motion()).toHaveValue('bounce');
    await userEvent.click(undo());
    expect(motion()).toHaveValue(before);
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('脈打つ'));
    await select('1. A');
    const pressed = () =>
      within(screen.getByRole('list', { name: '揺れ方の見本' }))
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);
    expect(pressed()).toEqual(['ふわふわ浮く']);
    await select('2. 円すい');
    expect(pressed()).toEqual(['脈打つ']);
    expect(screen.queryByRole('list', { name: '形の見本' })).toBeNull();
    unmount();
    setup({ target: 'scene' });
    await select('2. 円すい');
    await select('動き');
    expect(screen.queryByRole('list', { name: '揺れ方の見本' })).toBeNull();
  });

  it('押したときの演出の見本は、続けて押しても 1 回ずつ戻り、いまの演出では増えない（editor-tap-picker.md の R4・R7）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup({ target: 'scene' });
    const open = async () => {
      await userEvent.click(screen.getByRole('button', { name: '機能' }));
      return within(screen.getByRole('group', { name: '機能' }));
    };
    const features = await open();
    await userEvent.click(
      within(
        features.getByLabelText('押したときの演出').closest('[data-picker]') as HTMLElement,
      ).getByRole('button', { name: '見本から選ぶ' }),
    );
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '押したときの演出の見本' })).getByRole('button', {
        name,
      });
    await userEvent.click(sample('出さない'));
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('紙吹雪'));
    await userEvent.click(sample('ハート'));
    await userEvent.click(undo());
    expect(screen.getByLabelText('押したときの演出')).toHaveValue('confetti');
    await userEvent.click(undo());
    expect(screen.getByLabelText('押したときの演出')).toHaveValue('none');
    expect(undo()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    expect(screen.queryByRole('list', { name: '押したときの演出の見本' })).toBeNull();
    await open();
    expect(sample('出さない')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: '登場のしかたの見本' })).toBeNull();
    unmount();
    setup({ target: 'scene' });
    await open();
    expect(screen.queryByRole('list', { name: '押したときの演出の見本' })).toBeNull();
  });

  it('周囲の演出の見本は、続けて押しても 1 回ずつ戻り、いまの演出では増えない（editor-ambient-picker.md の R4・R6）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup({ target: 'scene' });
    const open = async () => {
      await userEvent.click(screen.getByRole('button', { name: '機能' }));
      return within(screen.getByRole('group', { name: '機能' }));
    };
    const features = await open();
    await userEvent.click(
      within(
        features.getByLabelText('周囲の演出').closest('[data-picker]') as HTMLElement,
      ).getByRole('button', { name: '見本から選ぶ' }),
    );
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '周囲の演出の見本' })).getByRole('button', { name });
    await userEvent.click(sample('なし'));
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('雪'));
    await userEvent.click(sample('桜'));
    await userEvent.click(undo());
    expect(screen.getByLabelText('周囲の演出')).toHaveValue('snow');

    // 直した色と量は、いまの演出の見本を押しても戻らない
    fireEvent.change(screen.getByLabelText('色 1'), { target: { value: '#00FF00' } });
    await userEvent.selectOptions(screen.getByLabelText('量'), '多め');
    await userEvent.click(sample('雪'));
    expect(screen.getByLabelText('色 1')).toHaveValue('#00FF00');
    expect(screen.getByLabelText('量')).toHaveValue('many');
    await userEvent.click(undo());
    expect(screen.getByLabelText('量')).toHaveValue('normal');
    await userEvent.click(undo());
    expect(screen.getByLabelText('色 1')).toHaveValue('#FFFFFF');
    await userEvent.click(undo());
    expect(screen.getByLabelText('周囲の演出')).toHaveValue('none');
    expect(undo()).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    expect(screen.queryByRole('list', { name: '周囲の演出の見本' })).toBeNull();
    await open();
    expect(sample('なし')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: '押したときの演出の見本' })).toBeNull();
    unmount();
    setup({ target: 'scene' });
    await open();
    expect(screen.queryByRole('list', { name: '周囲の演出の見本' })).toBeNull();
  });

  it('登場のしかたの見本は、続けて押しても 1 回ずつ戻り、いまの登場のしかたでは増えない（editor-entrance-picker.md の R4・R7）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup({ target: 'scene' });
    const open = async () => {
      await userEvent.click(screen.getByRole('button', { name: '機能' }));
      return within(screen.getByRole('group', { name: '機能' }));
    };
    const features = await open();
    await userEvent.click(
      within(
        features.getByLabelText('登場のしかた').closest('[data-picker]') as HTMLElement,
      ).getByRole('button', { name: '見本から選ぶ' }),
    );
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '登場のしかたの見本' })).getByRole('button', {
        name,
      });
    await userEvent.click(sample('ふくらむ'));
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('降ってくる'));
    await userEvent.click(sample('浮き上がる'));
    await userEvent.click(undo());
    expect(screen.getByLabelText('登場のしかた')).toHaveValue('drop');
    await userEvent.click(undo());
    expect(screen.getByLabelText('登場のしかた')).toHaveValue('pop');
    expect(undo()).toBeDisabled();
    unmount();
    setup({ target: 'scene' });
    await open();
    expect(screen.queryByRole('list', { name: '登場のしかたの見本' })).toBeNull();
  });

  it('LP の背景の模様の見本は、続けて押しても 1 回ずつ戻り、いまの模様では増えない。開閉は飾り・動きと別に覚える（lp-editor-style-samples.md の R4・R6）', async () => {
    stubMatchMedia(true);
    const { unmount } = setup();
    const pattern = () => screen.getByRole('combobox', { name: '背景の模様' });
    const open = () =>
      userEvent.click(
        within(pattern().closest('[data-picker]') as HTMLElement).getByRole('button', {
          name: '見本から選ぶ',
        }),
      );
    const sample = (name: string) =>
      within(screen.getByRole('list', { name: '背景の模様の見本' })).getByRole('button', { name });
    await open();
    await userEvent.click(sample('なし'));
    expect(undo()).toBeDisabled();
    await userEvent.click(sample('水玉'));
    await userEvent.click(sample('星'));
    await userEvent.click(sample('星'));
    await userEvent.click(undo());
    expect(pattern()).toHaveValue('dots');
    await userEvent.click(undo());
    expect(pattern()).toHaveValue('none');
    expect(undo()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(screen.queryByRole('combobox', { name: '背景の模様' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'ページ全体' }));
    expect(sample('なし')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('list', { name: '見出しの飾りの見本' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'ボタンの動きの見本' })).toBeNull();
    unmount();
    setup();
    expect(screen.queryByRole('list', { name: '背景の模様の見本' })).toBeNull();
  });

  describe('環境音を聞いて選ぶ（editor-sound-samples.md）', () => {
    const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
    /** 「機能」の欄を開いて「波」を鳴らす */
    const listen = async () => {
      stubMatchMedia(true);
      const view = setup({ target: 'scene' });
      await click('機能');
      await click('環境音を聞いて選ぶ');
      await click('「波」を聞く');
      vi.mocked(stopSoundSample).mockClear();
      return view;
    };

    beforeEach(() => {
      let onStop: (() => void) | undefined;
      vi.mocked(playSoundSample)
        .mockReset()
        .mockImplementation((_, stopped) => {
          onStop = stopped;
          return true;
        });
      vi.mocked(stopSoundSample)
        .mockReset()
        .mockImplementation(() => onStop?.());
    });

    it('3D ビューに触れたら、組み直した後のページでも止める（R4。指でなぞるだけでは blur が起きない）', async () => {
      await listen();
      const touch = () => {
        post({ type: 'opened' });
        act(() => {
          (frame().contentWindow as Window).dispatchEvent(new Event('pointerdown'));
        });
      };
      touch();
      expect(stopSoundSample).toHaveBeenCalled();
      await click('「波」を聞く');
      await click('波');
      expect(screen.getByRole('button', { name: '「波」を止める' })).toBeInTheDocument();
      touch();
      expect(screen.getByRole('button', { name: '「波」を聞く' })).toBeInTheDocument();
    });

    it('確定を送って隠れたら止め、断られて戻ったときは「聞く」に戻っている（R4）', async () => {
      const { props, rerender } = await listen();
      rerender(<EditorOverlay {...props} hidden />);
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
      rerender(<EditorOverlay {...props} error="断られました" />);
      expect(screen.getByRole('button', { name: '「波」を聞く' })).toBeInTheDocument();
    });

    it('閉じたら止め、開き直すと欄は閉じている（R4・R6）', async () => {
      const { unmount } = await listen();
      unmount();
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
      setup({ target: 'scene' });
      await click('機能');
      expect(
        screen.getByRole('button', { name: '環境音を聞いて選ぶ', expanded: false }),
      ).toBeInTheDocument();
    });

    it('音を選んで誤りの欄が消えても高さを残し、ほかの項目へ移ると残さない（R1。縮むと見本の位置がずれる）', async () => {
      const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(90);
      stubMatchMedia(true);
      const features = { ...editConfig.features, fireworks: false };
      const ui = { ...editConfig.ui, sound: 'bottom' as const };
      setup({ target: 'scene', config: { ...editConfig, features, ui } });
      await click('機能');
      await click('環境音を聞いて選ぶ');
      const box = screen.getByText('確定する前に直してください').parentElement
        ?.parentElement as HTMLElement;
      await click('波');
      expect(screen.queryByText('確定する前に直してください')).toBeNull();
      expect(box).toBeInTheDocument();
      expect(box).toHaveStyle({ minHeight: '90px' });
      height.mockReturnValue(0);
      await click('背景');
      expect(box).not.toBeInTheDocument();
    });

    it('続けて選んでも 1 回ずつ戻り、いまの音を押しても 1 回分にならない（R5）', async () => {
      await listen();
      await click('なし');
      expect(undo()).toBeDisabled();
      await click('波');
      await click('風鈴');
      expect(screen.getByLabelText('環境音')).toHaveValue('windchime');
      await userEvent.click(undo());
      expect(screen.getByLabelText('環境音')).toHaveValue('waves');
      await userEvent.click(undo());
      expect(screen.getByLabelText('環境音')).toHaveValue('none');
      expect(undo()).toBeDisabled();
    });
  });

  it('アップロードを待つ間・確定を送っている間は、ボタンもキーも働かない。断られて戻れば使える', async () => {
    stubMatchMedia(true);
    const onUpload = vi.fn(() => new Promise(() => {}) as never);
    const { props, rerender } = setup({ target: 'scene', onUpload });
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    rerender(<EditorOverlay {...props} hidden />);
    expect(press(window, CTRL_Z).defaultPrevented).toBe(false);
    rerender(<EditorOverlay {...props} error="断られました" />);
    expect(screen.getByRole('button', { name: '5. 球' })).toBeInTheDocument();
    await userEvent.click(undo());
    expect(screen.queryByRole('button', { name: '5. 球' })).toBeNull();
    await userEvent.click(redo());
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    await userEvent.click(undo());
    expect(undo()).toBeEnabled();
    expect(redo()).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(undo()).toBeDisabled();
    expect(redo()).toBeDisabled();
    press(window, CTRL_Z);
    expect(screen.getByRole('button', { name: '5. 球' })).toBeInTheDocument();
    press(window, CTRL_SHIFT_Z);
    expect(screen.queryByRole('button', { name: '6. 球' })).toBeNull();
  });

  it('アップロードを待つ間に幅が狭くなっても、終わったら欄に入り、幅を戻すと元に戻せる', async () => {
    const media = stubMatchMedia(true);
    let finish = (_: unknown) => {};
    const onUploadMedia = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }) as never,
    );
    const videos = ['video-1.mp4', 'video-2.mp4'].map((file) => ({
      file,
      kind: 'video' as const,
      bytes: 1,
      seconds: 5,
    }));
    setup({ config: itConfig, target: 'scene', media: videos, onUploadMedia });
    await userEvent.click(screen.getByRole('button', { name: '1. 動画' }));
    await userEvent.upload(
      screen.getByLabelText('動画をアップロード'),
      new File(['x'], 'a.mp4', { type: 'video/mp4' }),
    );
    media.set(false);
    await act(async () => finish(videos[1]));
    media.set(true);
    expect(screen.getByLabelText('動画')).toHaveValue('video-2.mp4');
    await userEvent.click(undo());
    expect(screen.getByLabelText('動画')).toHaveValue('video-1.mp4');
  });

  it('幅 768px 未満ではボタンを出さず、キーも働かない。幅を戻すと続けられる', async () => {
    const media = stubMatchMedia(true);
    setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    media.set(false);
    expect(screen.queryByRole('button', { name: '元に戻す' })).toBeNull();
    expect(press(window, CTRL_Z).defaultPrevented).toBe(false);
    media.set(true);
    expect(screen.getByLabelText('揃え')).toHaveValue('left');
    await userEvent.click(undo());
    expect(screen.getByLabelText('揃え')).toHaveValue('center');
  });

  it('中央のページが開いたと知らせてきたら、キーの受け口を付ける。ほかからの知らせでは付けない', async () => {
    stubMatchMedia(true);
    setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    const page = frame().contentWindow as Window;
    const add = vi.spyOn(page, 'addEventListener');
    const send = (source: Window | null, origin: string) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data: null, source, origin }));
      });
    send(null, window.location.origin);
    send(window, window.location.origin);
    send(page, 'https://evil.example');
    expect(add).not.toHaveBeenCalled();
    post({ type: 'opened' });
    pressInFrame(CTRL_Z);
    expect(screen.getByLabelText('揃え')).toHaveValue('center');
  });

  it('3D ビューで離した直後のキーが、動かした知らせを追い越しても、動かした分が戻る', () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    post({ type: 'ready' });
    const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    press(frame().contentWindow as Window, CTRL_Z);
    expect(send).toHaveBeenCalledOnce();
    const [data] = send.mock.calls[0] as unknown[];
    post({
      type: 'transform',
      index: 0,
      position: { x: 3, y: 0, z: -3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
    });
    expect(undo()).toBeEnabled();
    deliver(data);
    expect(undo()).toBeDisabled();
    expect(redo()).toBeEnabled();
  });

  it('戻す前のページで直した知らせが戻した後に届いても、上書きしない。戻せる分が無かったときは受け取る', () => {
    stubMatchMedia(true);
    const wait = clock();
    setup();
    const text = () => screen.getByLabelText('文言（40 文字まで）');
    post({ type: 'select', index: 0, revision: 0 });
    // 戻せる分が無い
    pressInFrame(CTRL_Z);
    expect(shown().editor.revision).toBe(0);
    post({ type: 'text', index: 0, text: '星', revision: 0 });
    wait(2000);
    post({ type: 'text', index: 0, text: '星空', revision: 0 });
    pressInFrame(CTRL_Z);
    expect(text()).toHaveValue('星');
    expect(shown().editor.revision).toBe(1);
    // 新しいページが開くまで古いページに届いた分
    post({ type: 'text', index: 0, text: '星空へ', revision: 0 });
    post({ type: 'items', index: 2, items: ['x'], revision: 0 });
    post({ type: 'reorder', from: 0, to: 1, revision: 0 });
    expect(text()).toHaveValue('星');
    expect(redo()).toBeEnabled();
    // 選んだ知らせは捨てない
    post({ type: 'select', index: 1, revision: 0 });
    expect(screen.getByLabelText('文言（300 文字まで）')).toBeInTheDocument();
    post({ type: 'select', index: 0, revision: 1 });
    post({ type: 'text', index: 0, text: '月', revision: 1 });
    expect(text()).toHaveValue('月');
  });

  it('見せる設定が変わらない分を戻しても、中央を組み直す（離した物が動かした場所に残らない）', async () => {
    stubMatchMedia(true);
    const wait = clock();
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    await userEvent.selectOptions(screen.getByLabelText('周囲の演出'), 'snow');
    const color = screen.getByLabelText('色 1');
    wait(2000);
    fireEvent.change(color, { target: { value: '#1' } });
    wait(2000);
    fireEvent.change(color, { target: { value: '#12' } });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    const page = frame().srcdoc;
    await userEvent.click(undo());
    expect(color).toHaveValue('#1');
    expect(frame().srcdoc).not.toBe(page);
    post({ type: 'move', index: 0, azimuth: 90, height: 1, revision: 0 });
    expect(redo()).toBeEnabled();
  });

  it('画像トラッキングの 3D: 再生の後に、見せる設定が変わらない分を戻しても、登場をひとりでに流さない', async () => {
    stubMatchMedia(true);
    const wait = clock();
    const config = {
      ...itConfig,
      parts: [
        {
          type: 'text' as const,
          text: '新発売',
          color: '#FF0000',
          x: 0,
          y: 0,
          z: 0,
          size: 1,
          tilt: 0,
          appear: 'pop' as const,
        },
      ],
    };
    setup({ config, target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '1. 新発売' }));
    const color = screen.getByLabelText('色');
    fireEvent.change(color, { target: { value: '#1' } });
    wait(2000);
    fireEvent.change(color, { target: { value: '#12' } });
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(shown().editor.still).toBe(false);
    await userEvent.click(undo());
    expect(color).toHaveValue('#1');
    expect(shown().editor.still).toBe(true);
  });

  it('描く前の「動かした」を戻して元のページに戻っても、開くまでフォーカスを預かる', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    frame().focus();
    const { objects } = shown();
    const origin = window.location.origin;
    const move = { source: 'ar360-editor', type: 'move', index: 0, azimuth: 90, height: 1 };
    act(() => {
      const source = frame().contentWindow;
      window.dispatchEvent(new MessageEvent('message', { data: move, source, origin }));
      const data = { source: 'editor-overlay', type: 'undo' };
      window.dispatchEvent(new MessageEvent('message', { data, source: window, origin }));
    });
    expect(shown().objects).toEqual(objects);
    expect(shown().editor.revision).toBe(1);
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
  });

  it('キーの順番を待つ間に幅が狭くなって中央のページが無くなったら、何もしない', () => {
    const media = stubMatchMedia(true);
    setup();
    media.set(false);
    deliver({ source: 'editor-overlay', type: 'undo' });
    expect(screen.getByText(NARROW_MESSAGE)).toBeInTheDocument();
  });

  it('キーの知らせが届く前にアップロードを待ち始めたら、戻さない', async () => {
    stubMatchMedia(true);
    const { props, rerender } = setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    rerender(<EditorOverlay {...props} hidden />);
    deliver({ source: 'editor-overlay', type: 'undo' });
    expect(screen.getByLabelText('揃え')).toHaveValue('left');
  });

  it('体験の視点からグリッドに切り替えて動かしても、フォーカスは移さない（W・E・R を続けて使える）', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    post({ type: 'move', index: 0, azimuth: 90, height: 1 });
    await userEvent.click(screen.getByRole('button', { name: 'グリッド' }));
    frame().focus();
    post({
      type: 'transform',
      index: 0,
      position: { x: 3, y: 0, z: -3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
    });
    expect(frame()).toHaveFocus();
  });

  it('中央の外で直して組み直したら、フォーカスを中央へ移さない', () => {
    stubMatchMedia(true);
    setup();
    (document.activeElement as HTMLElement).blur();
    fireEvent.change(screen.getByLabelText('揃え'), { target: { value: 'left' } });
    expect(document.body).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).not.toHaveFocus();
  });

  it('動かした分を描く前に戻しても、3D ビューに元の場所を送る', () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    post({ type: 'ready' });
    post({ type: 'select', index: 0 });
    const view = frame().contentWindow as Window;
    const sent = vi.spyOn(view, 'postMessage').mockImplementation(() => {});
    const origin = window.location.origin;
    const move = {
      source: 'ar360-editor',
      type: 'transform',
      index: 0,
      position: { x: 3, y: 0, z: -3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
    };
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: move, source: view, origin }));
      const key = { source: 'editor-overlay', type: 'undo' };
      window.dispatchEvent(new MessageEvent('message', { data: key, source: window, origin }));
    });
    const azimuths = (sent.mock.calls as unknown[][])
      .map(([data]) => data as { state?: { placements: { azimuth: number }[] } })
      .flatMap(({ state }) => (state ? [state.placements[0]?.azimuth] : []));
    expect(azimuths).toEqual([0]);
    expect(undo()).toBeDisabled();
  });

  it('キャンバスで書き換えた後にボタンで戻しても、フォーカスはボタンに残る', async () => {
    stubMatchMedia(true);
    const wait = clock();
    setup();
    frame().focus();
    post({ type: 'select', index: 0 });
    post({ type: 'text', index: 0, text: '星' });
    wait(2000);
    post({ type: 'text', index: 0, text: '星空' });
    undo().focus();
    fireEvent.click(undo());
    expect(shown().lp.blocks[0].text).toBe('星');
    expect(undo()).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(undo()).toHaveFocus();
  });

  it('体験の視点で動かして組み直す間は、フォーカスを編集画面に預かり、開いたら返す', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    const dialog = screen.getByRole('dialog', { name: '3D の編集' });
    frame().focus();
    post({ type: 'select', index: 1 });
    // 選んだだけでは組み直さないので、預からない
    expect(frame()).toHaveFocus();
    post({ type: 'move', index: 0, azimuth: 90, height: 1 });
    expect(dialog).toHaveFocus();
    press(dialog, CTRL_Z);
    expect(undo()).toBeDisabled();
    // 消えるページの知らせが後から届いても、まだ返さない
    post({ type: 'opened' });
    expect(dialog).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
    // 待つ間に別の所を触っていたら返さない
    post({ type: 'move', index: 0, azimuth: 90, height: 1 });
    undo().focus();
    nextPage();
    post({ type: 'opened' });
    expect(undo()).toHaveFocus();
    // 右の欄や上のボタンから直したときは預からない
    await userEvent.click(undo());
    expect(dialog).not.toHaveFocus();
  });

  it('前のページを残している間も、フォーカスとキーは新しいページに渡る（editor-steady-view.md の R4）', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    post({ type: 'drawn' });
    frame().focus();
    post({ type: 'move', index: 0, azimuth: 90, height: 1 });
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
    expect(frame().title).toBe('体験の視点');
    // 元に戻したときも同じ
    post({ type: 'drawn' });
    pressInFrame({ key: 'z', ctrlKey: true });
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    expect(shown().objects).toEqual(editConfig.objects);
    expect(screen.getByRole('dialog', { name: '3D の編集' })).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
  });

  it.each([
    ['360 度', undefined, 'objects', 'ar360-editor'],
    ['画像トラッキング', itConfig, 'parts', 'image-tracking-editor'],
  ])(
    '%s: 消した直後に、ビューの別の物を押して Backspace を押しても、減るのは 1 つだけ',
    async (_, config, key, source) => {
      stubMatchMedia(true);
      setup({ target: 'scene', ...(config ? { config } : {}) });
      if (!config) await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
      post({ source, type: 'opened' });
      post({ source, type: 'drawn' });
      const { length } = shown()[key];
      fireEvent.pointerDown(frame().contentWindow as Window);
      post({ source, type: 'select', index: 0 });
      pressInFrame({ key: 'Backspace' });
      expect(shown()[key]).toHaveLength(length - 1);
      fireEvent.pointerDown(frame().parentElement as HTMLElement);
      press(screen.getByRole('dialog', { name: '3D の編集' }), { key: 'Backspace' });
      expect(shown()[key]).toHaveLength(length - 1);
    },
  );

  it('入れ替えを待つ間にビューを押したら、試し聞きを止め、続けて押したキーで選んだままの物を消さない', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    post({ type: 'drawn' });
    post({ type: 'move', index: 1, azimuth: 90, height: 1 });
    nextPage();
    post({ type: 'opened' });
    const { objects } = shown();
    vi.mocked(stopSoundSample).mockClear();
    const dialog = screen.getByRole('dialog', { name: '3D の編集' });
    const pressWaiting = () => {
      const view = frame().parentElement as HTMLElement;
      fireEvent.pointerDown(view);
      return fireEvent.mouseDown(view);
    };
    frame().focus();
    expect(pressWaiting()).toBe(false);
    expect(stopSoundSample).toHaveBeenCalledTimes(1);
    // 外枠にフォーカスを取られない（W・E・R などを続けて使える）
    expect(frame()).toHaveFocus();
    expect(pressInFrame({ key: 'Delete' }).defaultPrevented).toBe(true);
    expect(shown().objects).toEqual(objects);
    // 複製はできる
    pressInFrame({ key: 'd', ctrlKey: true });
    expect(shown().objects).toHaveLength(objects.length + 1);
    // 組み直したページが開くまでは、外枠に預かったままにする
    expect(dialog).toHaveFocus();
    pressWaiting();
    expect(dialog).toHaveFocus();
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
    // 入れ替わった後は、いつもどおり
    post({ type: 'drawn' });
    expect(fireEvent.mouseDown(frame().parentElement as HTMLElement)).toBe(true);
    // 選べば、また消せる
    fireEvent.pointerDown(frame().contentWindow as Window);
    post({ type: 'select', index: 1 });
    pressInFrame({ key: 'Delete' });
    expect(shown().objects).toHaveLength(objects.length);
  });

  it('設定の欄から直した直後にビューを押したら、ページが開くまでフォーカスを編集画面に預かる', async () => {
    stubMatchMedia(true);
    setup({ target: 'scene', config: itConfig });
    const dialog = screen.getByRole('dialog', { name: '3D の編集' });
    const source = 'image-tracking-editor';
    post({ type: 'opened' });
    post({ source, type: 'drawn' });
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    const field = screen.getByLabelText('花火');
    await userEvent.click(field);
    expect(field).toHaveFocus();
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    fireEvent.mouseDown(frame().parentElement as HTMLElement);
    // 開いていないページや、直していた欄にキーを送らない
    expect(dialog).toHaveFocus();
    press(dialog, { key: 'e' });
    expect(screen.getByRole('button', { name: '傾き' })).toHaveAttribute('aria-pressed', 'true');
    nextPage();
    post({ type: 'opened' });
    expect(frame()).toHaveFocus();
    // 開いた後に押したときは、そのままページに移す
    field.focus();
    fireEvent.mouseDown(frame().parentElement as HTMLElement);
    expect(frame()).toHaveFocus();
  });

  it('幅が狭くて中央のページが無いときに届いた知らせは無視する', () => {
    const media = stubMatchMedia(true);
    setup();
    media.set(false);
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: null, source: window }));
    });
    expect(screen.getByText(NARROW_MESSAGE)).toBeInTheDocument();
  });

  it('空にした位置の欄では、最初の Ctrl+Z は欄の数を戻すだけ。前に直した分は残る', async () => {
    stubMatchMedia(true);
    const wait = clock();
    setup({ target: 'scene' });
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    await userEvent.type(screen.getByLabelText(/^ラベル/), 'B');
    wait(2000);
    fireEvent.click(screen.getByRole('button', { name: '位置（m）' }));
    const z = screen.getByLabelText(/^Z（/);
    const before = (z as HTMLInputElement).value;
    fireEvent.change(z, { target: { value: '' } });
    expect(z).toHaveValue(null);
    z.focus();
    expect(press(z, CTRL_Z).defaultPrevented).toBe(true);
    expect(z).toHaveValue(Number(before));
    expect(z).toHaveFocus();
    expect(screen.getByRole('button', { name: '1. AB' })).toBeInTheDocument();
    press(z, CTRL_Z);
    expect(screen.getByRole('button', { name: '1. A' })).toBeInTheDocument();
    // やり直すは、欄の数を戻したうえで進む
    fireEvent.change(z, { target: { value: '' } });
    press(z, CTRL_SHIFT_Z);
    expect(z).toHaveValue(Number(before));
    expect(screen.getByRole('button', { name: '1. AB' })).toBeInTheDocument();
  });

  it('1 つだけ違う物を、続けて 2 つの項目でそろえても、1 つずつ戻る', () => {
    stubMatchMedia(true);
    const even = editConfig.objects.map((o) => ({ ...o, scale: 1, height: 0 }));
    const objects = even.map((o, i) => (i === 3 ? { ...o, scale: 2, height: 1 } : o));
    setup({ target: 'scene', config: onFloor(objects) });
    fireEvent.click(screen.getByRole('button', { name: '1. A' }));
    fireEvent.click(screen.getByRole('button', { name: 'ほかの物にもそろえる' }));
    const aligned = (name: string) => screen.getByRole('button', { name });
    fireEvent.click(aligned('大きさをそろえる'));
    fireEvent.click(aligned('高さをそろえる'));
    expect(aligned('大きさをそろえる')).toHaveAttribute('aria-pressed', 'true');
    expect(aligned('高さをそろえる')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(undo());
    expect(aligned('大きさをそろえる')).toHaveAttribute('aria-pressed', 'true');
    expect(aligned('高さをそろえる')).toHaveAttribute('aria-pressed', 'false');
  });

  it('もうそろっている項目を押しても、元に戻す分は増えない', () => {
    stubMatchMedia(true);
    const objects = editConfig.objects.map(({ scale: _, ...o }, i) =>
      i % 2 ? { ...o, scale: 1 } : o,
    );
    setup({ target: 'scene', config: { ...editConfig, objects } });
    fireEvent.click(screen.getByRole('button', { name: '1. A' }));
    fireEvent.click(screen.getByRole('button', { name: 'ほかの物にもそろえる' }));
    fireEvent.click(screen.getByRole('button', { name: '大きさをそろえる' }));
    expect(undo()).toBeDisabled();
    expect(screen.getByRole('button', { name: '確定' })).toBeDisabled();
  });

  it('手で直した直後にそろえても、そろえた分だけが戻る', () => {
    stubMatchMedia(true);
    const objects = editConfig.objects
      .slice(0, 2)
      .map((o, i) => ({ ...o, scale: 1, height: i, motion: i ? ('bounce' as const) : undefined }));
    setup({ target: 'scene', config: onFloor(objects) });
    const pressed = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-pressed');
    fireEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    fireEvent.click(screen.getByRole('button', { name: 'ほかの物にもそろえる' }));
    fireEvent.change(screen.getByLabelText('大きさ（0.2〜3 倍）'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: '高さをそろえる' }));
    fireEvent.click(screen.getByRole('button', { name: '大きさをそろえる' }));
    fireEvent.click(screen.getByRole('button', { name: '揺れ方をそろえる' }));
    fireEvent.click(undo());
    expect([pressed('大きさをそろえる'), pressed('揺れ方をそろえる')]).toEqual(['true', 'false']);
    fireEvent.click(undo());
    fireEvent.click(undo());
    expect(pressed('高さをそろえる')).toBe('false');
    expect(screen.getByLabelText('大きさ（0.2〜3 倍）')).toHaveValue(2);
  });

  it('戻した後に確定すると、戻した内容を渡す', async () => {
    stubMatchMedia(true);
    const { props } = setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    await userEvent.selectOptions(screen.getByLabelText('書体'), 'mincho');
    await userEvent.click(undo());
    await userEvent.click(screen.getByRole('button', { name: '確定' }));
    expect(props.onConfirm).toHaveBeenCalledWith({
      ...editConfig,
      lp: { ...editConfig.lp, align: 'left' },
    });
  });

  it('捨てるかを確かめている間に元に戻して変更が無くなったら、確認を消す', async () => {
    stubMatchMedia(true);
    setup();
    await userEvent.selectOptions(screen.getByLabelText('揃え'), 'left');
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    press(window, CTRL_Z);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    press(window, CTRL_SHIFT_Z);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  describe('選んだ物をキーで消す・複製する（editor-selection-keys.md）', () => {
    // 自分あての知らせを、送った順にすぐ届ける
    beforeEach(() => {
      vi.spyOn(window, 'postMessage').mockImplementation((data: unknown) => deliver(data));
    });
    const pressInFrame = (options: KeyboardEventInit) =>
      press(frame().contentWindow as Window, options);
    const DELETE = { key: 'Delete' };
    const CTRL_D = { key: 'd', ctrlKey: true };
    const objectNames = () =>
      within(screen.getByRole('navigation', { name: '一覧' }))
        .getAllByRole('button', { name: /^\d+\. / })
        .map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? ' *' : ''}`);
    const three = onFloor(
      ['あ', 'い', 'う'].map((label) => ({ shape: 'box' as const, color: '#FF0000', label })),
    );

    /** 要素（中央のページなら window）を押す。中央のページは、開いたと知らせてから受け口が付く */
    const touch = (target: Window | Element) =>
      act(() => {
        target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
    /** 中央のページで押して選ぶ */
    const pick = (index: number | null) => {
      post({ type: 'opened' });
      touch(frame().contentWindow as Window);
      post({ type: 'select', index });
    };

    it('3D ビューで選んで消す・複製する。消した所に来た物が選ばれ、1 回分ずつ戻る（R1・R2・R6）', () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(1);
      expect(pressInFrame(DELETE).defaultPrevented).toBe(true);
      expect(objectNames()).toEqual(['1. あ', '2. う *']);
      expect(pressInFrame(CTRL_D).defaultPrevented).toBe(true);
      expect(pressInFrame({ key: 'd', metaKey: true }).defaultPrevented).toBe(true);
      expect(objectNames()).toEqual(['1. あ', '2. う', '3. う', '4. う *']);
      pressInFrame(CTRL_Z);
      expect(objectNames()).toEqual(['1. あ', '2. う', '3. う *']);
      pressInFrame(CTRL_Z);
      pressInFrame(CTRL_Z);
      expect(objectNames()).toEqual(['1. あ', '2. い *', '3. う']);
      expect(undo()).toBeDisabled();
    });

    it('一覧で選んでも、どこも選んでいなくても働く。最後の 1 つは残る（R1・R3・R4）', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      const row = screen.getByRole('button', { name: '3. う' });
      await userEvent.click(row);
      press(row, { key: 'Backspace' });
      expect(objectNames()).toEqual(['1. あ', '2. い *']);
      press(document.body, DELETE);
      expect(objectNames()).toEqual(['1. あ *']);
      expect(press(screen.getByRole('dialog'), DELETE).defaultPrevented).toBe(true);
      expect(objectNames()).toEqual(['1. あ *']);
    });

    it('右の設定・上の段のボタンでは働かず、キーは元の働きのまま（R3）', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      await userEvent.click(screen.getByRole('button', { name: '2. い' }));
      await userEvent.click(screen.getByRole('button', { name: 'ほかの物にもそろえる' }));
      for (const target of [
        screen.getByLabelText('ラベル（12 文字まで）'),
        screen.getByRole('button', { name: '大きさをそろえる' }),
        screen.getByRole('button', { name: '閉じる' }),
      ]) {
        act(() => target.focus());
        expect(press(target, DELETE).defaultPrevented).toBe(false);
        expect(press(target, CTRL_D).defaultPrevented).toBe(false);
      }
      expect(objectNames()).toEqual(['1. あ', '2. い *', '3. う']);
      // 3D ビューの上のボタンは中央なので働く
      const rotate = screen.getByRole('button', { name: '向き' });
      act(() => rotate.focus());
      press(rotate, DELETE);
      expect(objectNames()).toEqual(['1. あ', '2. う *']);
    });

    it('LP: 一覧で選んだ部品は文字でも消せる。足す部品の選択欄では働かない（R1・R3・R4）', async () => {
      stubMatchMedia(true);
      setup();
      const { blocks } = editConfig.lp;
      const row = screen.getByRole('button', { name: '見出し: 夜の森' });
      await userEvent.click(row);
      const add = screen.getByLabelText('足す部品');
      act(() => add.focus());
      expect(press(add, DELETE).defaultPrevented).toBe(false);
      act(() => row.focus());
      press(row, DELETE);
      expect(shown().lp.blocks).toEqual(blocks.slice(1));
      await userEvent.click(screen.getByRole('button', { name: 'ページ全体' }));
      expect(press(document.body, CTRL_D).defaultPrevented).toBe(true);
      expect(shown().lp.blocks).toHaveLength(blocks.length - 1);
    });

    it('LP: 足す部品の見本を触っている間は、元に戻しても行へ飛ばず、キーで一覧の部品を消さない（editor-part-picker.md の R7）', async () => {
      stubMatchMedia(true);
      setup();
      await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
      await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
      const { length } = editConfig.lp.blocks;
      expect(shown().lp.blocks).toHaveLength(length + 1);
      await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
      const sample = screen.getByRole('button', { name: '文', pressed: true });
      act(() => sample.focus());
      expect(press(sample, DELETE).defaultPrevented).toBe(false);
      expect(shown().lp.blocks).toHaveLength(length + 1);
      press(sample, CTRL_Z);
      expect(shown().lp.blocks).toHaveLength(length);
      expect(sample).toHaveFocus();
      await userEvent.click(sample);
      press(sample, { key: 'Backspace' });
      press(sample, { key: 'd', ctrlKey: true });
      expect(shown().lp.blocks).toHaveLength(length);
    });

    it('LP: キャンバスで選んだ文字の部品は、カーソルの有無にかかわらず消さず、複製はできる（R2・R3）', () => {
      stubMatchMedia(true);
      setup();
      const count = editConfig.lp.blocks.length;
      const BACKSPACE = { key: 'Backspace' };
      pick(0);
      // 文字にカーソルが出る前
      expect(pressInFrame(BACKSPACE).defaultPrevented).toBe(true);
      const page = frame().contentDocument as Document;
      page.body.innerHTML = '<h1 contenteditable="plaintext-only">夜の森</h1>';
      const heading = page.querySelector('h1') as HTMLElement;
      expect(press(heading, BACKSPACE).defaultPrevented).toBe(false);
      expect(press(heading, CTRL_D).defaultPrevented).toBe(false);
      post({ type: 'text', index: 0, text: '夜の森へ' });
      frame().focus();
      press(heading, CTRL_Z);
      expect(shown().lp.blocks[0].text).toBe('夜の森');
      // 戻した後は、外枠と、開き直したページに届く
      const dialog = screen.getByRole('dialog', { name: 'LP の編集' });
      expect(dialog).toHaveFocus();
      press(dialog, BACKSPACE);
      nextPage();
      post({ type: 'opened' });
      expect(frame()).toHaveFocus();
      pressInFrame(BACKSPACE);
      expect(shown().lp.blocks).toHaveLength(count);
      pressInFrame(CTRL_D);
      expect(shown().lp.blocks).toHaveLength(count + 1);
    });

    it('LP: 余白など文字の無い部品は、キャンバスで押してすぐ消せる（R1）', () => {
      stubMatchMedia(true);
      const blocks = [...editConfig.lp.blocks, { type: 'spacer' as const, size: 'small' as const }];
      setup({ config: { ...editConfig, lp: { ...editConfig.lp, blocks } } });
      pick(blocks.length - 1);
      pressInFrame(DELETE);
      expect(shown().lp.blocks).toEqual(editConfig.lp.blocks);
    });

    it('LP: キャンバスを触った後に戻し、選んだ行へフォーカスを移しても、文字の部品はキーで消さない（R3）', () => {
      stubMatchMedia(true);
      setup();
      const count = editConfig.lp.blocks.length;
      pick(0);
      post({ type: 'text', index: 0, text: '夜の森へ' });
      const row = screen.getByRole('button', { name: '文: 本文' });
      fireEvent.click(row);
      row.focus();
      // キャンバスのつまみを押しても、フォーカスは左の行に残る
      touch(frame().contentWindow as Window);
      press(row, CTRL_Z);
      const heading = screen.getByRole('button', { name: '見出し: 夜の森' });
      expect(heading).toHaveFocus();
      press(heading, { key: 'Backspace' });
      expect(shown().lp.blocks).toHaveLength(count);
    });

    it('右の設定・上の段を押した後は、フォーカスが外れても働かない。一覧か中央を触ると働く（R3）', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(1);
      fireEvent.click(screen.getByRole('button', { name: 'ほかの物にもそろえる' }));
      const dialog = screen.getByRole('dialog', { name: '3D の編集' });
      // 押したボタンが消えた・押せなくなった、Safari のようにボタンにフォーカスが移らないときは、body か外枠に届く
      for (const name of ['大きさをそろえる', '閉じる']) {
        pick(1);
        touch(screen.getByRole('button', { name }));
        expect(press(document.body, DELETE).defaultPrevented).toBe(false);
        act(() => dialog.focus());
        expect(press(dialog, DELETE).defaultPrevented).toBe(false);
      }
      expect(objectNames()).toEqual(['1. あ', '2. い *', '3. う']);
      touch(screen.getByRole('button', { name: '2. い' }));
      press(document.body, DELETE);
      expect(objectNames()).toEqual(['1. あ', '2. う *']);
    });

    it('アップロードを待つ間・確定を送っている間は働かない（R7）', async () => {
      stubMatchMedia(true);
      let finish = (_: { file: string; width: number; height: number; bytes: number }) => {};
      const onUpload = vi.fn(
        () =>
          new Promise<Awaited<ReturnType<Props['onUpload']>>>((resolve) => {
            finish = resolve;
          }),
      );
      const { props, rerender } = setup({ target: 'scene', config: three, onUpload });
      await userEvent.click(screen.getByRole('button', { name: '背景' }));
      await userEvent.upload(
        screen.getByLabelText('360 度画像をアップロード'),
        new File(['x'], 'a.png', { type: 'image/png' }),
      );
      pick(0);
      // 待つ間の画面は押せず、押した所は一覧や中央の外になる
      touch(screen.getByRole('status'));
      expect(pressInFrame(CTRL_D).defaultPrevented).toBe(true);
      pressInFrame(DELETE);
      expect(objectNames()).toHaveLength(3);
      await act(async () => finish({ file: 'image-2.png', width: 8192, height: 4096, bytes: 10 }));
      rerender(<EditorOverlay {...props} hidden />);
      expect(pressInFrame(DELETE).defaultPrevented).toBe(false);
      rerender(<EditorOverlay {...props} hidden={false} />);
      expect(objectNames()).toEqual(['1. あ *', '2. い', '3. う']);
      pick(0);
      pressInFrame(DELETE);
      expect(objectNames()).toEqual(['1. い *', '2. う']);
    });

    it.each([
      [
        '360 度の 3D',
        { target: 'scene' as const, config: three },
        '3. う',
        '選んだオブジェクトを複製',
        '選んだオブジェクトを削除',
      ],
      [
        '画像トラッキングの 3D',
        { target: 'scene' as const, config: itConfig },
        '1. 新発売',
        '選んだ部品を複製',
        '選んだ部品を削除',
      ],
      ['LP', { target: 'lp' as const }, '見出し: 夜の森', '選んだ部品を複製', '1 番目を削除'],
    ])('%s: 一覧のボタンと同じ結果になる（R1・R2）', async (_, options, item, copy, remove) => {
      stubMatchMedia(true);
      const rows = () =>
        within(screen.getByRole('navigation'))
          .getAllByRole('button')
          .map((b) => `${b.textContent} ${b.getAttribute('aria-pressed')}`);
      const itParts = 'config' in options && options.config === itConfig;
      const config = itParts
        ? {
            ...itConfig,
            parts: itConfig.parts
              .filter((p) => p.type === itConfig.parts[1]?.type)
              .flatMap((p) => [
                { ...p, links: [], afterVideo: undefined },
                { ...p, links: [] },
              ]),
          }
        : undefined;
      const result = async (act_: () => Promise<unknown> | unknown) => {
        const { unmount } = setup({ ...options, ...(config && { config }) } as never);
        await userEvent.click(screen.getByRole('button', { name: item }));
        const before = rows();
        await act_();
        const after = rows();
        expect(after).not.toEqual(before);
        unmount();
        return after;
      };
      const click = (name: string) => () => userEvent.click(screen.getByRole('button', { name }));
      const key = (options_: KeyboardEventInit) => () => press(document.body, options_);
      expect(await result(key(CTRL_D))).toEqual(await result(click(copy)));
      expect(await result(key(DELETE))).toEqual(await result(click(remove)));
    });

    describe('矢印キー（editor-arrow-keys.md）', () => {
      const RIGHT = { key: 'ArrowRight' };
      const front: Ar360Config = placeObjectAt(three, 1, { x: 0, y: 0, z: -5 });
      const place = () => {
        const at = within(screen.getByRole('group', { name: /位置/ }));
        const [x, y, z] = [/^X/, /^Y/, /^Z/].map((name) =>
          Number((at.getByLabelText(name) as HTMLInputElement).value),
        );
        return { x, y, z };
      };
      /** 3D ビューの知らせとキーの知らせが、描き直す間もなく続けて届く */
      const together = (fromView: unknown, order: unknown) =>
        act(() => {
          const { origin } = window.location;
          const { contentWindow } = frame();
          window.dispatchEvent(
            new MessageEvent('message', { data: fromView, source: contentWindow, origin }),
          );
          window.dispatchEvent(
            new MessageEvent('message', { data: order, source: window, origin }),
          );
        });
      const expectUntouched = () =>
        expect(screen.getByRole('button', { name: '元に戻す' })).toBeDisabled();
      const open = (options: Partial<Props> = {}) => {
        stubMatchMedia(true);
        const result = setup({ target: 'scene', config: front, ...options });
        pick(1);
        fireEvent.click(screen.getByRole('button', { name: /位置（m）/ }));
        post({ type: 'facing', turn: 0 });
        return result;
      };

      it('選んだ物が動き、押し続けても動き、続けた分は 1 回で戻る（R1・R7）', () => {
        open();
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(true);
        pressInFrame({ ...RIGHT, repeat: true });
        pressInFrame({ key: 'ArrowUp', shiftKey: true });
        expect(place()).toEqual({ x: 0.2, y: 0.1, z: -5 });
        pressInFrame(CTRL_Z);
        expect(place()).toEqual({ x: 0, y: 0, z: -5 });
        expect(objectNames()).toEqual(['1. あ', '2. い *', '3. う']);
        expectUntouched();
      });

      it('押し続けた分は、前の 1 回が済むまで足さない（描画が重いと溜まって、離した後に動くため。R1）', () => {
        open();
        const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
        pressInFrame(RIGHT);
        pressInFrame({ ...RIGHT, repeat: true });
        pressInFrame({ ...RIGHT, repeat: true });
        const orders = send.mock.calls.map(([data]) => data);
        expect(orders).toEqual([{ source: 'editor-overlay', nudge: 'right' }]);
        send.mockImplementation((data: unknown) => deliver(data));
        deliver(orders[0]);
        pressInFrame({ ...RIGHT, repeat: true });
        expect(place()).toEqual({ x: 0.2, y: 0, z: -5 });
      });

      it('一覧で押し続けたときも、3D ビューに届くまで次を足さない（R1・R5）', () => {
        open();
        const row = screen.getByRole('button', { name: '2. い' });
        touch(row);
        row.focus();
        const held: boolean[] = [];
        (frame().contentWindow as Window).addEventListener('nudge', (e) =>
          held.push((e as CustomEvent<boolean>).detail),
        );
        const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
        press(row, RIGHT);
        press(row, { ...RIGHT, repeat: true });
        press(row, { ...RIGHT, repeat: true });
        expect(held).toEqual([false, true, true]);
        expect(place()).toEqual({ x: 0.1, y: 0, z: -5 });
        const orders = send.mock.calls.map(([data]) => data);
        expect(orders).toEqual([{ source: 'editor-overlay', settled: true }]);
        deliver(orders[0]);
        press(row, { ...RIGHT, repeat: true });
        expect(place()).toEqual({ x: 0.2, y: 0, z: -5 });
      });

      it('ドラッグの終わりや選び直しが、まだ描かれていなくても、その続きから動かす（R5・R6）', () => {
        open();
        together(
          {
            source: 'ar360-editor',
            type: 'transform',
            index: 1,
            position: { x: 2, y: 0, z: -5 },
            rotation: { x: 0, y: 0, z: 0 },
            scale: 1,
          },
          { source: 'editor-overlay', nudge: 'right' },
        );
        expect(place()).toEqual({ x: 2.1, y: 0, z: -5 });
      });

      it('選択を外した知らせに続くキーでは、外した物を動かさない（R5）', () => {
        open();
        together(
          { source: 'ar360-editor', type: 'select', index: null },
          { source: 'editor-overlay', nudge: 'right' },
        );
        pick(1);
        expect(place()).toEqual({ x: 0, y: 0, z: -5 });
        expectUntouched();
      });

      it('見ている向きが変わったら、それに合わせる（R2）', () => {
        open();
        post({ type: 'facing', turn: 2 });
        pressInFrame(RIGHT);
        expect(place()).toEqual({ x: -0.1, y: 0, z: -5 });
      });

      it('左の一覧を触った後も動かせる（R5）', () => {
        open();
        const row = screen.getByRole('button', { name: '2. い' });
        touch(row);
        row.focus();
        expect(press(row, RIGHT).defaultPrevented).toBe(true);
        expect(place()).toEqual({ x: 0.1, y: 0, z: -5 });
      });

      it('右の設定の欄・選んでいないとき・ドラッグ中・体験の視点では働かない（R5・R6）', async () => {
        open();
        const label = screen.getByLabelText(/ラベル/);
        touch(label);
        expect(press(label, RIGHT).defaultPrevented).toBe(false);
        pick(1);
        post({ type: 'facing', turn: null });
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(false);
        post({ type: 'facing', turn: 0 });
        pick(null);
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(false);
        await userEvent.click(screen.getByRole('button', { name: '背景' }));
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(false);
        await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
        pick(1);
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(false);
        expectUntouched();
      });

      it('画像トラッキングの 3D・LP では働かない（R5）', () => {
        for (const options of [{ config: itConfig }, { target: 'lp' as const }]) {
          stubMatchMedia(true);
          const { unmount } = setup({ target: 'scene', config: front, ...options });
          pick(1);
          expect(pressInFrame(RIGHT).defaultPrevented).toBe(false);
          expectUntouched();
          unmount();
        }
      });

      it('並べ方が型でも、続けて動かした分は 1 回で型に戻る（R4・R7）', () => {
        open({ config: { ...editConfig, layout: { type: 'ring', distance: 4 } } });
        for (let i = 0; i < 3; i += 1) pressInFrame(RIGHT);
        pressInFrame(CTRL_Z);
        expectUntouched();
        expect(screen.getByRole('button', { name: 'やり直す' })).toBeEnabled();
      });

      it('捨てるかを確かめている間は動かさない（R5）', async () => {
        open();
        pressInFrame(RIGHT);
        await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
        pick(1);
        expect(pressInFrame(RIGHT).defaultPrevented).toBe(true);
        expect(place()).toEqual({ x: 0.1, y: 0, z: -5 });
      });

      it('押したキーの知らせが届く前に、確定を送り始めたら・選択が外れたら動かさない（R5）', () => {
        const { props, rerender } = open();
        rerender(<EditorOverlay {...props} hidden />);
        const order = { source: 'editor-overlay', nudge: 'right' };
        const send = () =>
          act(() => {
            window.dispatchEvent(
              new MessageEvent('message', {
                data: order,
                source: window,
                origin: window.location.origin,
              }),
            );
          });
        send();
        rerender(<EditorOverlay {...props} hidden={false} />);
        post({ type: 'select', index: null });
        send();
        expectUntouched();
      });
    });

    it('押し続けても 1 回だけ（R5）', () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(0);
      pressInFrame(DELETE);
      expect(pressInFrame({ ...DELETE, repeat: true }).defaultPrevented).toBe(true);
      expect(objectNames()).toEqual(['1. い *', '2. う']);
    });

    it('捨てるかを確かめている間は働かない（R7）', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(0);
      pressInFrame(DELETE);
      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
      pick(0);
      // ブックマークの画面は、このときも開かせない
      expect(pressInFrame(CTRL_D).defaultPrevented).toBe(true);
      pressInFrame(DELETE);
      expect(objectNames()).toEqual(['1. い *', '2. う']);
      await userEvent.click(screen.getByRole('button', { name: '編集を続ける' }));
      pick(0);
      pressInFrame(DELETE);
      expect(objectNames()).toEqual(['1. う *']);
    });

    it('幅 768px 未満では働かない（R7）', () => {
      const media = stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(0);
      media.set(false);
      expect(press(document.body, DELETE).defaultPrevented).toBe(false);
      media.set(true);
      expect(objectNames()).toEqual(['1. あ *', '2. い', '3. う']);
    });

    it('消す前のページから遅れて届いた「動かした」は、別の物に当てない（R8）', () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(0);
      const moved = {
        type: 'transform',
        index: 0,
        position: { x: 3, y: 1, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 1,
      };
      pressInFrame(DELETE);
      post({ ...moved, revision: 0 });
      pressInFrame(CTRL_Z);
      // 消した分だけが 1 回分で、動かした分は入っていない
      expect(objectNames()).toEqual(['1. あ *', '2. い', '3. う']);
      expect(undo()).toBeDisabled();
    });

    it('消す前のページで押した番号が遅れて届いても、別の物を選ばない（R8）', () => {
      stubMatchMedia(true);
      setup({ target: 'scene', config: three });
      pick(0);
      pressInFrame(DELETE);
      post({ type: 'select', index: 1, revision: 0 });
      // 押した物ではない物が選ばれたままだと、続けて押したキーで消える
      expect(objectNames()).toEqual(['1. い', '2. う']);
      pressInFrame(DELETE);
      expect(objectNames()).toEqual(['1. い', '2. う']);
      post({ type: 'select', index: 1, revision: 1 });
      expect(objectNames()).toEqual(['1. い', '2. う *']);
    });

    it('複製・削除のボタンの説明に、キーを添える（R9）', async () => {
      stubMatchMedia(true);
      const { unmount } = setup({ target: 'scene', config: three });
      pick(0);
      const title = (name: string) => screen.getByRole('button', { name }).title;
      expect(title('選んだオブジェクトを複製')).toBe('選んだオブジェクトを複製（Ctrl+D / ⌘D）');
      expect(title('選んだオブジェクトを削除')).toBe('選んだオブジェクトを削除（Delete）');
      unmount();
      const it = setup({ target: 'scene', config: itConfig });
      await userEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
      expect(title('選んだ部品を複製')).toBe('選んだ部品を複製（Ctrl+D / ⌘D）');
      expect(title('選んだ部品を削除')).toBe('選んだ部品を削除（Delete）');
      it.unmount();
      setup();
      pick(0);
      expect(title('選んだ部品を複製')).toBe('選んだ部品を複製（Ctrl+D / ⌘D）');
      expect(title('1 番目を削除')).toBe('1 番目を削除（Delete）');
    });
  });

  it('開いた欄は、別の物・シーンの項目を選んでも、幅が狭くなって戻っても開いたまま（editor-look.md の R7）', () => {
    const media = stubMatchMedia(true);
    setup({ target: 'scene' });
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const open = (name: string) =>
      screen.getByRole('button', { name }).getAttribute('aria-expanded');
    click('1. A');
    expect(['位置（m）', '向き（度）', '動き', 'ほかの物にもそろえる'].map(open)).toEqual(
      Array(4).fill('false'),
    );
    click('位置（m）');
    click('2. 円すい');
    expect([open('位置（m）'), open('動き')]).toEqual(['true', 'false']);
    click('背景');
    click('1. A');
    expect(open('位置（m）')).toBe('true');
    media.set(false);
    media.set(true);
    expect(open('位置（m）')).toBe('true');
  });

  it('閉じた欄の中に誤りがあると開いて見せ、「直す所を開く」でその欄に移れる（editor-look.md の R8）', async () => {
    stubMatchMedia(true);
    const late = { ...itConfig.parts[1], delay: 11 };
    const config = { ...itConfig, parts: [itConfig.parts[0], late] };
    setup({ target: 'scene', config: config as typeof itConfig });
    await userEvent.click(screen.getByRole('button', { name: '直す所を開く（1）' }));
    expect(screen.getByLabelText('出るまでの待ち時間（秒）')).toHaveFocus();
    const heads = ['登場', '置き場所'].map((name) => screen.getByRole('button', { name }));
    expect(heads.map((h) => h.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
    const delay = screen.getByLabelText('出るまでの待ち時間（秒）');
    fireEvent.change(delay, { target: { value: '2' } });
    // 直した瞬間に閉じて、打っている欄が消えることは無い
    expect(delay).toHaveAttribute('aria-invalid', 'false');
    expect(delay).toHaveFocus();
    expect(delay).toHaveValue(2);
  });

  it('「直す所を開く」で、誤りのあるチェックの欄にも移れる（editor-look.md の R8）', async () => {
    stubMatchMedia(true);
    const parts = [{ ...itConfig.parts[0], loop: true }, itConfig.parts[1]];
    const media = [{ file: 'video-1.mp4', kind: 'video' as const, bytes: 1, seconds: 5 }];
    const config = { ...itConfig, parts } as typeof itConfig;
    setup({ target: 'scene', config, media });
    await userEvent.click(screen.getByRole('button', { name: /^直す所を開く/ }));
    expect(screen.getByLabelText('動画が終わってから出す')).toHaveFocus();
  });

  it.each([
    ['選んだオブジェクトの順番を後ろへ', CTRL_Z, '1. A'],
    ['選んだオブジェクトの順番を前へ', CTRL_Z, '3. C'],
    ['選んだオブジェクトを複製', CTRL_Z, '2. 円すい'],
    ['選んだオブジェクトを複製', { key: 'd', ctrlKey: true }, '6. 円すい'],
  ])(
    '一覧の「%s」を押した後のキーで選ぶ行が替わっても、フォーカスは選んだ行に残る',
    (name, key, row) => {
      stubMatchMedia(true);
      setup({ target: 'scene' });
      fireEvent.click(
        screen.getByRole('button', {
          name:
            name === '選んだオブジェクトの順番を後ろへ'
              ? '1. A'
              : name === '選んだオブジェクトを複製'
                ? '2. 円すい'
                : '3. C',
        }),
      );
      const action = () => screen.getByRole('button', { name });
      action().focus();
      fireEvent.click(action());
      press(document.activeElement as HTMLElement, key);
      expect(action()).toHaveFocus();
      expect(action().closest('li')).toHaveTextContent(row);
    },
  );

  it('行の名前にあるフォーカスも、キーで選ぶ行が替わったら選んだ行に移る', () => {
    stubMatchMedia(true);
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      ...(editConfig.objects[0] as (typeof editConfig.objects)[number]),
      label: `物${i + 1}`,
    }));
    setup({ target: 'scene', config: { ...editConfig, objects: eleven } });
    const button = (name: string | RegExp) => screen.getByRole('button', { name });
    const run = (name: string) => {
      button(name).focus();
      fireEvent.click(button(name));
    };
    // 端まで動かすと、ボタンが押せなくなってフォーカスは行の名前に移っている
    run('2. 物2');
    run('選んだオブジェクトの順番を前へ');
    expect(button('1. 物2')).toHaveFocus();
    press(document.activeElement as HTMLElement, CTRL_Z);
    expect(button('2. 物2')).toHaveFocus();
    // 上限まで複製した行は、戻すと行ごと消える
    run('選んだオブジェクトを複製');
    expect(button('12. 物2')).toHaveFocus();
    press(document.activeElement as HTMLElement, CTRL_Z);
    expect(button('2. 物2')).toHaveFocus();
  });

  it('LP・画像トラッキングでも、行のボタンを押した後のフォーカスは選んだ行に残る（editor-look.md の R5）', () => {
    stubMatchMedia(true);
    const run = (name: string) => {
      const button = screen.getByRole('button', { name });
      button.focus();
      fireEvent.click(button);
      return document.activeElement;
    };
    const { unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(run('1 番目を下へ')).toBe(screen.getByRole('button', { name: '2 番目を下へ' }));
    expect(run('2 番目を下へ')).toBe(screen.getByRole('button', { name: '見出し: 夜の森' }));
    // 消すと最後の開始ボタンが選ばれる。開始ボタンは消せないので、その行の名前に移る
    expect(run('3 番目を削除')).toBe(screen.getByRole('button', { name: /^開始ボタン/ }));
    unmount();
    setup({ target: 'scene', config: itConfig });
    fireEvent.click(screen.getByRole('button', { name: '2. 新発売' }));
    expect(run('選んだ部品を削除')).toBe(screen.getByRole('button', { name: '1. 動画' }));
  });

  it('閉じたら、画面のキーを聞くのをやめる', () => {
    stubMatchMedia(true);
    const { unmount } = setup();
    unmount();
    expect(press(window, CTRL_Z).defaultPrevented).toBe(false);
  });

  describe('背景を透明にする（image-cutout.md）', () => {
    const logo = { type: 'logo', file: 'image-2.png', alt: '' } as const;
    const config = {
      ...editConfig,
      lp: { ...editConfig.lp, blocks: [logo, ...editConfig.lp.blocks] },
    };
    const made = new File(['x'], 'cutout.png', { type: 'image/png' });
    const added = { file: 'image-3.png', width: 512, height: 512, bytes: 10 };
    const start = async () => {
      await userEvent.click(screen.getByRole('button', { name: /^ロゴ/ }));
      await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
    };

    it('R6・R8: 作り始めてから保存し終わるまで操作を止め、できた画像を選ぶ。元に戻せる', async () => {
      stubMatchMedia(true);
      let finishMake = (_: File) => {};
      let finishSave = (_: typeof added) => {};
      vi.mocked(cutOutImage).mockReturnValue(
        new Promise((resolve) => {
          finishMake = resolve;
        }),
      );
      const onUpload = vi.fn(
        () =>
          new Promise<typeof added>((resolve) => {
            finishSave = resolve;
          }),
      );
      const { props, rerender } = setup({ config, onUpload });
      await start();
      expect(cutOutImage).toHaveBeenCalledWith('/ar/p1/image-2.png', false);
      const waiting = () => {
        expect(screen.getByRole('status')).toHaveTextContent('画像の背景を透明にしています…');
        expect(document.querySelector('[inert]')).not.toBeNull();
        expect(screen.getByRole('button', { name: '閉じる' })).toBeDisabled();
      };
      waiting();
      expect(onUpload).not.toHaveBeenCalled();
      await act(async () => finishMake(made));
      // 画素数を変えないよう、軽くしない
      expect(onUpload).toHaveBeenCalledWith(made, 'lp', false);
      waiting();
      rerender(<EditorOverlay {...props} uploads={[...editUploads, added]} />);
      await act(async () => finishSave(added));
      expect(screen.queryByRole('status')).toBeNull();
      expect(document.querySelector('[inert]')).toBeNull();
      expect(shown().lp.blocks[0].file).toBe('image-3.png');
      await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
      expect(shown().lp.blocks[0].file).toBe('image-2.png');
      expect(screen.getByRole('button', { name: '背景を透明にする' })).toBeInTheDocument();
    });

    it.each([
      ['LP のロゴ', 'lp', config, /^ロゴ/, () => shown().lp.blocks[0].file],
      [
        '画像トラッキングの画像',
        'scene',
        {
          ...itConfig,
          parts: [
            {
              type: 'image',
              file: 'image-2.png',
              ...{ x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' as const },
            } as ImageTrackingPart,
          ],
        },
        '1. 画像',
        () => (screen.getByLabelText('画像') as HTMLSelectElement).value,
      ],
    ] as const)(
      'R8: %s: 画像を選んですぐ透明にしても、「元に戻す」は 1 つ前の画像に戻る',
      async (_, target, config, name, current) => {
        stubMatchMedia(true);
        vi.spyOn(performance, 'now').mockReturnValue(1000);
        vi.mocked(cutOutImage).mockResolvedValue(made);
        const other = { file: 'image-4.png', width: 9, height: 9, bytes: 1 };
        setup({
          target,
          config: config as Props['config'],
          uploads: [...editUploads, added, other],
          onUpload: vi.fn(async () => added),
        });
        await userEvent.click(screen.getByRole('button', { name }));
        await userEvent.selectOptions(screen.getByLabelText('画像'), 'image-4.png');
        await userEvent.click(screen.getByRole('button', { name: '背景を透明にする' }));
        expect(current()).toBe('image-3.png');
        await userEvent.click(screen.getByRole('button', { name: '元の画像に戻す' }));
        expect(current()).toBe('image-4.png');
        await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
        expect(current()).toBe('image-3.png');
        await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
        expect(current()).toBe('image-4.png');
        await userEvent.click(screen.getByRole('button', { name: '元に戻す' }));
        expect(current()).toBe('image-2.png');
      },
    );

    it('R6・R7: 保存に失敗したら、サーバーの文を出して待ちを終え、画像は変えない', async () => {
      stubMatchMedia(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(cutOutImage).mockResolvedValue(made);
      const onUpload = vi.fn().mockRejectedValue(new Error('画像を保存できませんでした'));
      setup({ config, onUpload });
      await start();
      expect(await screen.findByText('画像を保存できませんでした')).toBeInTheDocument();
      expect(screen.queryByRole('status')).toBeNull();
      expect(document.querySelector('[inert]')).toBeNull();
      expect(shown().lp.blocks[0].file).toBe('image-2.png');
    });

    it('R5・決定 11: 透明にした直後に部品を並べ替えても、元の画像に戻せる', async () => {
      stubMatchMedia(true);
      vi.mocked(cutOutImage).mockResolvedValue(made);
      setup({ config, uploads: [...editUploads, added], onUpload: vi.fn(async () => added) });
      await start();
      await userEvent.click(screen.getByRole('button', { name: '1 番目を下へ' }));
      expect(shown().lp.blocks[1].file).toBe('image-3.png');
      await userEvent.click(screen.getByRole('button', { name: '元の画像に戻す' }));
      expect(shown().lp.blocks[1].file).toBe('image-2.png');
    });

    it('R1: 360 度の 3D の「背景」の画像の欄には出さない', async () => {
      stubMatchMedia(true);
      setup({ target: 'scene' });
      await userEvent.click(screen.getByRole('button', { name: '背景' }));
      expect(screen.getByLabelText('360 度画像')).toHaveValue('image-1.jpg');
      expect(screen.queryByRole('button', { name: '背景を透明にする' })).toBeNull();
    });

    it('R6・R7: 作れなければ理由を出して待ちを終え、保存しない', async () => {
      stubMatchMedia(true);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(cutOutImage).mockRejectedValue(new Error('この画像の背景は、すでに透明です'));
      const { props } = setup({ config });
      await start();
      expect(await screen.findByText('この画像の背景は、すでに透明です')).toBeInTheDocument();
      expect(props.onUpload).not.toHaveBeenCalled();
      expect(screen.queryByRole('status')).toBeNull();
      expect(shown().lp.blocks[0].file).toBe('image-2.png');
      expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled();
    });
  });
});
