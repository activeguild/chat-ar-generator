import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { iconOf, looks } from '../../../test/iconOf';
import type { ArConfig } from '../../lib/ar/config';
import type { LpBlock } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { LpInspector } from '../LpInspector/LpInspector';
import { BLOCK_NAMES, blockSummary, LpLayers } from './LpLayers';

let latest: ArConfig = editConfig;
let latestSelected: number | null = null;

function Harness({
  initial = editConfig,
  uploads = editUploads,
  onUpload = vi.fn(),
  startSelected = null,
}: {
  initial?: ArConfig;
  uploads?: UploadedImage[];
  onUpload?: (file: File) => Promise<UploadedImage>;
  startSelected?: number | null;
}) {
  const [config, setConfig] = useState<ArConfig>(initial);
  const [selected, setSelected] = useState<number | null>(startSelected);
  latest = config;
  latestSelected = selected;
  const errors = draftErrors(config, uploads, []);
  return (
    <FoldProvider>
      <LpLayers
        config={config}
        uploads={uploads}
        errors={errors}
        selected={selected}
        onSelect={setSelected}
        onChange={setConfig}
        onUpload={onUpload}
      />
      <LpInspector
        projectId="p1"
        config={config}
        uploads={uploads}
        errors={errors}
        selected={selected}
        onChange={setConfig}
        onUpload={onUpload}
        onCutOut={vi.fn()}
      />
    </FoldProvider>
  );
}

const withBlocks = (blocks: LpBlock[]): ArConfig => ({
  ...editConfig,
  lp: { ...editConfig.lp, blocks },
});
// 右の設定の見本の欄にも、同じ名前のボタンがある
const partSamples = () =>
  within(screen.getByLabelText('足す部品').closest('[data-picker]') as HTMLElement);
const blockList = () =>
  within(
    within(screen.getByRole('navigation', { name: '部品の一覧' })).getAllByRole(
      'list',
    )[1] as HTMLElement,
  ).getAllByRole('listitem');
// jsdom には DragEvent が無く、fireEvent の clientY が捨てられるので、作ったイベントに足す
const dragOver = (el: HTMLElement, clientY: number) => {
  const event = createEvent.dragOver(el);
  Object.defineProperty(event, 'clientY', { value: clientY });
  fireEvent(el, event);
};
const names = () => blockList().map((li) => li.querySelector('button')?.textContent);

