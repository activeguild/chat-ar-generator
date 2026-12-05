import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import type { Ar360Config, LpBlock } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { BLOCK_NAMES, LpEditPanel } from './LpEditPanel';

let latest: Ar360Config = editConfig;

function Harness({
  initial = editConfig,
  uploads = editUploads,
  onUpload = vi.fn(),
  startSelected = null,
}: {
  initial?: Ar360Config;
  uploads?: UploadedImage[];
  onUpload?: (file: File) => Promise<UploadedImage>;
  startSelected?: number | null;
}) {
  const [config, setConfig] = useState(initial);
  const [selected, setSelected] = useState<number | null>(startSelected);
  latest = config;
  return (
    <LpEditPanel
      config={config}
      uploads={uploads}
      errors={draftErrors(config, uploads)}
      selected={selected}
      onSelect={setSelected}
      onChange={setConfig}
      onUpload={onUpload}
    />
  );
}

const withBlocks = (blocks: LpBlock[]): Ar360Config => ({
  ...editConfig,
  lp: { ...editConfig.lp, blocks },
});
const blockList = () =>
  within(screen.getByRole('group', { name: '部品' })).getAllByRole('listitem');
const names = () => blockList().map((li) => li.querySelector('button')?.textContent);

describe('LpEditPanel', () => {
  it('部品の一覧（文言があれば先頭を添える）と名前', () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'heading', text: '見出し', size: 'large' },
          { type: 'list', items: ['一', '二'] },
          { type: 'list', items: [] as unknown as string[] },
          { type: 'logo', file: 'image-2.png', alt: '' },
          { type: 'howTo' },
          { type: 'button', text: '始める' },
        ])}
      />,
    );
    expect(names()).toEqual([
      '見出し: 見出し',
      '箇条書き: 一',
      '箇条書き: ',
      'ロゴ: image-2.png',
      '操作説明',
      '開始ボタン: 始める',
    ]);
    expect(BLOCK_NAMES).toEqual({
      heading: '見出し',
      text: '文',
      list: '箇条書き',
      image: '画像',
      logo: 'ロゴ',
      button: '開始ボタン',
      howTo: '操作説明',
      spacer: '余白',
    });
  });

  it('部品を選んで文言を直す。誤りは欄の横に出る', async () => {
    render(<Harness />);
    const heading = screen.getByRole('button', { name: '見出し: 夜の森' });
    expect(heading).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('group', { name: '1 番目: 見出し' })).toBeNull();
    await userEvent.click(heading);
    expect(heading).toHaveAttribute('aria-pressed', 'true');
    const group = screen.getByRole('group', { name: '1 番目: 見出し' });
    const text = within(group).getByLabelText('文言（40 文字まで）');
    await userEvent.clear(text);
    expect(latest.lp.blocks[0]).toEqual({ type: 'heading', text: '', size: 'large' });
    expect(text).toHaveAccessibleDescription('1 文字以上にしてください');
    await userEvent.type(text, '星の森');
    expect(latest.lp.blocks[0]).toEqual({ type: 'heading', text: '星の森', size: 'large' });
    await userEvent.selectOptions(within(group).getByLabelText('大きさ'), 'small');
    expect(latest.lp.blocks[0]).toMatchObject({ size: 'small' });
  });

  it('部品ごとの項目（文・箇条書き・ボタン・画像・ロゴ・余白・操作説明）', async () => {
    const onUpload = vi.fn(async () => ({
      file: 'image-3.png',
      width: 10,
      height: 10,
      bytes: 1,
    }));
    render(
      <Harness
        onUpload={onUpload}
        initial={withBlocks([
          { type: 'text', text: '文' },
          { type: 'list', items: ['一'] },
          { type: 'image', file: 'image-2.png', width: 'medium', rounded: false, alt: '' },
          { type: 'logo', file: 'image-2.png', alt: '' },
          { type: 'spacer', size: 'medium' },
          { type: 'howTo' },
          { type: 'button', text: '始める' },
        ])}
      />,
    );
    const open = async (index: number) => {
      await userEvent.click(blockList()[index]?.querySelector('button') as HTMLElement);
      return screen.getByRole('group', {
        name: (name) => name.startsWith(`${index + 1} 番目`),
      });
    };
    let group = await open(0);
    fireEvent.change(within(group).getByLabelText('文言（300 文字まで）'), {
      target: { value: '長い\n文' },
    });
    expect(latest.lp.blocks[0]).toEqual({ type: 'text', text: '長い\n文' });

    group = await open(1);
    const items = within(group).getByLabelText('項目（1 行に 1 つ、6 つ・各 60 文字まで）');
    expect(items).toHaveValue('一');
    fireEvent.change(items, { target: { value: '一\n\n三' } });
    expect(latest.lp.blocks[1]).toEqual({ type: 'list', items: ['一', '', '三'] });
    expect(items).toHaveAccessibleDescription('1 文字以上にしてください');

    group = await open(2);
    await userEvent.selectOptions(within(group).getByLabelText('幅'), 'full');
    await userEvent.click(within(group).getByRole('checkbox', { name: '角を丸める' }));
    await userEvent.type(within(group).getByLabelText('代わりの文（60 文字まで）'), '森');
    await userEvent.upload(
      within(group).getByLabelText('画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.blocks[2]).toEqual({
        type: 'image',
        file: 'image-3.png',
        width: 'full',
        rounded: true,
        alt: '森',
      }),
    );
    await userEvent.selectOptions(within(group).getByLabelText('画像'), 'image-2.png');
    expect(latest.lp.blocks[2]).toMatchObject({ file: 'image-2.png' });

    group = await open(3);
    await userEvent.type(within(group).getByLabelText('代わりの文（60 文字まで）'), 'ロ');
    await userEvent.upload(
      within(group).getByLabelText('画像をアップロード'),
      new File(['x'], 'b.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.blocks[3]).toEqual({ type: 'logo', file: 'image-3.png', alt: 'ロ' }),
    );

    group = await open(4);
    await userEvent.selectOptions(within(group).getByLabelText('大きさ'), 'large');
    expect(latest.lp.blocks[4]).toEqual({ type: 'spacer', size: 'large' });

    group = await open(5);
    expect(group).toHaveTextContent('操作説明の文は、機能の設定から作られます');

    group = await open(6);
    const button = within(group).getByLabelText('文言（20 文字まで）');
    await userEvent.type(button, '！');
    expect(latest.lp.blocks[6]).toEqual({ type: 'button', text: '始める！' });
  });

  it('並べ替え（端は押せない）と削除（開始ボタンは消せない）。選択は動いた先・消した場所を追う', async () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: '1 番目を上へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3 番目を下へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3 番目を削除' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '1 番目を削除' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '1 番目を下へ' }));
    expect(names()).toEqual(['文: 本文', '見出し: 夜の森', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '2 番目: 見出し' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '2 番目を上へ' }));
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '1 番目: 見出し' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '2 番目を削除' }));
    expect(names()).toEqual(['見出し: 夜の森', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '2 番目: 開始ボタン' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '1 番目を削除' }));
    expect(names()).toEqual(['開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '1 番目: 開始ボタン' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 番目を下へ' })).toBeDisabled();
  });

  it('12 個のときは、使える画像が無い画像の部品でもアップロードの欄を出さず足せない', async () => {
    const twelve = withBlocks([
      ...Array(11).fill({ type: 'howTo' }),
      { type: 'button', text: '始める' },
    ] as LpBlock[]);
    render(<Harness initial={twelve} uploads={[editUploads[0] as UploadedImage]} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'logo');
    expect(screen.queryByLabelText('足す画像をアップロード')).toBeNull();
    expect(screen.getByRole('button', { name: '部品を足す' })).toBeDisabled();
  });

  it('最後の 1 つは消せない（開始ボタンでなくても）。開始ボタンが無ければ理由を出す', () => {
    render(<Harness initial={withBlocks([{ type: 'howTo' }])} />);
    expect(screen.getByRole('button', { name: '1 番目を削除' })).toBeDisabled();
    expect(
      screen.getByText('開始ボタン（type "button"）はちょうど 1 つ置いてください'),
    ).toHaveClass('error');
  });

  it('部品を足す: 開始ボタンの前に入り、足した部品を選ぶ。12 個なら押せない', async () => {
    render(<Harness />);
    const kind = screen.getByLabelText('足す部品');
    expect([...kind.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '見出し',
      '文',
      '箇条書き',
      '画像',
      'ロゴ',
      '操作説明',
      '余白',
    ]);
    expect(kind).toHaveValue('text');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '文: 文', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '3 番目: 文' })).toBeInTheDocument();
    await userEvent.selectOptions(kind, 'image');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(latest.lp.blocks[3]).toEqual({
      type: 'image',
      file: 'image-2.png',
      width: 'medium',
      rounded: false,
      alt: '',
    });
    for (let i = 0; i < 7; i += 1) {
      await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    }
    expect(latest.lp.blocks).toHaveLength(12);
    expect(screen.getByRole('button', { name: '部品を足す' })).toBeDisabled();
  });

  it('LP に使える画像が無いときは、画像・ロゴの部品はアップロードしてから足す', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-3.png', width: 9, height: 9, bytes: 1 }));
    const big = [editUploads[0] as UploadedImage];
    render(<Harness uploads={big} onUpload={onUpload} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'logo');
    expect(screen.queryByRole('button', { name: '部品を足す' })).toBeNull();
    await userEvent.upload(
      screen.getByLabelText('足す画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.blocks[2]).toEqual({ type: 'logo', file: 'image-3.png', alt: '' }),
    );
    expect(screen.getByRole('group', { name: '3 番目: ロゴ' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'image');
    await userEvent.upload(
      screen.getByLabelText('足す画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.blocks[3]).toEqual({
        type: 'image',
        file: 'image-3.png',
        width: 'medium',
        rounded: false,
        alt: '',
      }),
    );
  });

  it('全体の見た目: 揃え・縦の位置・色・書体・ボタンの角', async () => {
    render(<Harness />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    await userEvent.selectOptions(within(look).getByLabelText('揃え'), 'left');
    await userEvent.selectOptions(within(look).getByLabelText('縦の位置'), 'bottom');
    await userEvent.selectOptions(within(look).getByLabelText('書体'), 'mincho');
    await userEvent.selectOptions(within(look).getByLabelText('ボタンの角'), 'pill');
    fireEvent.change(within(look).getByLabelText('文字の色'), { target: { value: '#111111' } });
    fireEvent.change(within(look).getByLabelText('ボタンの色'), { target: { value: '#FF8800' } });
    fireEvent.change(within(look).getByLabelText('ボタンの文字の色'), {
      target: { value: 'red' },
    });
    expect(latest.lp).toMatchObject({
      align: 'left',
      verticalPosition: 'bottom',
      font: 'mincho',
      buttonRadius: 'pill',
      textColor: '#111111',
      buttonColor: '#FF8800',
      buttonTextColor: 'red',
    });
    expect(within(look).getByLabelText('ボタンの文字の色')).toHaveAccessibleDescription(
      '#RRGGBB の形にしてください',
    );
    expect(
      [...within(look).getByLabelText('揃え').querySelectorAll('option')].map((o) => o.textContent),
    ).toEqual(['左揃え', '中央揃え']);
    expect(
      [...within(look).getByLabelText('縦の位置').querySelectorAll('option')].map(
        (o) => o.textContent,
      ),
    ).toEqual(['上', '中央', '下']);
    expect(
      [...within(look).getByLabelText('書体').querySelectorAll('option')].map((o) => o.textContent),
    ).toEqual(['ゴシック', '明朝', '丸ゴシック']);
    expect(
      [...within(look).getByLabelText('ボタンの角').querySelectorAll('option')].map(
        (o) => o.textContent,
      ),
    ).toEqual(['角', '少し丸い', '丸い']);
  });

  it('背景: 単色・グラデーション・ぼかし・画像を切り替えて、それぞれの項目を直す', async () => {
    render(<Harness />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    const kind = within(look).getByLabelText('背景');
    expect([...kind.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '単色',
      'グラデーション',
      '360 度背景をぼかす',
      '画像',
    ]);
    fireEvent.change(within(look).getByLabelText('背景の色'), { target: { value: '#000000' } });
    expect(latest.lp.background).toEqual({ type: 'solid', color: '#000000' });
    await userEvent.selectOptions(kind, 'gradient');
    fireEvent.change(within(look).getByLabelText('上の色'), { target: { value: '#111111' } });
    fireEvent.change(within(look).getByLabelText('下の色'), { target: { value: '#222222' } });
    expect(latest.lp.background).toEqual({ type: 'gradient', from: '#111111', to: '#222222' });
    await userEvent.selectOptions(kind, 'blurredPanorama');
    expect(latest.lp.background).toEqual({ type: 'blurredPanorama' });
    expect(within(look).queryByLabelText('背景の色')).toBeNull();
    await userEvent.selectOptions(kind, 'image');
    expect(latest.lp.background).toEqual({ type: 'image', file: 'image-2.png', dim: 0.3 });
    await userEvent.selectOptions(within(look).getByLabelText('背景の画像'), 'image-2.png');
    fireEvent.change(within(look).getByLabelText('暗さ（0〜0.8）'), { target: { value: '0.9' } });
    expect(latest.lp.background).toEqual({ type: 'image', file: 'image-2.png', dim: 0.9 });
    expect(within(look).getByLabelText('暗さ（0〜0.8）')).toHaveAccessibleDescription(
      '0.8 以下にしてください',
    );
  });

  it('LP に使える画像が無ければ、画像の背景はアップロードしてから切り替わる', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-3.png', width: 9, height: 9, bytes: 1 }));
    render(<Harness uploads={[editUploads[0] as UploadedImage]} onUpload={onUpload} />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    const kind = within(look).getByLabelText('背景');
    await userEvent.selectOptions(kind, 'image');
    expect(kind).toHaveValue('image');
    expect(latest.lp.background).toEqual({ type: 'solid', color: '#FBF7EF' });
    // やめて別の種類を選べば、アップロードの欄は消える
    await userEvent.selectOptions(kind, 'solid');
    expect(within(look).queryByLabelText('背景の画像')).toBeNull();
    await userEvent.selectOptions(kind, 'image');
    await userEvent.upload(
      within(look).getByLabelText('背景の画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.background).toEqual({ type: 'image', file: 'image-3.png', dim: 0.3 }),
    );
    expect(within(look).getAllByLabelText('背景の画像')).toHaveLength(1);
  });

  it('選んでいる番号の部品が無ければ項目を出さない', () => {
    render(<Harness startSelected={9} />);
    expect(screen.queryByRole('group', { name: /番目/ })).toBeNull();
  });
});
