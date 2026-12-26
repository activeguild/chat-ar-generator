import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { itConfig } from '../../../test/imageTrackingConfig';
import { OpenFolds } from '../../../test/OpenFolds';
import { draftErrors } from '../../lib/ar360/editing';
import type { ImageTrackingConfig, ImageTrackingPart } from '../../lib/imageTracking/config';
import type { UploadedImage, UploadedMedia } from '../../lib/projects/types';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { PartsInspector } from './PartsInspector';

const uploads: UploadedImage[] = [
  { file: 'image-1.jpg', width: 2000, height: 3000, bytes: 9 * 1024 * 1024 },
  { file: 'image-2.png', width: 400, height: 400, bytes: 100 },
  { file: 'image-4.png', width: 400, height: 400, bytes: 100 },
];
const media: UploadedMedia[] = [
  { file: 'video-1.mp4', kind: 'video', bytes: 100, seconds: 5 },
  { file: 'audio-1.mp3', kind: 'audio', bytes: 100, seconds: 3 },
  { file: 'video-2.mp4', kind: 'video', bytes: 100, seconds: 8 },
];

/** 中の印の属性で、どの欄の「見本から選ぶ」かを見分ける */
const toggleOf = (mark: string) =>
  screen
    .getAllByRole('button', { name: '見本から選ぶ' })
    .find((b) => b.querySelector(`[${mark}]`)) as HTMLElement;

const at = { x: 0, y: 0, z: 0, size: 0.5, tilt: 90, appear: 'fade' } as const;
const withParts = (...parts: ImageTrackingPart[]): ImageTrackingConfig => ({
  ...itConfig,
  parts,
  ui: { sound: 'none' },
});

let latest: ImageTrackingConfig = itConfig;

function Harness({
  initial,
  selection,
  uploadsList = uploads,
  mediaList = media,
  onUpload = vi.fn(),
  onUploadMedia = vi.fn(),
  onCutOut = vi.fn(),
}: {
  initial: ImageTrackingConfig;
  selection: PartsSelection | null;
  uploadsList?: UploadedImage[];
  mediaList?: UploadedMedia[];
  onUpload?: (file: File, purpose: 'lp' | 'background') => Promise<UploadedImage>;
  onUploadMedia?: (file: File, kind: 'video' | 'audio') => Promise<UploadedMedia>;
  onCutOut?: (file: string, all: boolean) => Promise<UploadedImage>;
}) {
  const [config, setConfig] = useState(initial);
  latest = config;
  return (
    <OpenFolds>
      <PartsInspector
        config={config}
        uploads={uploadsList}
        media={mediaList}
        errors={draftErrors(config, uploadsList, mediaList)}
        selection={selection}
        onChange={setConfig}
        onUpload={onUpload}
        onUploadMedia={onUploadMedia}
        onCutOut={onCutOut}
      />
    </OpenFolds>
  );
}

const part = (i = 0) => latest.parts[i] as Record<string, unknown>;
const part0 = { kind: 'part', index: 0 } as const;