describe('LpLayers', () => {
  it('並べ替え・削除・複製はアイコンだけで、重ねると名前が出る。足すは文字も出す', () => {
    render(<Harness startSelected={0} />);
    const row = blockList()[0] as HTMLElement;
    expect(within(row).getAllByRole('button').slice(1).map(looks)).toEqual([
      ['1 番目を上へ', '1 番目を上へ', '', 'arrow-up'],
      ['1 番目を下へ', '1 番目を下へ', '', 'arrow-down'],
      ['選んだ部品を複製', '選んだ部品を複製（Ctrl+D / ⌘D）', '', 'copy'],
      ['1 番目を削除', '1 番目を削除（Delete）', '', 'trash'],
    ]);
    // 選んでいない行には、名前のほかにボタンが無い
    expect(within(blockList()[1] as HTMLElement).getAllByRole('button')).toHaveLength(1);
    expect(iconOf(screen.getByRole('button', { name: 'ページ全体' }))).toBe('panels-top-left');
    expect(within(row).getByTitle('ドラッグして並べ替え')).toHaveTextContent('');
    const add = screen.getByRole('button', { name: '部品を足す' });
    expect(add).toHaveTextContent('部品を足す');
    expect(iconOf(add)).toBe('plus');
  });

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
      note: '注意書き',
      divider: '区切り線',
      share: '共有ボタン',
      faq: 'よくある質問',
      overview: '開催概要',
      steps: '流れ',
      photos: '写真の並び',
      countdown: 'カウントダウン',
      callout: 'お知らせの枠',
      lineup: '紹介の一覧',
      stats: '数字',
      compare: '見比べる写真',
      voices: 'お客様の声',
      logos: 'ロゴの並び',
      schedule: '予定表',
    });
  });

  it('並べ替え（端は押せない）と削除（開始ボタンは消せない）。選択は動いた先・消した場所を追う', async () => {
    render(<Harness />);
    expect(screen.queryByRole('button', { name: /番目を/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '開始ボタン: 始める' }));
    expect(screen.getByRole('button', { name: '3 番目を下へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3 番目を削除' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(screen.getByRole('button', { name: '1 番目を上へ' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '1 番目を削除' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: '1 番目を下へ' }));
    expect(names()).toEqual(['文: 本文', '見出し: 夜の森', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '2 番目: 見出し' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '2 番目を上へ' }));
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '1 番目: 見出し' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '文: 本文' }));
    await userEvent.click(screen.getByRole('button', { name: '2 番目を削除' }));
    expect(names()).toEqual(['見出し: 夜の森', '開始ボタン: 始める']);
    expect(screen.getByRole('group', { name: '2 番目: 開始ボタン' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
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
    await userEvent.click(partSamples().getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: '流れ' }));
    expect(screen.getByLabelText('足す部品')).toHaveValue('steps');
    expect(screen.getByRole('button', { name: '部品を足す' })).toBeDisabled();
  });

  it('最後の 1 つは消せない（開始ボタンでなくても）。開始ボタンが無ければ理由を出す', () => {
    render(<Harness initial={withBlocks([{ type: 'howTo' }])} startSelected={0} />);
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
      '注意書き',
      '区切り線',
      '共有ボタン',
      'よくある質問',
      '開催概要',
      '流れ',
      '写真の並び',
      'カウントダウン',
      'お知らせの枠',
      '紹介の一覧',
      '数字',
      '見比べる写真',
      'お客様の声',
      'ロゴの並び',
      '予定表',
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

  it('注意書きを足すと、一覧に文言の先頭つきで出る（決定 190）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'note');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual([
      '見出し: 夜の森',
      '文: 本文',
      '注意書き: 注意書き',
      '開始ボタン: 始める',
    ]);
    expect(latest.lp.blocks[2]).toEqual({ type: 'note', text: '注意書き' });
  });

  it('区切り線を足すと、開始ボタンの前に名前だけで出る（決定 207）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'divider');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '区切り線', '開始ボタン: 始める']);
    expect(latest.lp.blocks[2]).toEqual({ type: 'divider' });
  });

  it('よくある質問を足すと、開始ボタンの前に出て、一覧に最初の質問を添える（lp-faq.md の R4）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'faq');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(
      screen.getByRole('button', { name: 'よくある質問: アプリは必要ですか？' }),
    ).toHaveAttribute('aria-pressed', 'true');
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('faq')).toBe(types.indexOf('button') - 1);
  });

  it('開催概要を足すと、開始ボタンの前に出て、一覧に最初の項目を添える（lp-overview.md の R4）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'overview');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '開催概要: 項目' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('overview')).toBe(types.indexOf('button') - 1);
  });

  it('お知らせの枠を足すと、開始ボタンの前に出て、一覧に見出しを添える（lp-callout.md の R5）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'callout');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: 'お知らせの枠: お知らせ' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('callout')).toBe(types.indexOf('button') - 1);
  });

  it('流れを足すと、開始ボタンの前に出て、一覧に最初の見出しを添える（lp-steps.md の R4）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'steps');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '流れ: 手順' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('steps')).toBe(types.indexOf('button') - 1);
  });

  it('紹介の一覧は、画像が 1 枚も無くても足せる。一覧には 1 つ目の名前を添える（lp-lineup.md の R4）', async () => {
    render(<Harness uploads={[]} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'lineup');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '紹介の一覧: 名前' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('lineup')).toBe(types.indexOf('button') - 1);
  });

  it('数字は、開始ボタンの前に足され、一覧には 1 つ目の数字を添える（lp-stats.md の R3）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'stats');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '数字: 0' })).toHaveAttribute('aria-pressed', 'true');
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('stats')).toBe(types.indexOf('button') - 1);
  });

  it('見比べる写真を足すと、開始ボタンの前に出て、一覧に 2 つの名前を添える（lp-compare.md の R5）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'compare');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '見比べる写真: 前・後' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('compare')).toBe(types.indexOf('button') - 1);
  });

  it('見比べる写真の名前が片方だけならそれを、どちらも無ければ部品の名前だけを出す（lp-compare.md の R5）', () => {
    const block = {
      type: 'compare',
      before: 'image-1.jpg',
      beforeLabel: ' ',
      after: 'image-2.png',
      afterLabel: '今',
      shape: 'wide',
      caption: '',
    } as const;
    expect(blockSummary(block)).toBe('見比べる写真: 今');
    expect(blockSummary({ ...block, afterLabel: '' })).toBe('見比べる写真');
  });

  it('LP に使える画像が無いとき、見比べる写真はアップロードした画像を 2 回置いて始める（lp-compare.md の R5）', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-3.png', width: 9, height: 9, bytes: 1 }));
    render(<Harness uploads={[editUploads[0] as UploadedImage]} onUpload={onUpload} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'compare');
    await userEvent.upload(
      screen.getByLabelText('足す画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.lp.blocks[2]).toMatchObject({
        type: 'compare',
        before: 'image-3.png',
        after: 'image-3.png',
      }),
    );
  });

  it('予定表は、開始ボタンの前に足され、一覧には 1 つ目の名前を添える（lp-schedule.md の R3）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'schedule');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '予定表: 予定' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('schedule')).toBe(types.indexOf('button') - 1);
  });

  it('お客様の声は、開始ボタンの前に足され、一覧には 1 つ目の感想を添える（lp-voices.md の R3）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'voices');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: 'お客様の声: 感想' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('voices')).toBe(types.indexOf('button') - 1);
  });

  it('ロゴの並びは、開始ボタンの前に足され、一覧には見出しを添える。空なら個数を添える（lp-logos.md の R5）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'logos');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: 'ロゴの並び: 協賛' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const made = latest.lp.blocks.find((b) => b.type === 'logos') as LpBlock;
    expect(latest.lp.blocks.indexOf(made)).toBe(
      latest.lp.blocks.findIndex((b) => b.type === 'button') - 1,
    );
    expect(blockSummary({ ...made, title: ' ' } as LpBlock)).toBe('ロゴの並び: 2 個');
  });

  it('LP に使える画像が無いとき、ロゴの並びはアップロードした画像を 2 回置いて始める（lp-logos.md の R5）', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-3.png', width: 9, height: 9, bytes: 1 }));
    render(<Harness uploads={[editUploads[0] as UploadedImage]} onUpload={onUpload} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'logos');
    await userEvent.upload(
      screen.getByLabelText('足す画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    const logo = { file: 'image-3.png', name: '' };
    await vi.waitFor(() =>
      expect(latest.lp.blocks[2]).toEqual({
        type: 'logos',
        title: '協賛',
        logos: [logo, logo],
        plate: true,
      }),
    );
  });

  it('写真の並びを足すと、開始ボタンの前に出て、一覧に枚数を添える（lp-photos.md の R4）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'photos');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(screen.getByRole('button', { name: '写真の並び: 2 枚' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const types = latest.lp.blocks.map((b) => b.type);
    expect(types.indexOf('photos')).toBe(types.indexOf('button') - 1);
  });

  it('LP に使える画像が無いとき、写真の並びはアップロードした画像を 2 回置いて始める（lp-photos.md の R4）', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-3.png', width: 9, height: 9, bytes: 1 }));
    render(<Harness uploads={[editUploads[0] as UploadedImage]} onUpload={onUpload} />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'photos');
    await userEvent.upload(
      screen.getByLabelText('足す画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    const photo = { file: 'image-3.png', caption: '' };
    await vi.waitFor(() =>
      expect(latest.lp.blocks[2]).toEqual({ type: 'photos', photos: [photo, photo] }),
    );
  });

  it('共有ボタンを足すと、開始ボタンの前に仮の文言つきで出る（lp-share-button.md の R5）', async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'share');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual([
      '見出し: 夜の森',
      '文: 本文',
      '共有ボタン: 友だちに教える',
      '開始ボタン: 始める',
    ]);
    expect(latest.lp.blocks[2]).toEqual({ type: 'share', text: '友だちに教える' });
  });

  it('カウントダウンを足すと、開始ボタンの前に 1 週間後の日時で出る（lp-countdown.md の R5）', async () => {
    render(<Harness />);
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T16:00:00Z'));
    await userEvent.selectOptions(screen.getByLabelText('足す部品'), 'countdown');
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual([
      '見出し: 夜の森',
      '文: 本文',
      'カウントダウン: 開催まで',
      '開始ボタン: 始める',
    ]);
    expect(latest.lp.blocks[2]).toEqual({
      type: 'countdown',
      label: '開催まで',
      at: '2027-01-01T10:00',
      done: '開催中です',
    });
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

  it('「ページ全体」で選択を外す（右に全体の見た目が出る）', async () => {
    render(<Harness startSelected={0} />);
    const whole = screen.getByRole('button', { name: 'ページ全体' });
    expect(whole).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('group', { name: '全体の見た目' })).toBeNull();
    await userEvent.click(whole);
    expect(whole).toHaveAttribute('aria-pressed', 'true');
    expect(latestSelected).toBeNull();
    expect(screen.getByRole('group', { name: '全体の見た目' })).toBeInTheDocument();
  });

  it('一覧でドラッグして並べ替える（落とす場所に線が出る）。動かした部品を選ぶ', () => {
    render(<Harness />);
    const rows = blockList();
    const box = { top: 100, height: 40 } as DOMRect;
    for (const row of rows) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    const setData = vi.fn();
    const transfer = { setData, effectAllowed: 'none' };
    fireEvent.dragStart(rows[0] as HTMLElement, { dataTransfer: transfer });
    expect(setData).toHaveBeenCalledWith('text/plain', '0');
    expect(transfer.effectAllowed).toBe('move');
    // 3 番目（開始ボタン）の下半分 = 末尾
    dragOver(rows[2] as HTMLElement, 130);
    expect(rows[2]).toHaveAttribute('data-drop', 'after');
    expect(rows[0]).not.toHaveAttribute('data-drop');
    expect(rows[1]).not.toHaveAttribute('data-drop');
    // ちょうど真ん中は下半分（その部品の後ろ）
    dragOver(rows[2] as HTMLElement, 120);
    expect(rows[2]).toHaveAttribute('data-drop', 'after');
    // 3 番目の上半分 = 開始ボタンの前
    dragOver(rows[2] as HTMLElement, 110);
    expect(rows[2]).toHaveAttribute('data-drop', 'before');
    expect(rows[0]).not.toHaveAttribute('data-drop');
    fireEvent.drop(rows[2] as HTMLElement);
    expect(names()).toEqual(['文: 本文', '見出し: 夜の森', '開始ボタン: 始める']);
    expect(latestSelected).toBe(1);
    for (const row of blockList()) expect(row).not.toHaveAttribute('data-drop');
    // 上へ: 3 番目（開始ボタン）を 1 番目の前へ
    const moved = blockList();
    for (const row of moved) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    fireEvent.dragStart(moved[2] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    dragOver(moved[0] as HTMLElement, 110);
    fireEvent.drop(moved[0] as HTMLElement);
    expect(names()).toEqual(['開始ボタン: 始める', '文: 本文', '見出し: 夜の森']);
    expect(latestSelected).toBe(0);
  });

  it('末尾へのドラッグ・同じ場所へのドラッグ・ドラッグしていないときの dragover', () => {
    render(<Harness />);
    const rows = blockList();
    const box = { top: 100, height: 40 } as DOMRect;
    for (const row of rows) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    // ドラッグを始めていなければ線を出さない
    dragOver(rows[1] as HTMLElement, 110);
    expect(rows[1]).not.toHaveAttribute('data-drop');
    fireEvent.dragStart(rows[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    dragOver(rows[2] as HTMLElement, 130);
    fireEvent.drop(rows[2] as HTMLElement);
    expect(names()).toEqual(['文: 本文', '開始ボタン: 始める', '見出し: 夜の森']);
    expect(latestSelected).toBe(2);
    // 自分のすぐ下（同じ位置）に落としても変わらない
    const again = blockList();
    for (const row of again) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    fireEvent.dragStart(again[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    dragOver(again[1] as HTMLElement, 110);
    fireEvent.drop(again[1] as HTMLElement);
    expect(names()).toEqual(['文: 本文', '開始ボタン: 始める', '見出し: 夜の森']);
    expect(latestSelected).toBe(2);
    // 落とさずにやめたら線は消える
    fireEvent.dragStart(again[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    dragOver(again[1] as HTMLElement, 130);
    expect(again[1]).not.toHaveAttribute('data-drop');
    expect(again[2]).toHaveAttribute('data-drop', 'before');
    fireEvent.dragEnd(again[0] as HTMLElement);
    for (const row of blockList()) expect(row).not.toHaveAttribute('data-drop');
    // やめた後は、ドラッグしていないので線を出さない
    dragOver(again[1] as HTMLElement, 110);
    expect(again[1]).not.toHaveAttribute('data-drop');
    // ドラッグしていないとき・落とす場所が決まる前に落としても何もしない
    fireEvent.drop(again[1] as HTMLElement);
    fireEvent.dragStart(again[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    fireEvent.drop(again[1] as HTMLElement);
    expect(names()).toEqual(['文: 本文', '開始ボタン: 始める', '見出し: 夜の森']);
  });

  it('ドラッグ中の dragover は既定の動作を止め、落とせるようにする', () => {
    render(<Harness />);
    const rows = blockList();
    const box = { top: 100, height: 40 } as DOMRect;
    for (const row of rows) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    fireEvent.dragStart(rows[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    const event = createEvent.dragOver(rows[1] as HTMLElement);
    Object.defineProperty(event, 'clientY', { value: 110 });
    fireEvent(rows[1] as HTMLElement, event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('自分の場所（自分の上半分）に落としても変わらない。落とした後はドラッグしていない', () => {
    render(<Harness />);
    const rows = blockList();
    const box = { top: 100, height: 40 } as DOMRect;
    for (const row of rows) vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(box);
    fireEvent.dragStart(rows[1] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    dragOver(rows[1] as HTMLElement, 110);
    fireEvent.drop(rows[1] as HTMLElement);
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '開始ボタン: 始める']);
    expect(latestSelected).toBeNull();
    dragOver(rows[0] as HTMLElement, 110);
    expect(rows[0]).not.toHaveAttribute('data-drop');
  });

  it('消したら、同じ番号（最後の部品なら新しい最後）の部品を選ぶ', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'heading', text: '見出し', size: 'large' },
          { type: 'button', text: '始める' },
          { type: 'text', text: '本文' },
        ])}
        startSelected={2}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: '3 番目を削除' }));
    expect(names()).toEqual(['見出し: 見出し', '開始ボタン: 始める']);
    expect(latestSelected).toBe(1);
    expect(screen.getByRole('group', { name: '2 番目: 開始ボタン' })).toBeInTheDocument();
  });

  it('3 つのうち最初を消したら、新しい最初の部品を選ぶ', async () => {
    render(<Harness startSelected={0} />);
    await userEvent.click(screen.getByRole('button', { name: '1 番目を削除' }));
    expect(names()).toEqual(['文: 本文', '開始ボタン: 始める']);
    expect(latestSelected).toBe(0);
  });

  it('部品ごとの誤りは一覧に出さない（並びの誤りだけを出す）', () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'text', text: '' },
          { type: 'button', text: '始める' },
        ])}
      />,
    );
    const nav = screen.getByRole('navigation', { name: '部品の一覧' });
    expect(within(nav).queryByText('1 文字以上にしてください')).toBeNull();
  });

  it('選んだ部品をすぐ下に複製して選ぶ。開始ボタン・12 個のときは押せず、ページ全体では出ない', async () => {
    render(<Harness />);
    const copy = () => screen.getByRole('button', { name: '選んだ部品を複製' });
    expect(screen.queryByRole('button', { name: '選んだ部品を複製' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '開始ボタン: 始める' }));
    expect(copy()).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    await userEvent.click(copy());
    expect(names()).toEqual(['見出し: 夜の森', '見出し: 夜の森', '文: 本文', '開始ボタン: 始める']);
    expect(latestSelected).toBe(1);
    for (let i = 0; i < 8; i += 1) await userEvent.click(copy());
    expect(latest.lp.blocks).toHaveLength(12);
    expect(copy()).toBeDisabled();
  });
});