describe('PartsInspector', () => {
  it('何も選んでいないときは案内を出し、無い部品の番号なら何も出さない', () => {
    const { container, rerender } = render(<Harness initial={itConfig} selection={null} />);
    expect(
      screen.getByText('左の一覧か 3D ビューで、直すものを選んでください'),
    ).toBeInTheDocument();
    rerender(<Harness initial={itConfig} selection={{ kind: 'part', index: 9 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('「ほかの部品にもそろえる」で 1 つの項目をほかの部品にも入れ、「元に戻す」の別の 1 回分にする（editor-align-parts.md）', async () => {
    const onChange = vi.fn();
    const config = withParts(
      { type: 'text', text: '新発売', color: '#14213D', ...at, tilt: 30 },
      { type: 'image', file: 'image-2.png', ...at },
    );
    render(
      <OpenFolds>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={['parts.0.z: 1 以下にしてください']}
          selection={part0}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </OpenFolds>,
    );
    expect(screen.getByRole('button', { name: '浮かせる高さをそろえる' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '傾きをそろえる' }));
    const [text, image] = config.parts;
    expect(onChange).toHaveBeenCalledWith(
      { ...config, parts: [text, { ...image, tilt: 30 }] },
      true,
    );
  });

  it('9 か所のボタンを押すと X と Y だけが変わり、数の欄にも出る（part-place-picker.md の R1・R2）', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'text',
          text: 'あ',
          color: '#000000',
          ...at,
          z: 0.2,
          delay: 2,
          orbit: 'normal',
          motion: 'bounce',
        })}
        selection={part0}
      />,
    );
    const places = screen.getByRole('group', { name: 'かざす画像のどこに置くか' });
    expect(within(places).getAllByRole('button')).toHaveLength(9);
    expect(
      places.compareDocumentPosition(screen.getByLabelText('X（右が +）')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const before = latest;
    await userEvent.click(screen.getByRole('button', { name: '右上に置く' }));
    expect(latest).toEqual({ ...before, parts: [{ ...before.parts[0], x: 0.33, y: 0.5 }] });
    expect(screen.getByLabelText('X（右が +）')).toHaveValue(0.33);
    expect(screen.getByLabelText('Y（上が +）')).toHaveValue(0.5);
    // 範囲の外の値も、押せば直る（R2 の異常）
    fireEvent.change(screen.getByLabelText('X（右が +）'), { target: { value: '9' } });
    expect(screen.getByLabelText('X（右が +）')).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(screen.getByRole('button', { name: '中央に置く' }));
    expect(part()).toMatchObject({ x: 0, y: 0 });
    expect(screen.getByLabelText('X（右が +）')).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('かざす画像の大きさが分からなければ 9 か所のボタンを出さず、数の欄だけを出す（part-place-picker.md の R6）', () => {
    render(
      <Harness
        initial={withParts({ type: 'text', text: 'あ', color: '#000000', ...at })}
        selection={part0}
        uploadsList={uploads.slice(1)}
      />,
    );
    expect(screen.queryByRole('group', { name: 'かざす画像のどこに置くか' })).toBeNull();
    expect(screen.getByLabelText('X（右が +）')).toBeInTheDocument();
  });

  it.each([
    { type: 'narration', file: 'audio-1.mp3', ...at },
    { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...at },
  ] as const)(
    '置き場所の無い部品（$type）には 9 か所のボタンを出さない（part-place-picker.md の R5）',
    (placeless) => {
      render(<Harness initial={withParts(placeless)} selection={part0} />);
      expect(screen.queryByRole('group', { name: 'かざす画像のどこに置くか' })).toBeNull();
    },
  );

  it('置き場所の数値を直すと部品が変わる。空にした途中では変えない', async () => {
    render(
      <Harness
        initial={withParts({ type: 'text', text: 'あ', color: '#000000', ...at })}
        selection={part0}
      />,
    );
    expect(screen.getByRole('group', { name: '1. あ' })).toBeInTheDocument();
    const x = screen.getByLabelText('X（右が +）');
    fireEvent.change(x, { target: { value: '0.5' } });
    expect(part()).toMatchObject({ x: 0.5 });
    fireEvent.change(x, { target: { value: '' } });
    expect(part()).toMatchObject({ x: 0.5 });
    fireEvent.change(screen.getByLabelText('Y（上が +）'), { target: { value: '-0.4' } });
    fireEvent.change(screen.getByLabelText('Z（浮かせる高さ）'), { target: { value: '0.3' } });
    fireEvent.change(screen.getByLabelText('大きさ（画像の幅に対する割合）'), {
      target: { value: '1.2' },
    });
    fireEvent.change(screen.getByLabelText('傾き（0 = 寝かせる・90 = 立てる）'), {
      target: { value: '30' },
    });
    expect(part()).toMatchObject({ x: 0.5, y: -0.4, z: 0.3, size: 1.2, tilt: 30 });
    // 範囲の外は欄に理由を出す
    fireEvent.change(x, { target: { value: '2' } });
    expect(screen.getByLabelText('X（右が +）')).toHaveAttribute('aria-invalid', 'true');
    await userEvent.selectOptions(screen.getByLabelText('登場の仕方'), '飛び出す');
    expect(part()).toMatchObject({ appear: 'pop' });
    // part-appear.md の R5
    const options = within(screen.getByLabelText('登場の仕方')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'すぐ出る',
      'ふわっと出る',
      '飛び出す',
      '起き上がる',
      '手前から落ちてくる',
      '回りながら現れる',
    ]);
    for (const [label, appear] of [
      ['起き上がる', 'stand'],
      ['手前から落ちてくる', 'drop'],
      ['回りながら現れる', 'spin'],
    ] as const) {
      await userEvent.selectOptions(screen.getByLabelText('登場の仕方'), label);
      expect(part()).toMatchObject({ appear });
    }
  });

  it('文字の部品: 文字と色を直せる。空の文字は理由を出す', async () => {
    render(
      <Harness
        initial={withParts({ type: 'text', text: 'あ', color: '#000000', ...at })}
        selection={part0}
      />,
    );
    const text = screen.getByLabelText('文字（30 文字まで・1 行）');
    await userEvent.clear(text);
    expect(text).toHaveAttribute('aria-invalid', 'true');
    await userEvent.type(text, '新発売');
    fireEvent.change(screen.getByLabelText('色'), { target: { value: '#FF0000' } });
    expect(part()).toMatchObject({ text: '新発売', color: '#FF0000' });
  });

  it('3D の形: 形・色・自転を直せる', async () => {
    render(
      <Harness
        initial={withParts({ type: 'shape', shape: 'box', color: '#2E6BE5', spin: true, ...at })}
        selection={part0}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('形'), '球');
    fireEvent.change(screen.getByLabelText('色'), { target: { value: '#00FF00' } });
    await userEvent.click(screen.getByLabelText('自転する'));
    expect(part()).toMatchObject({ shape: 'sphere', color: '#00FF00', spin: false });
  });

  it('3D の形: 見本から選ぶと形だけが変わり、「元に戻す」の別の 1 回分になる（editor-shape-picker.md の R3・R4）', async () => {
    const onChange = vi.fn();
    const box = { type: 'shape', shape: 'box', color: '#2E6BE5', spin: true, ...at } as const;
    const config = withParts({ ...box, orbit: 'slow' });
    render(
      <FoldProvider>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={[]}
          selection={part0}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </FoldProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: 'ケーキ' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      { ...config, parts: [{ ...box, orbit: 'slow', shape: 'cake' }] },
      true,
    );
  });

  it('3D の形: 形の選択肢の最後にハート・星・三日月・宝石・コイン・花・矢印・魚・鳥・風船・プレゼント箱・クリスマスツリー・だるま・ケーキ・宝箱・雪だるま・優勝カップ・家・車があり、選べる（決定 143・186・204・216・animal-shapes.md の R4・balloon-shape.md の R5・gift-shape.md の R5・christmas-tree-shape.md の R5・daruma-shape.md の R5・cake-shape.md の R5・treasure-chest-shape.md の R5・snowman-shape.md の R5・trophy-shape.md の R5・house-shape.md の R5）', async () => {
    render(
      <Harness
        initial={withParts({ type: 'shape', shape: 'box', color: '#2E6BE5', spin: true, ...at })}
        selection={part0}
      />,
    );
    const options = within(screen.getByLabelText('形')).getAllByRole('option');
    expect(options.slice(-19).map((o) => o.textContent)).toEqual([
      'ハート',
      '星',
      '三日月',
      '宝石',
      'コイン',
      '花',
      '矢印',
      '魚',
      '鳥',
      '風船',
      'プレゼント箱',
      'クリスマスツリー',
      'だるま',
      'ケーキ',
      '宝箱',
      '雪だるま',
      '優勝カップ',
      '家',
      '車',
    ]);
    await userEvent.selectOptions(screen.getByLabelText('形'), 'ハート');
    expect(part()).toMatchObject({ shape: 'heart' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '星');
    expect(part()).toMatchObject({ shape: 'star' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '三日月');
    expect(part()).toMatchObject({ shape: 'crescent' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '宝石');
    expect(part()).toMatchObject({ shape: 'gem' });
    await userEvent.selectOptions(screen.getByLabelText('形'), 'コイン');
    expect(part()).toMatchObject({ shape: 'coin' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '花');
    expect(part()).toMatchObject({ shape: 'flower' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '矢印');
    expect(part()).toMatchObject({ shape: 'arrow' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '魚');
    expect(part()).toMatchObject({ shape: 'fish' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '鳥');
    expect(part()).toMatchObject({ shape: 'bird' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '風船');
    expect(part()).toMatchObject({ shape: 'balloon' });
    await userEvent.selectOptions(screen.getByLabelText('形'), 'プレゼント箱');
    expect(part()).toMatchObject({ shape: 'gift' });
    await userEvent.selectOptions(screen.getByLabelText('形'), 'クリスマスツリー');
    expect(part()).toMatchObject({ shape: 'christmasTree' });
    await userEvent.selectOptions(screen.getByLabelText('形'), 'だるま');
    expect(part()).toMatchObject({ shape: 'daruma' });
    await userEvent.selectOptions(screen.getByLabelText('形'), 'ケーキ');
    expect(part()).toMatchObject({ shape: 'cake' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '宝箱');
    expect(part()).toMatchObject({ shape: 'treasureChest' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '雪だるま');
    expect(part()).toMatchObject({ shape: 'snowman' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '優勝カップ');
    expect(part()).toMatchObject({ shape: 'trophy' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '家');
    expect(part()).toMatchObject({ shape: 'house' });
    await userEvent.selectOptions(screen.getByLabelText('形'), '車');
    expect(part()).toMatchObject({ shape: 'car' });
  });

  it('画像の部品: アップロード済みの画像（LP の上限の内）から選び直せる', async () => {
    render(
      <Harness
        initial={withParts({ type: 'image', file: 'image-2.png', ...at })}
        selection={part0}
      />,
    );
    const select = screen.getByLabelText('画像');
    expect([...select.querySelectorAll('option')].map((o) => o.value)).toEqual([
      'image-2.png',
      'image-4.png',
    ]);
    expect(select).toHaveValue('image-2.png');
    await userEvent.selectOptions(select, 'image-4.png');
    expect(part()).toMatchObject({ file: 'image-4.png' });
  });

  it('動画の後に出す印が成り立たない（くり返す動画）ときは、その部品の欄に理由を出す', () => {
    const config = {
      ...itConfig,
      parts: [{ ...itConfig.parts[0], loop: true }, itConfig.parts[1]],
    } as ImageTrackingConfig;
    render(<Harness initial={config} selection={{ kind: 'part', index: 1 }} />);
    expect(screen.getByText('くり返さない動画の部品があるときだけ書けます')).toBeInTheDocument();
    // 付いている印は外せるように出す
    expect(screen.getByLabelText('動画が終わってから出す')).toBeChecked();
  });

  it.each([
    ['置き場所', { x: 9 }],
    ['登場', { delay: 11 }],
    ['登場', { afterVideo: true }],
  ])('閉じた「%s」の中に誤りがあれば、開いて見せる（editor-look.md の R8）', (title, wrong) => {
    const inspector = (patch: object) => {
      const config = withParts({ type: 'text', text: 'あ', color: '#000000', ...at, ...patch });
      return (
        <FoldProvider>
          <PartsInspector
            config={config}
            uploads={uploads}
            media={media}
            errors={draftErrors(config, uploads, media)}
            selection={part0}
            onChange={() => {}}
            onUpload={vi.fn()}
            onUploadMedia={vi.fn()}
            onCutOut={vi.fn()}
          />
        </FoldProvider>
      );
    };
    const { rerender } = render(inspector({}));
    const opened = () =>
      ['置き場所', '登場'].filter(
        (name) => screen.getByRole('button', { name }).getAttribute('aria-expanded') === 'true',
      );
    expect(opened()).toEqual([]);
    rerender(inspector(wrong));
    expect(opened()).toEqual([title]);
    expect(document.querySelector('[aria-invalid="true"]')).toHaveAccessibleDescription();
  });

  it('部品全体の誤り（グリーンバックの動画に声）は、部品の欄の下に出す', () => {
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'greenScreen',
          file: 'video-1.mp4',
          lines: [],
          voice: 'audio-1.mp3',
          ...at,
        })}
        selection={part0}
      />,
    );
    expect(
      screen.getByText(
        'グリーンバックの動画のキャラクターには lines と voice を書けません（声と動きは動画に入れる）',
      ),
    ).toBeInTheDocument();
  });

  it('リンクのボタン: 文言・URL・色を直せる。http の URL は理由を出す', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'link',
          label: '詳しく',
          url: 'https://example.com/',
          color: '#2E6BE5',
          textColor: '#FFFFFF',
          ...at,
        })}
        selection={part0}
      />,
    );
    const url = screen.getByLabelText('URL（https:// で始まる）');
    fireEvent.change(url, { target: { value: 'http://example.com' } });
    expect(url).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('リンクは https:// で始まる URL にしてください')).toBeInTheDocument();
    fireEvent.change(url, { target: { value: 'https://example.com/new' } });
    fireEvent.change(screen.getByLabelText('文言（20 文字まで）'), { target: { value: '公式' } });
    fireEvent.change(screen.getByLabelText('ボタンの色'), { target: { value: '#000000' } });
    fireEvent.change(screen.getByLabelText('文字の色'), { target: { value: '#EEEEEE' } });
    expect(part()).toMatchObject({
      label: '公式',
      url: 'https://example.com/new',
      color: '#000000',
      textColor: '#EEEEEE',
    });
  });

  it('解説カード: 見出し・文・色、画像の付け外し、リンクの追加・削除（合計 3 個まで）', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'part', index: 1 }} />);
    fireEvent.change(screen.getByLabelText('見出し（30 文字まで）'), {
      target: { value: '新商品' },
    });
    fireEvent.change(screen.getByLabelText('文（200 文字まで）'), { target: { value: '説明' } });
    fireEvent.change(screen.getByLabelText('背景の色'), { target: { value: '#000000' } });
    fireEvent.change(screen.getByLabelText('文字の色'), { target: { value: '#FFFFFF' } });
    expect(part(1)).toMatchObject({
      heading: '新商品',
      text: '説明',
      color: '#000000',
      textColor: '#FFFFFF',
    });
    // 画像
    expect(screen.queryByRole('button', { name: '画像を外す' })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('画像（無くてもよい）'), 'image-2.png');
    expect(part(1)).toMatchObject({ file: 'image-2.png' });
    await userEvent.click(screen.getByRole('button', { name: '画像を外す' }));
    expect(Object.keys(part(1))).not.toContain('file');
    // リンク
    fireEvent.change(screen.getByLabelText('リンク 1 の文言'), { target: { value: '公式' } });
    fireEvent.change(screen.getByLabelText('リンク 1 の URL'), {
      target: { value: 'https://example.com/a' },
    });
    expect(part(1).links).toEqual([{ label: '公式', url: 'https://example.com/a' }]);
    await userEvent.click(screen.getByRole('button', { name: 'リンクを足す' }));
    expect(part(1).links).toEqual([
      { label: '公式', url: 'https://example.com/a' },
      { label: '詳しく見る', url: '' },
    ]);
    expect(screen.getByLabelText('リンク 2 の URL')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(screen.getByLabelText('リンク 2 の文言'), { target: { value: '店舗' } });
    fireEvent.change(screen.getByLabelText('リンク 2 の URL'), {
      target: { value: 'https://example.com/b' },
    });
    expect((part(1).links as unknown[])[1]).toEqual({
      label: '店舗',
      url: 'https://example.com/b',
    });
    expect((part(1).links as unknown[])[0]).toEqual({
      label: '公式',
      url: 'https://example.com/a',
    });
    await userEvent.click(screen.getByRole('button', { name: 'リンクを足す' }));
    expect(screen.getByRole('button', { name: 'リンクを足す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'リンク 1 を消す' }));
    expect(part(1).links).toEqual([
      { label: '店舗', url: 'https://example.com/b' },
      { label: '詳しく見る', url: '' },
    ]);
    expect(screen.getByRole('button', { name: 'リンクを足す' })).toBeEnabled();
  });

  it('動画: ファイル・ぴったり重ねる・くり返すを直せ、ぴったりのときは置き場所を出さない', async () => {
    render(<Harness initial={itConfig} selection={part0} />);
    expect(
      screen.getByText('画像にぴったり重ねるので、置き場所は画像に合わせます'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('X（右が +）')).toBeNull();
    // 動画の部品そのものには「動画が終わってから出す」は出さない
    expect(screen.queryByLabelText('動画が終わってから出す')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('動画'), 'video-2.mp4');
    expect(part()).toMatchObject({ file: 'video-2.mp4' });
    await userEvent.click(screen.getByLabelText('画像にぴったり重ねる'));
    expect(part()).toMatchObject({ fitImage: false });
    expect(screen.getByLabelText('X（右が +）')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('くり返す'));
    expect(part()).toMatchObject({ loop: true });
  });

  it('動画: 選んでいる動画が無いときは「選んでください」から選ぶ', async () => {
    const config = withParts({
      type: 'video',
      file: '',
      fitImage: true,
      loop: false,
      ...at,
    } as ImageTrackingPart);
    render(<Harness initial={config} selection={part0} />);
    await userEvent.selectOptions(screen.getByLabelText('動画'), '');
    expect(part()).toMatchObject({ file: '' });
    await userEvent.selectOptions(screen.getByLabelText('動画'), 'video-1.mp4');
    expect(part()).toMatchObject({ file: 'video-1.mp4' });
  });

  it('こすって出す: 画像・文字だけで付け外しでき、外すと項目ごと消える（part-scratch.md の R9）', async () => {
    const text = { type: 'text', text: '10% OFF', color: '#000000', ...at } as const;
    const image = { type: 'image', file: 'image-1.jpg', ...at } as const;
    const label = 'こすって出す（スクラッチ）';
    const note = '編集画面では面を出しません。確定した後のプレビューで、こすって確かめてください';
    for (const content of [text, image]) {
      const { unmount } = render(<Harness initial={withParts(content)} selection={part0} />);
      expect(screen.getByLabelText(label)).not.toBeChecked();
      expect(screen.queryByText(note)).toBeNull();
      await userEvent.click(screen.getByLabelText(label));
      expect(part()).toEqual({ ...content, scratch: true });
      expect(screen.getByText(note)).toBeInTheDocument();
      await userEvent.click(screen.getByLabelText(label));
      expect(part()).toEqual(content);
      expect(Object.keys(part())).not.toContain('scratch');
      unmount();
    }
    const star = { type: 'shape', shape: 'star', color: '#FF0000', spin: false, ...at } as const;
    render(<Harness initial={withParts(star)} selection={part0} />);
    expect(screen.queryByLabelText(label)).toBeNull();
  });

  it('動画の後に出す: くり返さない動画があるときだけ付け外しでき、付いている印は外せる', async () => {
    const { unmount } = render(
      <Harness initial={itConfig} selection={{ kind: 'part', index: 1 }} />,
    );
    const wait = screen.getByLabelText('動画が終わってから出す');
    expect(wait).toBeChecked();
    await userEvent.click(wait);
    expect(Object.keys(part(1))).not.toContain('afterVideo');
    await userEvent.click(wait);
    expect(part(1)).toMatchObject({ afterVideo: true });
    unmount();
    // 動画が無い・くり返す動画だけなら出さない
    const text = { type: 'text', text: 'あ', color: '#000000', ...at } as const;
    const { unmount: u2 } = render(<Harness initial={withParts(text)} selection={part0} />);
    expect(screen.queryByLabelText('動画が終わってから出す')).toBeNull();
    u2();
    const looped = withParts(
      { type: 'video', file: 'video-1.mp4', fitImage: true, loop: true, ...at },
      text,
    );
    render(<Harness initial={looped} selection={{ kind: 'part', index: 1 }} />);
    expect(screen.queryByLabelText('動画が終わってから出す')).toBeNull();
  });

  it('キャラクター（透過 PNG）: 画像・吹き出し（1〜3 個）・声を直せる', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'image',
          file: 'image-2.png',
          lines: ['こんにちは'],
          ...at,
        })}
        selection={part0}
      />,
    );
    expect(screen.getByLabelText('キャラクターの画像')).toHaveValue('image-2.png');
    expect(screen.getByRole('button', { name: '吹き出し 1 を消す' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('吹き出し 1（60 文字まで）'), {
      target: { value: 'やあ' },
    });
    await userEvent.click(screen.getByRole('button', { name: '吹き出しを足す' }));
    await userEvent.click(screen.getByRole('button', { name: '吹き出しを足す' }));
    expect(part().lines).toEqual(['やあ', 'こんにちは', 'こんにちは']);
    expect(screen.getByRole('button', { name: '吹き出しを足す' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('吹き出し 2（60 文字まで）'), {
      target: { value: 'またね' },
    });
    await userEvent.click(screen.getByRole('button', { name: '吹き出し 1 を消す' }));
    expect(part().lines).toEqual(['またね', 'こんにちは']);
    await userEvent.selectOptions(screen.getByLabelText('声'), 'audio-1.mp3');
    expect(part()).toMatchObject({ voice: 'audio-1.mp3' });
    await userEvent.selectOptions(screen.getByLabelText('声'), '');
    expect(Object.keys(part())).not.toContain('voice');
  });

  it('キャラクター: 素材をグリーンバックに切り替えると、最新の動画にして吹き出しと声を外す。戻すと最新の画像と吹き出し 1 つ', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'image',
          file: 'image-2.png',
          lines: ['やあ'],
          voice: 'audio-1.mp3',
          ...at,
        })}
        selection={part0}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('素材'), 'グリーンバックの動画');
    expect(part()).toEqual({
      type: 'character',
      media: 'greenScreen',
      file: 'video-2.mp4',
      lines: [],
      ...at,
    });
    await userEvent.selectOptions(screen.getByLabelText('キャラクターの動画'), 'video-1.mp4');
    expect(part()).toMatchObject({ file: 'video-1.mp4' });
    // 同じ素材を選び直しても変えない
    fireEvent.change(screen.getByLabelText('素材'), { target: { value: 'greenScreen' } });
    expect(part()).toMatchObject({ file: 'video-1.mp4' });
    await userEvent.selectOptions(screen.getByLabelText('素材'), '透過 PNG');
    expect(part()).toMatchObject({ media: 'image', file: 'image-4.png', lines: ['こんにちは'] });
  });

  it('キャラクター: 使える素材が無いまま切り替えると空にして理由を出し、選び直せる', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'greenScreen',
          file: 'video-1.mp4',
          lines: [],
          ...at,
        })}
        selection={part0}
        uploadsList={[]}
        mediaList={[{ file: 'video-1.mp4', kind: 'video', bytes: 1, seconds: 1 }]}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('素材'), '透過 PNG');
    expect(part()).toMatchObject({ media: 'image', file: '' });
    expect(
      screen.getByText(/透過 PNG のキャラクターはアップロードした画像の名前/),
    ).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('素材'), 'グリーンバックの動画');
    await userEvent.selectOptions(screen.getByLabelText('キャラクターの動画'), 'video-1.mp4');
    expect(part()).toMatchObject({ media: 'greenScreen', file: 'video-1.mp4' });
  });

  it('キャラクターの動画が無いときは空にする', async () => {
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'image',
          file: 'image-2.png',
          lines: ['a'],
          ...at,
        })}
        selection={part0}
        mediaList={[]}
      />,
    );
    await userEvent.selectOptions(screen.getByLabelText('素材'), 'グリーンバックの動画');
    expect(part()).toMatchObject({ media: 'greenScreen', file: '' });
    await userEvent.selectOptions(screen.getByLabelText('キャラクターの動画'), '');
    expect(part()).toMatchObject({ file: '' });
  });

  it('画像・動画をその場でアップロードすると、その欄に入る', async () => {
    const onUpload = vi
      .fn()
      .mockResolvedValue({ file: 'image-3.png', width: 10, height: 10, bytes: 10 });
    const onUploadMedia = vi
      .fn()
      .mockResolvedValue({ file: 'audio-2.mp3', kind: 'audio', bytes: 10, seconds: 2 });
    render(
      <Harness
        initial={withParts({
          type: 'character',
          media: 'image',
          file: 'image-2.png',
          lines: ['a'],
          ...at,
        })}
        selection={part0}
        uploadsList={[...uploads, { file: 'image-3.png', width: 10, height: 10, bytes: 10 }]}
        mediaList={[...media, { file: 'audio-2.mp3', kind: 'audio', bytes: 10, seconds: 2 }]}
        onUpload={onUpload}
        onUploadMedia={onUploadMedia}
      />,
    );
    const png = new File(['x'], 'a.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText('キャラクターの画像をアップロード'), {
      target: { files: [png] },
    });
    await vi.waitFor(() => expect(part()).toMatchObject({ file: 'image-3.png' }));
    expect(onUpload).toHaveBeenCalledWith(png, 'lp');
    const mp3 = new File(['x'], 'a.mp3', { type: 'audio/mpeg' });
    fireEvent.change(screen.getByLabelText('声をアップロード'), { target: { files: [mp3] } });
    await vi.waitFor(() => expect(part()).toMatchObject({ voice: 'audio-2.mp3' }));
    expect(onUploadMedia).toHaveBeenCalledWith(mp3, 'audio');
  });

  it('機能: 花火の色を選べ、打っている途中の誤りは欄に出る（firework-colors.md の R3・R6）', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'features' }} />);
    await userEvent.click(screen.getByLabelText('花火'));
    await userEvent.selectOptions(screen.getByLabelText('花火の色'), '色を選ぶ');
    expect(latest.features).toMatchObject({
      fireworks: true,
      fireworkColors: ['#E60012', '#FFFFFF'],
    });
    expect(
      screen.getByText(/見えにくくなります。中央の「再生」で確かめられます$/),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('花火の色 2'), '{Backspace}');
    expect(screen.getByLabelText('花火の色 1')).toHaveAttribute('aria-invalid', 'false');
    expect(screen.getByLabelText('花火の色 2')).toHaveAttribute('aria-invalid', 'true');
  });

  it('機能: 花火と周囲の演出を直せる', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'features' }} />);
    await userEvent.click(screen.getByLabelText('花火'));
    expect(latest.features.fireworks).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText('周囲の演出'), '雪');
    expect(latest.features.ambient).toMatchObject({ type: 'snow', amount: 'normal' });
    fireEvent.change(screen.getByLabelText('色 1'), { target: { value: '#GG' } });
    expect(screen.getByLabelText('色 1')).toHaveAttribute('aria-invalid', 'true');
    // 足した種類も 360 度と同じく選べ、その種類の既定の色から始まる
    await userEvent.selectOptions(screen.getByLabelText('周囲の演出'), 'ハート');
    expect(latest.features.ambient).toEqual({
      type: 'hearts',
      colors: ['#FF5C8A', '#FF9EBB'],
      amount: 'normal',
    });
  });

  it('体験中の UI: 音のボタンの位置を直せ、音の出る部品が無いのに出すと理由を出す', async () => {
    const text = { type: 'text', text: 'あ', color: '#000000', ...at } as const;
    render(<Harness initial={withParts(text)} selection={{ kind: 'section', section: 'ui' }} />);
    await userEvent.selectOptions(screen.getByLabelText('音のボタン'), '上');
    expect(latest.ui.sound).toBe('top');
    expect(
      screen.getByText(
        '音のボタンは、動画か声のある部品か、押したときの音（features.tapSound）か、環境音（features.ambientSound）があるときだけ出せます',
      ),
    ).toBeInTheDocument();
  });

  it('配色: 押すと 3D の形とタップの演出の色がまとめて変わる（editor-palette.md の R7）', async () => {
    const shape = { type: 'shape', shape: 'box', color: '#000000', spin: true, ...at } as const;
    const base = withParts(shape, shape);
    const tap = { type: 'sparkle' as const, colors: ['#000000'] };
    render(
      <Harness
        initial={{ ...base, features: { ...base.features, tap } }}
        selection={{ kind: 'section', section: 'colors' }}
      />,
    );
    expect(screen.getByRole('group', { name: '配色' })).toBeInTheDocument();
    const christmas = screen.getByRole('button', { name: 'クリスマス' });
    await userEvent.click(christmas);
    expect([part(0).color, part(1).color]).toEqual(['#C81E3A', '#1E8E3E']);
    expect(latest.features.tap).toEqual({ type: 'sparkle', colors: ['#C81E3A'] });
    expect(christmas).toHaveAttribute('aria-pressed', 'true');
  });

  it('季節・行事: 押すと周囲の演出・環境音と、3D の形とタップの演出の色がまとめて変わる（editor-part-season-sets.md の R2）', async () => {
    const shape = { type: 'shape', shape: 'box', color: '#000000', spin: true, ...at } as const;
    const base = withParts(shape, shape);
    const tap = { type: 'sparkle' as const, colors: ['#000000'] };
    render(
      <Harness
        initial={{ ...base, features: { ...base.features, tap } }}
        selection={{ kind: 'section', section: 'season' }}
      />,
    );
    expect(screen.getByRole('group', { name: '季節・行事' })).toBeInTheDocument();
    const festival = screen.getByRole('button', { name: '夏祭り' });
    await userEvent.click(festival);
    expect([part(0).color, part(1).color]).toEqual(['#FF5A3C', '#FFD23F']);
    expect(latest.features).toMatchObject({
      tap: { type: 'sparkle', colors: ['#FF5A3C'] },
      ambient: { type: 'lanterns' },
      ambientSound: 'insects',
    });
    expect(festival).toHaveAttribute('aria-pressed', 'true');
  });

  it('かざす画像: PC の画面に出すかを変えられ、画像の名前は変わらない（lp-target-on-pc.md の R8）', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'target' }} />);
    const check = screen.getByLabelText('PC で開いた人に、かざす画像を画面に出す');
    expect(check).not.toBeChecked();
    await userEvent.click(check);
    expect(check).toBeChecked();
    expect(latest).toEqual({ ...itConfig, target: { file: 'image-1.jpg', showOnPc: true } });
    // 外したら、付ける前と同じ設定に戻る
    await userEvent.click(check);
    expect(latest).toEqual(itConfig);
  });

  it('ページ送り: ページの画像を選び直し、足し（10 枚まで）、消せる（2 枚のときは消せない）', async () => {
    render(
      <Harness
        initial={withParts({ type: 'slides', files: ['image-2.png', 'image-4.png'], ...at })}
        selection={part0}
      />,
    );
    expect(screen.getByLabelText('ページ 1')).toHaveValue('image-2.png');
    expect(screen.getByRole('button', { name: 'ページ 1 を消す' })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText('ページ 2'), 'image-2.png');
    expect(part().files).toEqual(['image-2.png', 'image-2.png']);
    // 足すページは、使える画像のいちばん新しいもの
    await userEvent.click(screen.getByRole('button', { name: 'ページを足す' }));
    expect(part().files).toEqual(['image-2.png', 'image-2.png', 'image-4.png']);
    await userEvent.click(screen.getByRole('button', { name: 'ページ 1 を消す' }));
    expect(part().files).toEqual(['image-2.png', 'image-4.png']);
    for (let n = 0; n < 8; n++) {
      await userEvent.click(screen.getByRole('button', { name: 'ページを足す' }));
    }
    expect(part().files).toHaveLength(10);
    expect(screen.getByRole('button', { name: 'ページを足す' })).toBeDisabled();
  });

  it('ページ送り: 使える画像が無いと、ページを足せない', () => {
    render(
      <Harness
        initial={withParts({ type: 'slides', files: ['image-2.png', 'image-4.png'], ...at })}
        selection={part0}
        uploadsList={[uploads[0] as UploadedImage]}
      />,
    );
    expect(screen.getByRole('button', { name: 'ページを足す' })).toBeDisabled();
  });

  it('ナレーション: 音声と待ち時間を直せ、置き場所と登場の仕方は出さない', async () => {
    render(
      <Harness
        initial={withParts({ type: 'narration', file: 'audio-1.mp3', ...at })}
        selection={part0}
      />,
    );
    expect(screen.getByLabelText('音声')).toHaveValue('audio-1.mp3');
    expect(
      screen.getByText('ナレーションは声だけなので、置き場所はありません'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('X（右が +）')).toBeNull();
    expect(screen.queryByLabelText('登場の仕方')).toBeNull();
    expect(screen.queryByRole('button', { name: '見本から選ぶ' })).toBeNull();
    fireEvent.change(screen.getByLabelText('流れるまでの待ち時間（秒）'), {
      target: { value: '2.5' },
    });
    expect(part()).toMatchObject({ delay: 2.5 });
    // 動画が無いので「動画の後」は出ない
    expect(screen.queryByLabelText('動画が終わってから流す')).toBeNull();
    // 選ぶ欄からは空にできないが、空が渡ってきても落とさず、検証（声の名前の誤り）に任せる
    fireEvent.change(screen.getByLabelText('音声'), { target: { value: '' } });
    expect(part()).toMatchObject({ file: '' });
  });

  it('待ち時間: どの部品にも付けられ、0〜10 の外は理由を出す。空にした途中では変えない', () => {
    render(
      <Harness
        initial={withParts({ type: 'text', text: 'あ', color: '#000000', ...at })}
        selection={part0}
      />,
    );
    const delay = screen.getByLabelText('出るまでの待ち時間（秒）');
    expect(delay).toHaveValue(0);
    expect(screen.getByLabelText('中心の周りを回る')).toHaveValue('none');
    fireEvent.change(delay, { target: { value: '1' } });
    expect(part()).toMatchObject({ delay: 1 });
    fireEvent.change(delay, { target: { value: '' } });
    expect(part()).toMatchObject({ delay: 1 });
    fireEvent.change(delay, { target: { value: '11' } });
    expect(delay).toHaveAttribute('aria-invalid', 'true');
    expect(delay).toHaveAccessibleDescription(/10 以下/);
    fireEvent.change(delay, { target: { value: '10' } });
    expect(delay).toHaveAttribute('aria-invalid', 'false');
    expect(part()).toMatchObject({ delay: 10 });
    fireEvent.change(delay, { target: { value: '-1' } });
    expect(delay).toHaveAttribute('aria-invalid', 'true');
    expect(delay).toHaveAccessibleDescription(/0 以上/);
  });

  it.each<ImageTrackingPart>([
    { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...at },
    { type: 'image', file: 'image-2.png', ...at },
    { type: 'shape', shape: 'box', color: '#2E6BE5', spin: false, ...at },
    {
      type: 'card',
      heading: 'a',
      text: '',
      links: [],
      color: '#000000',
      textColor: '#FFFFFF',
      ...at,
    },
    { type: 'character', media: 'greenScreen', file: 'video-2.mp4', lines: [], ...at },
    {
      type: 'link',
      label: 'a',
      url: 'https://example.com/',
      color: '#000000',
      textColor: '#FFFFFF',
      ...at,
    },
    { type: 'slides', files: ['image-2.png', 'image-4.png'], ...at },
  ])(
    '待ち時間と回る動き: $type にも待ち時間の欄が出て、回る動きは 3D の形・画像・文字だけ',
    (spec) => {
      render(<Harness initial={withParts(spec)} selection={part0} />);
      fireEvent.change(screen.getByLabelText('出るまでの待ち時間（秒）'), {
        target: { value: '0.5' },
      });
      expect(part()).toMatchObject({ delay: 0.5 });
      expect(screen.queryByLabelText('中心の周りを回る') !== null).toBe(
        ['image', 'shape'].includes(spec.type),
      );
    },
  );

  it('押すと説明を出す: 3D の形・画像・文字にだけ出て、見出しと文を直せる。外すと項目を消す（part-tap-info.md の R9）', async () => {
    const name = '押すと説明を出す';
    const specs: ImageTrackingPart[] = [
      { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...at },
      { type: 'image', file: 'image-2.png', ...at },
      { type: 'text', text: 'あ', color: '#000000', ...at },
    ];
    for (const spec of specs) {
      const { unmount } = render(<Harness initial={withParts(spec)} selection={part0} />);
      expect(screen.getByRole('checkbox', { name })).not.toBeChecked();
      expect(screen.queryByLabelText('説明の見出し（30 文字まで）')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('checkbox', { name }));
      expect(part().info).toEqual({ heading: '見出し', text: '' });
      const heading = screen.getByLabelText('説明の見出し（30 文字まで）');
      await userEvent.clear(heading);
      expect(heading).toHaveAccessibleDescription(/必須|1 文字以上/);
      await userEvent.type(heading, 'りんご');
      await userEvent.type(screen.getByLabelText('説明の文（200 文字まで）'), '長野県産');
      expect(part().info).toEqual({ heading: 'りんご', text: '長野県産' });
      expect(heading).not.toHaveAccessibleDescription();
      await userEvent.click(screen.getByRole('checkbox', { name }));
      expect(part()).toEqual(spec);
      unmount();
    }
    render(<Harness initial={itConfig} selection={{ kind: 'part', index: 1 }} />);
    expect(screen.queryByRole('checkbox', { name })).not.toBeInTheDocument();
  });

  it('説明の写真は、選んだ部品にだけ付き、外すと項目を消す（info-photo.md の R6）', async () => {
    const info = { heading: '工場', text: '' };
    const heart = { type: 'shape', shape: 'heart', color: '#FF0000', spin: false, ...at } as const;
    render(<Harness initial={withParts({ ...heart, info })} selection={part0} />);
    const picker = screen.getByRole('combobox', { name: '説明の写真（無くてもよい）' });
    await userEvent.selectOptions(picker, 'image-2.png');
    expect(part()).toEqual({ ...heart, info: { ...info, photo: 'image-2.png' } });
    await userEvent.click(screen.getByRole('button', { name: '写真を外す' }));
    expect(part()).toEqual({ ...heart, info });
  });

  it('中心の周りを回る: 3D の形・画像・文字にだけ出て、速さを選べる。回さないに戻すと項目を消す', async () => {
    const { unmount } = render(
      <Harness
        initial={withParts({ type: 'shape', shape: 'box', color: '#2E6BE5', spin: true, ...at })}
        selection={part0}
      />,
    );
    const orbit = screen.getByLabelText('中心の周りを回る');
    expect(orbit).toHaveValue('none');
    await userEvent.selectOptions(orbit, 'はやい');
    expect(part()).toMatchObject({ orbit: 'fast' });
    await userEvent.selectOptions(orbit, '回さない');
    expect(Object.keys(part())).not.toContain('orbit');
    unmount();
    render(
      <Harness
        initial={withParts({
          type: 'link',
          label: 'a',
          url: 'https://example.com/',
          color: '#000000',
          textColor: '#FFFFFF',
          ...at,
        })}
        selection={part0}
      />,
    );
    expect(screen.queryByLabelText('中心の周りを回る')).toBeNull();
  });

  it('出た後の動き: 3D の形・画像・文字・リンクのボタンにだけ出て、選ぶと案内が出る。動かないに戻すと項目を消す（part-motion.md の R7）', async () => {
    const name = '出た後の動き';
    const note = '「再生」を押すと動きを確かめられます';
    const specs: ImageTrackingPart[] = [
      { type: 'shape', shape: 'box', color: '#2E6BE5', spin: true, ...at },
      { type: 'image', file: 'image-2.png', ...at },
      { type: 'text', text: 'あ', color: '#000000', ...at },
      {
        type: 'link',
        label: 'a',
        url: 'https://example.com/',
        color: '#000000',
        textColor: '#FFFFFF',
        ...at,
      },
    ];
    for (const spec of specs) {
      const { unmount } = render(<Harness initial={withParts(spec)} selection={part0} />);
      const motion = screen.getByLabelText(name);
      expect(
        within(motion)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['動かない', 'ふわふわ浮く', '弾む', '左右に揺れる', '脈打つ']);
      expect(motion).toHaveValue('still');
      expect(screen.queryByText(note)).toBeNull();
      await userEvent.selectOptions(motion, '弾む');
      expect(part()).toEqual({ ...spec, motion: 'bounce' });
      expect(screen.getByText(note)).toBeVisible();
      await userEvent.selectOptions(motion, '動かない');
      expect(part()).toEqual(spec);
      expect(Object.keys(part())).not.toContain('motion');
      unmount();
    }
    render(
      <Harness
        initial={withParts({ type: 'slides', files: ['image-2.png', 'image-4.png'], ...at })}
        selection={part0}
      />,
    );
    expect(screen.queryByLabelText(name)).toBeNull();
  });

  it('出た後の動きを、動く見本からも選べる。「動かない」は項目を消す（editor-motion-picker.md の R2・R3）', async () => {
    const spec: ImageTrackingPart = { type: 'text', text: 'あ', color: '#000000', ...at };
    render(<Harness initial={withParts(spec)} selection={part0} />);
    await userEvent.click(toggleOf('data-motion'));
    const samples = within(screen.getByRole('list', { name: '出た後の動きの見本' }));
    expect(samples.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '動かない',
      'ふわふわ浮く',
      '弾む',
      '左右に揺れる',
      '脈打つ',
    ]);
    expect(samples.getByRole('button', { pressed: true })).toHaveTextContent('動かない');
    await userEvent.click(samples.getByRole('button', { name: '左右に揺れる' }));
    expect(part()).toEqual({ ...spec, motion: 'sway' });
    await userEvent.click(samples.getByRole('button', { name: '動かない' }));
    expect(part()).toEqual(spec);
    expect(Object.keys(part())).not.toContain('motion');
  });

  it('出た後の動きの見本: 押すたびに「元に戻す」の別の 1 回分になる（editor-motion-picker.md の R4）', async () => {
    const onChange = vi.fn();
    const config = withParts({ type: 'text', text: 'あ', color: '#000000', ...at });
    render(
      <OpenFolds>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={[]}
          selection={part0}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </OpenFolds>,
    );
    await userEvent.click(toggleOf('data-motion'));
    await userEvent.click(screen.getByRole('button', { name: '弾む' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(
      { ...config, parts: [{ ...config.parts[0], motion: 'bounce' }] },
      true,
    );
  });

  it('出た後の動きの案内が消えても高さを残す（editor-motion-picker.md の R3）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    const spec: ImageTrackingPart = { type: 'text', text: 'あ', color: '#000000', ...at };
    render(<Harness initial={withParts({ ...spec, motion: 'bounce' })} selection={part0} />);
    const kept = screen.getByText('「再生」を押すと動きを確かめられます').parentElement;
    await userEvent.selectOptions(screen.getByLabelText('出た後の動き'), '動かない');
    expect(kept).toBeInTheDocument();
    expect(kept).toBeEmptyDOMElement();
    expect(kept).toHaveStyle({ minHeight: '36px' });
  });

  describe('登場の仕方の見本（editor-entrance-picker.md）', () => {
    const PLAY = '「再生」を押すと登場の動きを確かめられます';
    const FLAT = '寝かせた部品と、画像に重ねる動画は、起き上がらずにふわっと出ます';
    const samples = () => within(screen.getByRole('list', { name: '登場の仕方の見本' }));

    it('選択欄と同じ順の見本から選べ、登場の仕方だけが変わる。案内は見本の下に出る（R2・R3・R6）', async () => {
      const spec: ImageTrackingPart = {
        type: 'text',
        text: 'あ',
        color: '#000000',
        ...at,
        delay: 1,
        motion: 'bounce',
        appear: 'instant',
      };
      render(<Harness initial={withParts(spec)} selection={part0} />);
      expect(screen.queryByText(PLAY)).toBeNull();
      await userEvent.click(toggleOf('data-entrance'));
      expect(
        samples()
          .getAllByRole('button')
          .map((b) => [b.textContent, b.querySelector('svg')?.getAttribute('data-entrance')]),
      ).toEqual([
        ['すぐ出る', 'appear-instant'],
        ['ふわっと出る', 'appear-fade'],
        ['飛び出す', 'appear-pop'],
        ['起き上がる', 'appear-stand'],
        ['手前から落ちてくる', 'appear-drop'],
        ['回りながら現れる', 'appear-spin'],
      ]);
      expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('すぐ出る');
      await userEvent.click(samples().getByRole('button', { name: '手前から落ちてくる' }));
      expect(part()).toEqual({ ...spec, appear: 'drop' });
      const list = screen.getByRole('list', { name: '登場の仕方の見本' });
      expect(list.compareDocumentPosition(screen.getByText(PLAY))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });

    it('押すたびに「元に戻す」の別の 1 回分になり、いまの登場の仕方では何も知らせない（R4）', async () => {
      const onChange = vi.fn();
      const config = withParts({ type: 'text', text: 'あ', color: '#000000', ...at });
      render(
        <OpenFolds>
          <PartsInspector
            config={config}
            uploads={uploads}
            media={media}
            errors={[]}
            selection={part0}
            onChange={onChange}
            onUpload={vi.fn()}
            onUploadMedia={vi.fn()}
            onCutOut={vi.fn()}
          />
        </OpenFolds>,
      );
      await userEvent.click(toggleOf('data-entrance'));
      await userEvent.click(samples().getByRole('button', { name: 'ふわっと出る' }));
      expect(onChange).not.toHaveBeenCalled();
      await userEvent.click(samples().getByRole('button', { name: '飛び出す' }));
      expect(onChange).toHaveBeenCalledExactlyOnceWith(
        { ...config, parts: [{ ...config.parts[0], appear: 'pop' }] },
        true,
      );
    });

    it('案内が消えても高さを残す（R3）', async () => {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
      const spec: ImageTrackingPart = { type: 'text', text: 'あ', color: '#000000', ...at };
      render(<Harness initial={withParts(spec)} selection={part0} />);
      const kept = screen.getByText(PLAY).parentElement;
      await userEvent.selectOptions(screen.getByLabelText('登場の仕方'), 'すぐ出る');
      expect(kept).toBeEmptyDOMElement();
      expect(kept).toHaveStyle({ minHeight: '36px' });
    });

    it('別の部品を選んでも開いたままで、その部品の登場の仕方が選ばれて見える。出た後の動きの見本は開かない（R7）', async () => {
      const text: ImageTrackingPart = { type: 'text', text: 'あ', color: '#000000', ...at };
      const initial = withParts(text, { ...text, text: 'い', appear: 'pop' });
      const { rerender } = render(<Harness initial={initial} selection={part0} />);
      await userEvent.click(toggleOf('data-entrance'));
      const pressed = () => samples().getByRole('button', { pressed: true }).textContent;
      expect(pressed()).toBe('ふわっと出る');
      rerender(<Harness initial={initial} selection={{ kind: 'part', index: 1 }} />);
      expect(pressed()).toBe('飛び出す');
      expect(screen.queryByRole('list', { name: '出た後の動きの見本' })).toBeNull();
    });

    it('「起き上がる」のまま傾きを変えると、案内がその場で入れ替わる（R6）', async () => {
      const spec: ImageTrackingPart = { type: 'text', text: 'あ', color: '#000000', ...at };
      render(
        <Harness initial={withParts({ ...spec, tilt: 0, appear: 'stand' })} selection={part0} />,
      );
      expect(screen.getByText(FLAT)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('傾き（0 = 寝かせる・90 = 立てる）'), {
        target: { value: '1' },
      });
      expect(screen.getByText(PLAY)).toBeInTheDocument();
      expect(screen.queryByText(FLAT)).toBeNull();
    });

    it.each<[string, ImageTrackingPart, string]>([
      ['傾き 0 の文字', { type: 'text', text: 'あ', color: '#000000', ...at, tilt: 0 }, FLAT],
      ['傾き 0 の画像', { type: 'image', file: 'image-2.png', ...at, tilt: 0 }, FLAT],
      [
        '傾き 0 のスライド',
        { type: 'slides', files: ['image-2.png', 'image-4.png'], ...at, tilt: 0 },
        FLAT,
      ],
      [
        '傾き 0 の、画像に重ねない動画',
        { type: 'video', file: 'video-1.mp4', fitImage: false, loop: true, ...at, tilt: 0 },
        FLAT,
      ],
      ['傾き 1 の文字', { type: 'text', text: 'あ', color: '#000000', ...at, tilt: 1 }, PLAY],
      [
        '傾き 0 の 3D の形',
        { type: 'shape', shape: 'box', color: '#FF0000', spin: false, ...at, tilt: 0 },
        PLAY,
      ],
      [
        '画像に重ねる動画',
        { type: 'video', file: 'video-1.mp4', fitImage: true, loop: true, ...at },
        FLAT,
      ],
      [
        '画像に重ねない動画',
        { type: 'video', file: 'video-1.mp4', fitImage: false, loop: true, ...at },
        PLAY,
      ],
    ])('「起き上がる」の見え方の案内: %s（R6）', async (_, spec, note) => {
      render(<Harness initial={withParts({ ...spec, appear: 'stand' })} selection={part0} />);
      expect([PLAY, FLAT].filter((text) => screen.queryByText(text) !== null)).toEqual([note]);
      await userEvent.selectOptions(screen.getByLabelText('登場の仕方'), 'ふわっと出る');
      expect(screen.getByText(PLAY)).toBeInTheDocument();
    });
  });

  it('動きを付けられない部品には、見本のボタンも出さない（editor-motion-picker.md の R1）', () => {
    const others: ImageTrackingPart[] = [
      { type: 'video', file: 'video-1.mp4', fitImage: true, loop: true, ...at },
      { type: 'slides', files: ['image-2.png', 'image-4.png'], ...at },
    ];
    for (const spec of others) {
      const { unmount } = render(<Harness initial={withParts(spec)} selection={part0} />);
      expect(screen.queryByLabelText('出た後の動き')).toBeNull();
      const toggles = screen.getAllByRole('button', { name: '見本から選ぶ' });
      expect(toggles.filter((b) => b.querySelector('[data-motion]'))).toEqual([]);
      unmount();
    }
  });

  it('機能: 手に取って見るを選べ、編集画面では動かないことを添える（part-pick-up.md の R10）', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'features' }} />);
    const check = screen.getByRole('checkbox', { name: '手に取って見る' });
    const note =
      '編集画面では動きません。書き出したページで物や写真を押すと、手元に来て、なぞって回せます';
    expect(check).not.toBeChecked();
    expect(screen.queryByText(note)).toBeNull();
    await userEvent.click(check);
    expect(latest).toEqual({ ...itConfig, features: { ...itConfig.features, pickUp: true } });
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(check);
    expect(latest).toEqual({ ...itConfig, features: { ...itConfig.features, pickUp: false } });
    expect(screen.queryByText(note)).toBeNull();
  });

  it('機能: 押したときの音を選べ、「なし」にすると音のボタンも出さない（image-tracking-tap-sound.md の R8）', async () => {
    const text = { type: 'text', text: 'あ', color: '#000000', ...at } as const;
    const quiet = withParts(text);
    render(<Harness initial={quiet} selection={{ kind: 'section', section: 'features' }} />);
    const field = screen.getByLabelText('押したときの音');
    expect(field).toHaveValue('none');
    expect(field).not.toHaveAccessibleDescription();
    const note = screen.getByText('編集画面では鳴りません。書き出したページで画面を押すと鳴ります');
    expect(note.className).toContain('reserved');
    await userEvent.selectOptions(field, '太鼓');
    expect(latest.features.tapSound).toBe('drum');
    expect(note.className).not.toContain('reserved');
    const samples = screen.getByRole('list', { name: '押したときの音の見本', hidden: true });
    expect(within(samples).getAllByRole('button', { name: /聞く/, hidden: true })).toHaveLength(7);
    await userEvent.selectOptions(field, 'なし');
    expect(latest.features.tapSound).toBe('none');
    expect(latest.ui.sound).toBe('none');
  });

  it('機能: 環境音を選べ、「なし」にすると音のボタンも出さない（image-tracking-ambient-sound.md の R8）', async () => {
    const text = { type: 'text', text: 'あ', color: '#000000', ...at } as const;
    render(
      <Harness initial={withParts(text)} selection={{ kind: 'section', section: 'features' }} />,
    );
    const field = screen.getByLabelText('環境音');
    expect(field).toHaveValue('none');
    const note = screen.getByText(
      '編集画面では鳴りません。書き出したページで、画像が見えている間に流れます',
    );
    expect(note.parentElement?.className).toContain('reserved');
    await userEvent.selectOptions(field, '小鳥');
    expect(latest.features.ambientSound).toBe('birds');
    expect(note.parentElement?.className).not.toContain('reserved');
    expect(
      screen.getByText('音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです'),
    ).toBeInTheDocument();
    const samples = screen.getByRole('list', { name: '環境音の見本', hidden: true });
    expect(within(samples).getAllByRole('button', { name: /聞く/, hidden: true })).toHaveLength(13);
    await userEvent.selectOptions(field, 'なし');
    expect(latest.features.ambientSound).toBe('none');
    expect(latest.ui.sound).toBe('none');
  });

  it('機能: 見つけたときの光を選べる（image-tracking-found-light.md の R7）', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'features' }} />);
    const field = screen.getByLabelText('見つけたときの光');
    expect(field).toHaveValue('none');
    expect(within(field).getAllByRole('option')).toHaveLength(4);
    const fireworks = screen.getByLabelText('花火');
    expect(field.compareDocumentPosition(fireworks)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      screen.getByText(
        '光の後に、中身が出ます。中央の「再生」で確かめられます。色は開始ボタンの色です',
      ),
    ).toBeInTheDocument();
    for (const [label, value] of [
      ['縁を走る光', 'frame'],
      ['横切る光', 'sweep'],
      ['広がる輪', 'ripple'],
      ['なし', 'none'],
    ] as const) {
      await userEvent.selectOptions(field, label);
      expect(latest.features.foundLight).toBe(value);
    }
  });

  it('機能: 見つけたときの光を、動く見本からも選べる（editor-found-light-picker.md の R1〜R5）', async () => {
    const onChange = vi.fn();
    const inspector = (config: ImageTrackingConfig) => (
      <FoldProvider>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={[]}
          selection={{ kind: 'section', section: 'features' }}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </FoldProvider>
    );
    const { rerender } = render(inspector(itConfig));
    const lightOf = (el: Element) => el.querySelector('[data-light]')?.getAttribute('data-light');
    const toggle = toggleOf('data-light');
    expect(lightOf(toggle)).toBe('none');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveTextContent('見本を閉じる');
    const list = screen.getByRole('list', { name: '見つけたときの光の見本' });
    const samples = () =>
      within(list)
        .getAllByRole('button')
        .map((b) => [b.textContent, lightOf(b), b.getAttribute('aria-pressed')]);
    expect(samples()).toEqual([
      ['なし', 'none', 'true'],
      ['縁を走る光', 'frame', 'false'],
      ['横切る光', 'sweep', 'false'],
      ['広がる輪', 'ripple', 'false'],
    ]);
    const example = screen.getByText('濃い四角が、かざす画像です。見本の色と中身の印は例です');
    expect(example.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const note = screen.getByText(/^光の後に、中身が出ます。/);
    expect(list.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // 書いていない設定を「なし」と書き直さない
    await userEvent.click(within(list).getByRole('button', { name: 'なし' }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(within(list).getByRole('button', { name: '広がる輪' }));
    const ripple: ImageTrackingConfig = {
      ...itConfig,
      features: { ...itConfig.features, foundLight: 'ripple' },
    };
    expect(onChange).toHaveBeenCalledExactlyOnceWith(ripple, true);
    const content = toggle.querySelector('.lucide-gift');
    expect(content).not.toBeNull();
    rerender(inspector(ripple));
    // 使い回すと、中身の動きだけが前の続きから始まり、光とずれる
    expect(content?.isConnected).toBe(false);
    expect(screen.getByLabelText('見つけたときの光')).toHaveValue('ripple');
    expect(lightOf(toggle)).toBe('ripple');
    expect(samples().map(([, , pressed]) => pressed)).toEqual(['false', 'false', 'false', 'true']);
    await userEvent.click(toggle);
    expect(screen.queryByRole('list', { name: '見つけたときの光の見本' })).toBeNull();
  });

  it('機能: タップの演出の種類と色（1〜3 色）を直せる', async () => {
    render(<Harness initial={itConfig} selection={{ kind: 'section', section: 'features' }} />);
    const tap = screen.getByLabelText('タップの演出');
    expect(tap).toHaveValue('none');
    await userEvent.selectOptions(tap, '紙吹雪');
    expect(latest.features.tap).toEqual({
      type: 'confetti',
      colors: ['#FF4A53', '#4A8FFF', '#FFD23F'],
    });
    expect(screen.getByRole('button', { name: 'タップの色を足す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'タップの色 2 を消す' }));
    await userEvent.click(screen.getByRole('button', { name: 'タップの色 2 を消す' }));
    expect(latest.features.tap).toEqual({ type: 'confetti', colors: ['#FF4A53'] });
    expect(screen.getByRole('button', { name: 'タップの色 1 を消す' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('タップの色 1'), { target: { value: '#GG' } });
    expect(screen.getByLabelText('タップの色 1')).toHaveAttribute('aria-invalid', 'true');
    // 打っている途中の色は写さず、種類の既定の色を足す
    await userEvent.click(screen.getByRole('button', { name: 'タップの色を足す' }));
    expect(latest.features.tap).toEqual({ type: 'confetti', colors: ['#GG', '#FF4A53'] });
    fireEvent.change(screen.getByLabelText('タップの色 1'), { target: { value: '#00FF00' } });
    await userEvent.click(screen.getByRole('button', { name: 'タップの色を足す' }));
    expect(latest.features.tap).toEqual({
      type: 'confetti',
      colors: ['#00FF00', '#FF4A53', '#FF4A53'],
    });
    await userEvent.selectOptions(tap, 'きらめき');
    expect(latest.features.tap).toEqual({ type: 'sparkle', colors: ['#FFF4C2', '#9FE7FF'] });
    await userEvent.selectOptions(tap, 'ハート');
    expect(latest.features.tap).toEqual({ type: 'hearts', colors: ['#FF5C8A', '#FF9EBB'] });
    await userEvent.selectOptions(tap, '星');
    expect(latest.features.tap).toEqual({ type: 'stars', colors: ['#FFC21A', '#FF8A3D'] });
    await userEvent.selectOptions(tap, '出さない');
    expect(latest.features.tap).toEqual({ type: 'none' });
  });

  it('機能: 周囲の演出を、見本の絵からも選べる。色の欄は見本の下に出て、消えても高さを残す（editor-ambient-picker.md の R1〜R4）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
    const onChange = vi.fn();
    const inspector = (config: ImageTrackingConfig) => (
      <FoldProvider>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={[]}
          selection={{ kind: 'section', section: 'features' }}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </FoldProvider>
    );
    const { rerender } = render(inspector(itConfig));
    const picker = screen.getByLabelText('周囲の演出').closest('[data-picker]') as HTMLElement;
    await userEvent.click(within(picker).getByRole('button', { name: '見本から選ぶ' }));
    const list = screen.getByRole('list', { name: '周囲の演出の見本' });
    await userEvent.click(within(list).getByRole('button', { name: 'ハート' }));
    const hearts: ImageTrackingConfig = {
      ...itConfig,
      features: {
        ...itConfig.features,
        ambient: { type: 'hearts', colors: ['#FF5C8A', '#FF9EBB'], amount: 'normal' },
      },
    };
    expect(onChange).toHaveBeenCalledExactlyOnceWith(hearts, true);
    rerender(inspector(hearts));
    const color = screen.getByLabelText('色 1');
    expect(list.compareDocumentPosition(color)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const kept = color.closest('[style*="min-height"]');
    expect(kept).toHaveStyle({ minHeight: '200px' });
    rerender(inspector(itConfig));
    expect(screen.queryByLabelText('色 1')).toBeNull();
    expect(kept).toBeInTheDocument();
    expect(kept).toHaveStyle({ minHeight: '200px' });
  });

  it('機能: タップの演出を、上から降る見本からも選べる。色の欄は見本の下に出て、消えても高さを残す（editor-tap-picker.md の R1〜R4・R6）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200);
    const onChange = vi.fn();
    const inspector = (config: ImageTrackingConfig) => (
      <FoldProvider>
        <PartsInspector
          config={config}
          uploads={uploads}
          media={media}
          errors={[]}
          selection={{ kind: 'section', section: 'features' }}
          onChange={onChange}
          onUpload={vi.fn()}
          onUploadMedia={vi.fn()}
          onCutOut={vi.fn()}
        />
      </FoldProvider>
    );
    const { rerender } = render(inspector(itConfig));
    await userEvent.click(toggleOf('class~="tapFall"'));
    const list = screen.getByRole('list', { name: 'タップの演出の見本' });
    expect(
      within(list)
        .getAllByRole('button')
        .map((b) => [b.textContent, b.getAttribute('aria-pressed')]),
    ).toEqual([
      ['出さない', 'true'],
      ['紙吹雪', 'false'],
      ['きらめき', 'false'],
      ['ハート', 'false'],
      ['星', 'false'],
    ]);
    expect(list.querySelectorAll('.tapFall')).toHaveLength(5);
    await userEvent.click(within(list).getByRole('button', { name: 'ハート' }));
    const hearts: ImageTrackingConfig = {
      ...itConfig,
      features: { ...itConfig.features, tap: { type: 'hearts', colors: ['#FF5C8A', '#FF9EBB'] } },
    };
    expect(onChange).toHaveBeenCalledExactlyOnceWith(hearts, true);
    rerender(inspector(hearts));
    const color = screen.getByLabelText('タップの色 1');
    expect(list.compareDocumentPosition(color)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const kept = color.closest('[style*="min-height"]');
    expect(kept).toHaveStyle({ minHeight: '200px' });
    const note = screen.getByText(
      '「再生」を押すと 1 回降ります。書き出したページでは、画像が見えている間に画面を押すと降ります',
    );
    expect(list.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // いまの演出を押しても、直した色を既定に戻さない
    rerender(
      inspector({
        ...hearts,
        features: { ...hearts.features, tap: { type: 'hearts', colors: ['#00FF00'] } },
      }),
    );
    await userEvent.click(within(list).getByRole('button', { name: 'ハート' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    rerender(inspector(itConfig));
    expect(kept).toBeEmptyDOMElement();
    expect(kept).toHaveStyle({ minHeight: '200px' });
  });

  it('ナレーション: くり返さない動画があれば「動画が終わってから流す」を付けられる', async () => {
    render(
      <Harness
        initial={withParts(
          { type: 'video', file: 'video-1.mp4', fitImage: true, loop: false, ...at },
          { type: 'narration', file: 'audio-1.mp3', ...at },
        )}
        selection={{ kind: 'part', index: 1 }}
      />,
    );
    await userEvent.click(screen.getByLabelText('動画が終わってから流す'));
    expect(part(1)).toMatchObject({ afterVideo: true });
  });

  it.each<[string, ImageTrackingPart, boolean]>([
    ['画像', { type: 'image', file: 'image-2.png', ...at }, true],
    [
      'キャラクター',
      { type: 'character', media: 'image', file: 'image-2.png', lines: ['やあ'], ...at },
      true,
    ],
    [
      '素材の無いキャラクター',
      { type: 'character', media: 'image', file: '', lines: ['やあ'], ...at },
      false,
    ],
    [
      '解説カード',
      {
        type: 'card',
        heading: '新発売',
        text: '',
        file: 'image-2.png',
        links: [],
        color: '#FFFFFF',
        textColor: '#14213D',
        ...at,
      },
      false,
    ],
    ['ページ送り', { type: 'slides', files: ['image-2.png', 'image-4.png'], ...at }, false],
  ])('image-cutout.md の R1・R2: %sの「背景を透明にする」', async (_, target, shown) => {
    const added = { file: 'image-4.png', width: 400, height: 400, bytes: 100 };
    const onCutOut = vi.fn(async () => added);
    render(<Harness initial={withParts(target)} selection={part0} onCutOut={onCutOut} />);
    const button = screen.queryByRole('button', { name: '背景を透明にする' });
    expect(button !== null).toBe(shown);
    if (button === null) return;
    await userEvent.click(button);
    expect(onCutOut).toHaveBeenCalledWith('image-2.png', false);
    expect(part()).toEqual({ ...target, file: 'image-4.png' });
  });
});