describe('足す部品を見本から選ぶ（editor-part-picker.md）', () => {
  const kind = () => screen.getByLabelText('足す部品');
  const image = (button: HTMLElement) => button.querySelector('img')?.getAttribute('src');
  const samples = () => within(screen.getByRole('list', { name: '足す部品の見本' }));
  const open = () => userEvent.click(partSamples().getByRole('button', { name: '見本から選ぶ' }));

  it('閉じている間は、選んでいる部品の絵の付いたボタンだけを出す（R1）', async () => {
    render(<Harness />);
    const toggle = partSamples().getByRole('button', { name: '見本から選ぶ', expanded: false });
    expect(image(toggle)).toBe('/lp-parts/text.jpg');
    expect(screen.queryByRole('list', { name: '足す部品の見本' })).toBeNull();
    await userEvent.selectOptions(kind(), '流れ');
    expect(image(toggle)).toBe('/lp-parts/steps.jpg');
  });

  it('開くと、選択欄と同じ順ですべての見本を並べ、例であることを書く（R2）', async () => {
    render(<Harness />);
    await open();
    const buttons = samples().getAllByRole('button');
    const options = within(kind()).getAllByRole('option') as HTMLOptionElement[];
    expect(buttons.map((b) => b.textContent)).toEqual(options.map((o) => o.textContent));
    expect(buttons.map(image)).toEqual(options.map((o) => `/lp-parts/${o.value}.jpg`));
    expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('文');
    expect(screen.getByText('見本の文・写真・色は例です。足した後に直せます')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '見本を閉じる', expanded: true }));
    expect(screen.queryByRole('list', { name: '足す部品の見本' })).toBeNull();
  });

  it('見本を押しただけでは設定は変わらず、「部品を足す」で入る。開いたまま続けて足せる（R3・R4）', async () => {
    render(<Harness />);
    await open();
    const sample = samples().getByRole('button', { name: '開催概要' });
    await userEvent.dblClick(sample);
    expect(kind()).toHaveValue('overview');
    expect(sample).toHaveFocus();
    expect(latest).toBe(editConfig);
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()).toEqual(['見出し: 夜の森', '文: 本文', '開催概要: 項目', '開始ボタン: 始める']);
    await userEvent.click(samples().getByRole('button', { name: '区切り線' }));
    await userEvent.click(screen.getByRole('button', { name: '部品を足す' }));
    expect(names()[3]).toBe('区切り線');
  });

  it('使える画像が無いときに「ロゴ」の見本を押すと、アップロードの欄が出る（R5）', async () => {
    render(<Harness uploads={[editUploads[0] as UploadedImage]} />);
    await open();
    await userEvent.click(samples().getByRole('button', { name: 'ロゴ' }));
    expect(screen.queryByRole('button', { name: '部品を足す' })).toBeNull();
    expect(screen.getByLabelText('足す画像をアップロード')).toBeInTheDocument();
  });

  it('アップロードの欄が消えても高さを残し、見本の位置をずらさない（R5）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() =>
      screen.queryByLabelText('足す画像をアップロード') ? 300 : 100,
    );
    render(<Harness uploads={[editUploads[0] as UploadedImage]} />);
    await open();
    const kept = (inside: HTMLElement) => inside.closest<HTMLElement>('[style]')?.style.minHeight;
    expect(kept(screen.getByRole('button', { name: '部品を足す' }))).toBe('100px');
    await userEvent.click(samples().getByRole('button', { name: 'ロゴ' }));
    expect(kept(screen.getByLabelText('足す画像をアップロード'))).toBe('300px');
    await userEvent.click(samples().getByRole('button', { name: '文' }));
    expect(kept(screen.getByRole('button', { name: '部品を足す' }))).toBe('300px');
  });

  it.each(['{Enter}', ' '])(
    '見本はキー（%j）でも選べ、フォーカスはその見本に残る（R7）',
    async (key) => {
      render(<Harness />);
      await open();
      const sample = samples().getByRole('button', { name: '流れ' });
      act(() => sample.focus());
      await userEvent.keyboard(key);
      expect(kind()).toHaveValue('steps');
      expect(sample).toHaveFocus();
    },
  );

  it('別の部品を選んでも開いたままで、開き直すと閉じている（R6）', async () => {
    const { unmount } = render(<Harness />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: '見出し: 夜の森' }));
    expect(screen.getByRole('list', { name: '足す部品の見本' })).toBeInTheDocument();
    unmount();
    render(<Harness />);
    expect(screen.queryByRole('list', { name: '足す部品の見本' })).toBeNull();
  });

  it('ボタンの絵が読めないときは、壊れた印を出さずに隠し、別の部品にしたらまた出す（R2）', async () => {
    render(<Harness />);
    const picture = () =>
      partSamples()
        .getByRole('button', { name: '見本から選ぶ' })
        .querySelector('img') as HTMLElement;
    fireEvent.error(picture());
    expect(picture()).not.toBeVisible();
    await userEvent.selectOptions(kind(), '流れ');
    expect(picture()).toBeVisible();
  });
});
