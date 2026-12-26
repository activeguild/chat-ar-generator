import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { iconOf } from '../../../test/iconOf';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ArConfig } from '../../lib/ar/config';
import { type Ar360Config, type LpBlock, STEP_ICONS } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { LpLayers } from '../LpLayers/LpLayers';
import { LpInspector } from './LpInspector';

let latest: ArConfig = editConfig;

function Harness({
  initial = editConfig,
  uploads = editUploads,
  onUpload = vi.fn(),
  onCutOut = vi.fn(),
  startSelected = null,
  spy,
}: {
  initial?: ArConfig;
  uploads?: UploadedImage[];
  onUpload?: (file: File) => Promise<UploadedImage>;
  onCutOut?: (file: string, all: boolean) => Promise<UploadedImage>;
  startSelected?: number | null;
  /** 右の設定からの変更だけを受け取る */
  spy?: (config: ArConfig, separate?: boolean) => void;
}) {
  const [config, setConfig] = useState<ArConfig>(initial);
  const [selected, setSelected] = useState<number | null>(startSelected);
  latest = config;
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
        onChange={(next, separate) => {
          setConfig(next);
          spy?.(next, separate);
        }}
        onUpload={onUpload}
        onCutOut={onCutOut}
      />
    </FoldProvider>
  );
}

const withBlocks = (blocks: LpBlock[]): ArConfig => ({
  ...editConfig,
  lp: { ...editConfig.lp, blocks },
});
const blockList = () =>
  within(
    within(screen.getByRole('navigation', { name: '部品の一覧' })).getAllByRole(
      'list',
    )[1] as HTMLElement,
  ).getAllByRole('listitem');

describe('LpInspector', () => {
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

  it('注意書き: 複数行の文言を直す。空は欄の説明に誤りを出す（決定 190）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'note', text: '注意' },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = screen.getByRole('group', { name: (name) => name.startsWith('2 番目') });
    const field = within(group).getByLabelText('文言（200 文字まで）');
    expect(field.tagName).toBe('TEXTAREA');
    fireEvent.change(field, { target: { value: '※ 一\n© 二' } });
    expect(latest.lp.blocks[1]).toEqual({ type: 'note', text: '※ 一\n© 二' });
    fireEvent.change(field, { target: { value: '' } });
    expect(field).toHaveAccessibleDescription('1 文字以上にしてください');
  });

  it('区切り線: 設定が無いことを伝える（決定 207）', async () => {
    render(
      <Harness initial={withBlocks([{ type: 'divider' }, { type: 'button', text: '始める' }])} />,
    );
    await userEvent.click(blockList()[0]?.querySelector('button') as HTMLElement);
    const group = screen.getByRole('group', { name: (name) => name.startsWith('1 番目') });
    expect(group).toHaveTextContent('区切り線には設定がありません');
    expect(within(group).queryByRole('textbox')).toBeNull();
  });

  it('よくある質問: 質問と答えを直し、組を足す・消す（lp-faq.md の R4）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'faq', questions: [{ question: '有料？', answer: '無料です' }] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: よくある質問' }));
    const questions = () => (latest.lp.blocks[1] as { questions: object[] }).questions;
    const add = () => group.getByRole('button', { name: '質問を足す' });
    expect(group.getByRole('button', { name: '1 つ目の質問を消す' })).toBeDisabled();

    await userEvent.click(add());
    expect(questions()).toEqual([
      { question: '有料？', answer: '無料です' },
      { question: '質問', answer: '答え' },
    ]);
    fireEvent.change(group.getByLabelText('質問 2（60 文字まで）'), {
      target: { value: '期間は？' },
    });
    fireEvent.change(group.getByLabelText('答え 2（200 文字まで）'), {
      target: { value: '今月\n末まで' },
    });
    expect(questions()[1]).toEqual({ question: '期間は？', answer: '今月\n末まで' });

    fireEvent.change(group.getByLabelText('質問 1（60 文字まで）'), { target: { value: '' } });
    expect(group.getByLabelText('質問 1（60 文字まで）')).toHaveAccessibleDescription(
      '1 文字以上にしてください',
    );
    expect(group.getByLabelText('質問 2（60 文字まで）')).toHaveAccessibleDescription('');
    fireEvent.change(group.getByLabelText('答え 1（200 文字まで）'), {
      target: { value: 'あ'.repeat(201) },
    });
    expect(group.getByLabelText('答え 1（200 文字まで）')).toHaveAccessibleDescription(
      '200 文字以下にしてください',
    );

    await userEvent.click(group.getByRole('button', { name: '1 つ目の質問を消す' }));
    expect(questions()).toEqual([{ question: '期間は？', answer: '今月\n末まで' }]);
    for (let i = 0; i < 5; i++) await userEvent.click(add());
    expect(questions()).toHaveLength(6);
    expect(add()).toBeDisabled();
  });

  it('開催概要: 項目と内容を直し、行を足す・消す（lp-overview.md の R4）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'overview', rows: [{ label: '期間', value: '今月末まで' }] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 開催概要' }));
    const rows = () => (latest.lp.blocks[1] as { rows: object[] }).rows;
    const add = () => group.getByRole('button', { name: '行を足す' });
    expect(group.getByRole('button', { name: '1 つ目の行を消す' })).toBeDisabled();

    await userEvent.click(add());
    expect(rows()).toEqual([
      { label: '期間', value: '今月末まで' },
      { label: '項目', value: '内容' },
    ]);
    fireEvent.change(group.getByLabelText('項目 2（12 文字まで）'), { target: { value: '場所' } });
    fireEvent.change(group.getByLabelText('内容 2（100 文字まで）'), {
      target: { value: '1 階\n中央広場' },
    });
    expect(rows()[1]).toEqual({ label: '場所', value: '1 階\n中央広場' });

    fireEvent.change(group.getByLabelText('項目 1（12 文字まで）'), { target: { value: '' } });
    expect(group.getByLabelText('項目 1（12 文字まで）')).toHaveAccessibleDescription(
      '1 文字以上にしてください',
    );
    expect(group.getByLabelText('項目 2（12 文字まで）')).toHaveAccessibleDescription('');
    fireEvent.change(group.getByLabelText('内容 1（100 文字まで）'), {
      target: { value: 'あ'.repeat(101) },
    });
    expect(group.getByLabelText('内容 1（100 文字まで）')).toHaveAccessibleDescription(
      '100 文字以下にしてください',
    );

    await userEvent.click(group.getByRole('button', { name: '1 つ目の行を消す' }));
    expect(rows()).toEqual([{ label: '場所', value: '1 階\n中央広場' }]);
    for (let i = 0; i < 7; i++) await userEvent.click(add());
    expect(rows()).toHaveLength(8);
    expect(add()).toBeDisabled();
  });

  it('数字: 数字と何の数字かを直し、組を足す・消す（lp-stats.md の R3）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'stats', figures: [{ value: '50 年', label: '創業' }] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 数字' }));
    const figures = () => (latest.lp.blocks[1] as { figures: object[] }).figures;
    const add = () => group.getByRole('button', { name: '数字を足す' });
    expect(group.getByRole('button', { name: '1 つ目の数字を消す' })).toBeDisabled();

    await userEvent.click(add());
    expect(figures()).toEqual([
      { value: '50 年', label: '創業' },
      { value: '0', label: '項目' },
    ]);
    const value = group.getByLabelText('数字 2（単位も。10 文字まで）');
    fireEvent.change(value, { target: { value: '120 万人' } });
    fireEvent.change(group.getByLabelText('何の数字か 2（16 文字まで）'), {
      target: { value: '利用者' },
    });
    expect(figures()[1]).toEqual({ value: '120 万人', label: '利用者' });

    fireEvent.change(value, { target: { value: '1'.repeat(11) } });
    expect(value).toHaveAccessibleDescription('10 文字以下にしてください');
    const label = group.getByLabelText('何の数字か 1（16 文字まで）');
    expect(label).toHaveAccessibleDescription('');
    fireEvent.change(label, { target: { value: '' } });
    expect(label).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(value, { target: { value: '120 万人' } });

    await userEvent.click(group.getByRole('button', { name: '1 つ目の数字を消す' }));
    expect(figures()).toEqual([{ value: '120 万人', label: '利用者' }]);
    for (let i = 0; i < 3; i++) await userEvent.click(add());
    expect(figures()).toHaveLength(4);
    expect(add()).toBeDisabled();
  });

  it('お客様の声: 感想と話した人を直し、声を足す・消す（lp-voices.md の R3）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'voices', voices: [{ text: '楽しい', by: '来場者' }] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: お客様の声' }));
    const voices = () => (latest.lp.blocks[1] as { voices: object[] }).voices;
    const add = () => group.getByRole('button', { name: '声を足す' });
    expect(group.getByRole('button', { name: '1 つ目の声を消す' })).toBeDisabled();

    await userEvent.click(add());
    expect(voices()).toEqual([
      { text: '楽しい', by: '来場者' },
      { text: '感想', by: '' },
    ]);
    const text = group.getByLabelText('感想 2（120 文字まで）');
    expect(text.tagName).toBe('TEXTAREA');
    fireEvent.change(text, { target: { value: '驚いた\nまた来る' } });
    const by = group.getByLabelText('話した人 2（20 文字まで。空なら出さない）');
    fireEvent.change(by, { target: { value: '30 代' } });
    expect(voices()[1]).toEqual({ text: '驚いた\nまた来る', by: '30 代' });

    fireEvent.change(by, { target: { value: 'あ'.repeat(21) } });
    expect(by).toHaveAccessibleDescription('20 文字以下にしてください');
    fireEvent.change(by, { target: { value: '30 代' } });
    fireEvent.change(text, { target: { value: 'あ'.repeat(121) } });
    expect(text).toHaveAccessibleDescription('120 文字以下にしてください');
    fireEvent.change(text, { target: { value: '' } });
    expect(text).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(text, { target: { value: '驚いた' } });

    await userEvent.click(group.getByRole('button', { name: '1 つ目の声を消す' }));
    expect(voices()).toEqual([{ text: '驚いた', by: '30 代' }]);
    for (let i = 0; i < 3; i++) await userEvent.click(add());
    expect(voices()).toHaveLength(4);
    expect(add()).toBeDisabled();
  });

  it('予定表: 日時・名前・説明を直し、予定を足す・消す（lp-schedule.md の R3）', async () => {
    const first = { time: '10:00', title: '開場', detail: '' };
    const second = { time: '11:00', title: '太鼓', detail: '' };
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'schedule', plans: [first, second] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 予定表' }));
    const plans = () => (latest.lp.blocks[1] as { plans: object[] }).plans;
    const add = () => group.getByRole('button', { name: '予定を足す' });
    expect(group.getByRole('button', { name: '1 つ目の予定を消す' })).toBeDisabled();

    await userEvent.click(add());
    expect(plans()).toEqual([first, second, { time: '日時', title: '予定', detail: '' }]);
    const time = group.getByLabelText('日時 3（20 文字まで）');
    const title = group.getByLabelText('名前 3（30 文字まで）');
    const detail = group.getByLabelText('説明 3（100 文字まで。空なら出さない）');
    expect(detail.tagName).toBe('TEXTAREA');
    fireEvent.change(time, { target: { value: '14:00' } });
    fireEvent.change(title, { target: { value: '閉会' } });
    fireEvent.change(detail, { target: { value: '広場で\n配布' } });
    const third = { time: '14:00', title: '閉会', detail: '広場で\n配布' };
    expect(plans()[2]).toEqual(third);

    fireEvent.change(time, { target: { value: 'あ'.repeat(21) } });
    expect(time).toHaveAccessibleDescription('20 文字以下にしてください');
    fireEvent.change(time, { target: { value: '' } });
    expect(time).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(time, { target: { value: '14:00' } });
    fireEvent.change(title, { target: { value: '' } });
    expect(title).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(title, { target: { value: 'あ'.repeat(31) } });
    expect(title).toHaveAccessibleDescription('30 文字以下にしてください');
    fireEvent.change(title, { target: { value: '閉会' } });
    fireEvent.change(detail, { target: { value: 'あ'.repeat(101) } });
    expect(detail).toHaveAccessibleDescription('100 文字以下にしてください');
    fireEvent.change(detail, { target: { value: third.detail } });

    await userEvent.click(group.getByRole('button', { name: '1 つ目の予定を消す' }));
    expect(plans()).toEqual([second, third]);
    for (let i = 0; i < 8; i++) await userEvent.click(add());
    expect(plans()).toHaveLength(10);
    expect(add()).toBeDisabled();
  });

  it('流れ: 見出しと説明を直し、手順を足す・消す（lp-steps.md の R4）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          {
            type: 'steps',
            steps: [
              { title: '体験する', detail: '' },
              { title: '見せる', detail: '店頭で' },
            ],
          },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 流れ' }));
    const steps = () => (latest.lp.blocks[1] as { steps: object[] }).steps;
    const add = () => group.getByRole('button', { name: '手順を足す' });
    const remove = (n: number) => group.getByRole('button', { name: `${n} つ目の手順を消す` });
    expect(remove(1)).toBeDisabled();
    expect(remove(2)).toBeDisabled();

    await userEvent.click(add());
    expect(steps()[2]).toEqual({ title: '手順', detail: '' });
    fireEvent.change(group.getByLabelText('見出し 3（20 文字まで）'), {
      target: { value: '受け取る' },
    });
    fireEvent.change(group.getByLabelText('説明 3（100 文字まで。空でもよい）'), {
      target: { value: '1 階\n受付' },
    });
    expect(steps()[2]).toEqual({ title: '受け取る', detail: '1 階\n受付' });

    fireEvent.change(group.getByLabelText('見出し 1（20 文字まで）'), { target: { value: '' } });
    expect(group.getByLabelText('見出し 1（20 文字まで）')).toHaveAccessibleDescription(
      '1 文字以上にしてください',
    );
    expect(group.getByLabelText('見出し 2（20 文字まで）')).toHaveAccessibleDescription('');
    fireEvent.change(group.getByLabelText('説明 1（100 文字まで。空でもよい）'), {
      target: { value: 'あ'.repeat(101) },
    });
    expect(group.getByLabelText('説明 1（100 文字まで。空でもよい）')).toHaveAccessibleDescription(
      '100 文字以下にしてください',
    );

    await userEvent.click(remove(1));
    expect(steps()).toEqual([
      { title: '見せる', detail: '店頭で' },
      { title: '受け取る', detail: '1 階\n受付' },
    ]);
    for (let i = 0; i < 4; i++) await userEvent.click(add());
    expect(steps()).toHaveLength(6);
    expect(add()).toBeDisabled();
  });

  it('流れ: 手順に絵を付け、「なし」で元の形に戻す。ほかの手順を消しても絵は付いたまま（lp-step-icons.md の R5）', async () => {
    const plain = [
      { title: '体験する', detail: '' },
      { title: '見せる', detail: '店頭で' },
    ];
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'steps', steps: plain },
        ])}
        startSelected={1}
      />,
    );
    const steps = () => (latest.lp.blocks[1] as { steps: object[] }).steps;
    const icon = (n: number) => screen.getByLabelText(`絵 ${n}`);
    expect(icon(2)).toHaveDisplayValue('なし（番号）');
    expect([...icon(2).querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'なし（番号）',
      'スマホ',
      '読み取る',
      '撮る',
      '探す',
      'お店',
      '場所',
      'チケット・クーポン',
      'プレゼント',
      'スタンプ',
      '書く・申し込む',
      'メール',
      '日にち',
      '買い物',
      '広める',
      '完了',
    ]);
    // 名前の並びの順に選ぶと、STEP_ICONS の順の値になる
    for (const [i, value] of STEP_ICONS.entries()) {
      const option = icon(2).querySelectorAll('option')[i + 1] as HTMLOptionElement;
      fireEvent.change(icon(2), { target: { value: option.value } });
      expect(steps()[1]).toEqual({ title: '見せる', detail: '店頭で', icon: value });
    }
    await userEvent.selectOptions(icon(2), 'お店');
    expect(steps()).toEqual([plain[0], { title: '見せる', detail: '店頭で', icon: 'store' }]);
    fireEvent.change(screen.getByLabelText('見出し 2（20 文字まで）'), {
      target: { value: '店員に見せる' },
    });
    await userEvent.click(screen.getByRole('button', { name: '手順を足す' }));
    await userEvent.click(screen.getByRole('button', { name: '1 つ目の手順を消す' }));
    expect(steps()).toEqual([
      { title: '店員に見せる', detail: '店頭で', icon: 'store' },
      { title: '手順', detail: '' },
    ]);
    expect(icon(1)).toHaveDisplayValue('お店');
    await userEvent.selectOptions(icon(1), 'なし（番号）');
    expect(JSON.stringify(steps()[0])).toBe('{"title":"店員に見せる","detail":"店頭で"}');
  });

  it('写真の並び: 画像と説明を直し、写真を足す・消す・前後に動かす（lp-photos.md の R4）', async () => {
    const uploads = ['image-2.png', 'image-3.png'].map((file) => ({
      file,
      width: 512,
      height: 512,
      bytes: 1000,
    }));
    const photo = (file: string, caption = '') => ({ file, caption });
    render(
      <Harness
        uploads={[...editUploads, ...uploads]}
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'photos', photos: [photo('image-2.png', '店内'), photo('image-2.png')] },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 写真の並び' }));
    const photos = () => (latest.lp.blocks[1] as { photos: object[] }).photos;
    const add = () => group.getByRole('button', { name: '写真を足す' });
    const button = (name: string) => group.getByRole('button', { name });
    expect(button('1 枚目の写真を消す')).toBeDisabled();
    expect(button('2 枚目の写真を消す')).toBeDisabled();
    expect(button('1 枚目の写真を前へ')).toBeDisabled();
    for (const [name, icon] of [
      ['1 枚目の写真を前へ', 'arrow-up'],
      ['1 枚目の写真を後ろへ', 'arrow-down'],
      ['1 枚目の写真を消す', 'trash'],
    ] as const) {
      expect(button(name)).toHaveTextContent('');
      expect(iconOf(button(name))).toBe(icon);
    }
    expect(add()).toHaveTextContent('写真を足す');
    expect(iconOf(add())).toBe('plus');
    expect(button('2 枚目の写真を後ろへ')).toBeDisabled();

    fireEvent.change(group.getByLabelText('写真 2'), { target: { value: 'image-3.png' } });
    fireEvent.change(group.getByLabelText('説明 2（40 文字まで。空でもよい）'), {
      target: { value: '外観' },
    });
    expect(photos()).toEqual([photo('image-2.png', '店内'), photo('image-3.png', '外観')]);
    fireEvent.change(group.getByLabelText('説明 1（40 文字まで。空でもよい）'), {
      target: { value: 'あ'.repeat(41) },
    });
    expect(group.getByLabelText('説明 1（40 文字まで。空でもよい）')).toHaveAccessibleDescription(
      '40 文字以下にしてください',
    );
    expect(group.getByLabelText('説明 2（40 文字まで。空でもよい）')).toHaveAccessibleDescription(
      '',
    );
    fireEvent.change(group.getByLabelText('説明 1（40 文字まで。空でもよい）'), {
      target: { value: '店内' },
    });

    await userEvent.click(button('2 枚目の写真を前へ'));
    expect(photos()).toEqual([photo('image-3.png', '外観'), photo('image-2.png', '店内')]);
    await userEvent.click(button('1 枚目の写真を後ろへ'));
    expect(photos()).toEqual([photo('image-2.png', '店内'), photo('image-3.png', '外観')]);

    // 足す写真は、最後にアップロードした画像から始める
    await userEvent.click(add());
    expect(photos()[2]).toEqual(photo('image-3.png'));
    await userEvent.click(button('1 枚目の写真を消す'));
    expect(photos()).toEqual([photo('image-3.png', '外観'), photo('image-3.png')]);
    for (let i = 0; i < 6; i++) await userEvent.click(add());
    expect(photos()).toHaveLength(8);
    expect(add()).toBeDisabled();
  });

  it('見比べる写真: 画像・名前・枠の形・説明を直し、左右を 1 回で入れ替える（lp-compare.md の R5）', async () => {
    const [one, two] = ['image-2.png', 'image-3.png'].map((file) => ({
      file,
      width: 512,
      height: 512,
      bytes: 1000,
    })) as [UploadedImage, UploadedImage];
    render(
      <Harness
        uploads={[one, two]}
        initial={withBlocks([
          { type: 'button', text: '始める' },
          {
            type: 'compare',
            before: one.file,
            beforeLabel: '前',
            after: one.file,
            afterLabel: '後',
            shape: 'wide',
            caption: '',
          },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: 見比べる写真' }));
    const type = (label: string, value: string) =>
      fireEvent.change(group.getByLabelText(label), { target: { value } });
    type('右の写真', two.file);
    type('左の名前（10 文字まで。空でもよい）', '昔');
    type('右の名前（10 文字まで。空でもよい）', '今');
    type('説明（40 文字まで。空でもよい）', '駅前');
    await userEvent.selectOptions(group.getByLabelText('枠の形'), '縦長');
    const edited = {
      type: 'compare',
      before: one.file,
      beforeLabel: '昔',
      after: two.file,
      afterLabel: '今',
      shape: 'tall',
      caption: '駅前',
    };
    expect(latest.lp.blocks[1]).toEqual(edited);
    const swap = group.getByRole('button', { name: '左右を入れ替える' });
    expect(iconOf(swap)).toBe('arrow-left-right');
    await userEvent.click(swap);
    const swapped = {
      ...edited,
      before: two.file,
      beforeLabel: '今',
      after: one.file,
      afterLabel: '昔',
    };
    expect(latest.lp.blocks[1]).toEqual(swapped);
    type('左の写真', one.file);
    expect(latest.lp.blocks[1]).toEqual({ ...swapped, before: one.file });

    for (const [label, over, limit] of [
      ['左の名前（10 文字まで。空でもよい）', 11, 10],
      ['右の名前（10 文字まで。空でもよい）', 11, 10],
      ['説明（40 文字まで。空でもよい）', 41, 40],
    ] as const) {
      type(label, 'あ'.repeat(over));
      expect(group.getByLabelText(label)).toHaveAccessibleDescription(
        `${limit} 文字以下にしてください`,
      );
    }
  });

  it('ロゴの並び: 見出し・白い地・画像・名前を直し、ロゴを足す・消す・前後に動かす（lp-logos.md の R5）', async () => {
    const uploads = ['image-2.png', 'image-3.png'].map((file) => ({
      file,
      width: 512,
      height: 512,
      bytes: 1000,
    }));
    const logo = (file: string, name = '') => ({ file, name });
    render(
      <Harness
        uploads={uploads}
        initial={withBlocks([
          { type: 'button', text: '始める' },
          {
            type: 'logos',
            title: '協賛',
            logos: [logo('image-2.png', '山田商店'), logo('image-2.png')],
            plate: true,
          },
        ])}
        startSelected={1}
      />,
    );
    const group = within(screen.getByRole('group', { name: '2 番目: ロゴの並び' }));
    const block = () => latest.lp.blocks[1] as { title: string; plate: boolean; logos: object[] };
    const add = () => group.getByRole('button', { name: 'ロゴを足す' });
    const button = (name: string) => group.getByRole('button', { name });
    for (const name of [
      '1 つ目のロゴを消す',
      '2 つ目のロゴを消す',
      '1 つ目のロゴを前へ',
      '2 つ目のロゴを後ろへ',
    ]) {
      expect(button(name)).toBeDisabled();
    }
    // 1 色の背景を透明にするボタンは、ロゴごとに出る
    expect(group.getAllByRole('button', { name: '背景を透明にする' })).toHaveLength(2);

    const title = group.getByLabelText('見出し（20 文字まで。空でもよい）');
    fireEvent.change(title, { target: { value: 'あ'.repeat(21) } });
    expect(title).toHaveAccessibleDescription('20 文字以下にしてください');
    fireEvent.change(title, { target: { value: '協力' } });
    await userEvent.click(group.getByLabelText('ロゴの後ろに白い地を敷く'));
    expect(block()).toMatchObject({ title: '協力', plate: false });

    fireEvent.change(group.getByLabelText('ロゴ 2'), { target: { value: 'image-3.png' } });
    const name = group.getByLabelText('名前 2（読み上げ用。30 文字まで。空でもよい）');
    fireEvent.change(name, { target: { value: 'あ'.repeat(31) } });
    expect(name).toHaveAccessibleDescription('30 文字以下にしてください');
    fireEvent.change(name, { target: { value: '川本' } });
    const [first, second] = [logo('image-2.png', '山田商店'), logo('image-3.png', '川本')];
    expect(block().logos).toEqual([first, second]);

    await userEvent.click(button('2 つ目のロゴを前へ'));
    expect(block().logos).toEqual([second, first]);
    await userEvent.click(button('1 つ目のロゴを後ろへ'));
    expect(block().logos).toEqual([first, second]);
    await userEvent.click(add());
    expect(block().logos).toEqual([first, second, logo('image-3.png')]);
    await userEvent.click(button('1 つ目のロゴを消す'));
    expect(block().logos).toEqual([second, logo('image-3.png')]);
    for (let i = 0; i < 6; i++) await userEvent.click(add());
    expect(block().logos).toHaveLength(8);
    expect(add()).toBeDisabled();
  });

  it('ロゴの並び: 背景を透明にしたロゴを動かしても、元の画像に戻せる（lp-logos.md の R5）', async () => {
    const image = (file: string) => ({ file, width: 512, height: 512, bytes: 1000 });
    const logo = (file: string) => ({ file, name: '' });
    render(
      <Harness
        uploads={['image-1.png', 'image-2.png', 'image-3.png'].map(image)}
        initial={withBlocks([
          { type: 'button', text: '始める' },
          {
            type: 'logos',
            title: '',
            logos: ['image-1.png', 'image-2.png', 'image-2.png'].map(logo),
            plate: true,
          },
        ])}
        startSelected={1}
        onCutOut={async () => image('image-3.png')}
      />,
    );
    const files = () =>
      (latest.lp.blocks[1] as { logos: { file: string }[] }).logos.map(({ file }) => file);
    const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
    await userEvent.click(
      screen.getAllByRole('button', { name: '背景を透明にする' })[0] as HTMLElement,
    );
    expect(files()).toEqual(['image-3.png', 'image-2.png', 'image-2.png']);
    fireEvent.change(screen.getByLabelText('名前 1（読み上げ用。30 文字まで。空でもよい）'), {
      target: { value: '山田商店' },
    });
    await press('1 つ目のロゴを後ろへ');
    expect(files()).toEqual(['image-2.png', 'image-3.png', 'image-2.png']);
    expect(screen.getAllByRole('button', { name: '背景を透明にする' })).toHaveLength(2);
    await press('元の画像に戻す');
    expect(files()).toEqual(['image-2.png', 'image-1.png', 'image-2.png']);
  });

  it('写真の並び: LP に使える画像が無くなっていれば、写真を足せない（lp-photos.md の R4）', async () => {
    const photo = { file: 'image-9.png', caption: '' };
    render(
      <Harness
        uploads={[]}
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'photos', photos: [photo, photo] },
        ])}
        startSelected={1}
      />,
    );
    expect(screen.getByRole('button', { name: '写真を足す' })).toBeDisabled();
  });

  it('紹介の一覧: 写真を選ぶ・外す、文を直す、組を足す・消す・前後に動かす（lp-lineup.md の R4）', async () => {
    const plain = (name: string) => ({ file: '', name, sub: '', detail: '' });
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'lineup', entries: [plain('コーヒー')] },
        ])}
        startSelected={1}
      />,
    );
    const group = within(screen.getByRole('group', { name: '2 番目: 紹介の一覧' }));
    const entries = () => (latest.lp.blocks[1] as { entries: object[] }).entries;
    const add = () => group.getByRole('button', { name: '紹介を足す' });
    const button = (name: string) => group.getByRole('button', { name });
    const type = (label: string, value: string) =>
      fireEvent.change(group.getByLabelText(label), { target: { value } });
    for (const name of ['写真を外す', '紹介を前へ', '紹介を後ろへ', '紹介を消す']) {
      expect(button(`1 つ目の${name}`)).toBeDisabled();
    }

    fireEvent.change(group.getByLabelText('写真 1（無くてもよい）'), {
      target: { value: 'image-2.png' },
    });
    type('値段・肩書きなど 1（30 文字まで。空でもよい）', '450 円');
    type('説明 1（100 文字まで。空でもよい）', '深煎り\n自家焙煎');
    const coffee = { file: '', name: 'コーヒー', sub: '450 円', detail: '深煎り\n自家焙煎' };
    expect(entries()).toEqual([{ ...coffee, file: 'image-2.png' }]);
    await userEvent.click(button('1 つ目の写真を外す'));
    expect(entries()).toEqual([coffee]);

    await userEvent.click(add());
    expect(entries()).toEqual([coffee, plain('名前')]);
    for (const [label, value, error] of [
      ['名前 2（30 文字まで）', '', '1 文字以上にしてください'],
      [
        '値段・肩書きなど 2（30 文字まで。空でもよい）',
        'あ'.repeat(31),
        '30 文字以下にしてください',
      ],
      ['説明 2（100 文字まで。空でもよい）', 'あ'.repeat(101), '100 文字以下にしてください'],
    ] as const) {
      const input = group.getByLabelText(label) as HTMLInputElement;
      const before = input.value;
      type(label, value);
      expect(input).toHaveAccessibleDescription(error);
      type(label, before);
      expect(input).toHaveAccessibleDescription('');
    }
    type('名前 2（30 文字まで）', 'あ'.repeat(31));
    expect(group.getByLabelText('名前 2（30 文字まで）')).toHaveAccessibleDescription(
      '30 文字以下にしてください',
    );
    expect(group.getByLabelText('名前 1（30 文字まで）')).toHaveAccessibleDescription('');
    type('名前 2（30 文字まで）', '紅茶');
    expect(button('2 つ目の紹介を後ろへ')).toBeDisabled();
    await userEvent.click(button('2 つ目の紹介を前へ'));
    expect(entries()).toEqual([plain('紅茶'), coffee]);
    await userEvent.click(button('1 つ目の紹介を後ろへ'));
    expect(entries()).toEqual([coffee, plain('紅茶')]);
    await userEvent.click(button('1 つ目の紹介を消す'));
    expect(entries()).toEqual([plain('紅茶')]);
    for (let i = 0; i < 5; i++) await userEvent.click(add());
    expect(entries()).toHaveLength(6);
    expect(add()).toBeDisabled();
  });

  it('紹介の一覧: 印の文を書く・見た目を選ぶ・空にして消す。組を動かすと印も動く（lp-lineup-badge.md の R4）', async () => {
    const plain = (name: string) => ({ file: '', name, sub: '', detail: '' });
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'lineup', entries: [plain('カップ'), plain('皿')] },
        ])}
        startSelected={1}
      />,
    );
    const group = within(screen.getByRole('group', { name: '2 番目: 紹介の一覧' }));
    const entries = () => (latest.lp.blocks[1] as { entries: object[] }).entries;
    const text = () => group.getByLabelText('印 1（10 文字まで。空なら出さない）');
    const type = (value: string) => fireEvent.change(text(), { target: { value } });
    expect(text()).toHaveValue('');
    expect(group.queryByLabelText('印の見た目 1')).toBeNull();

    type('数量限定');
    const badged = { ...plain('カップ'), badge: { text: '数量限定', look: 'filled' } };
    expect(entries()).toEqual([badged, plain('皿')]);
    expect(group.queryByLabelText('印の見た目 2')).toBeNull();
    fireEvent.change(group.getByLabelText('印の見た目 1'), { target: { value: 'line' } });
    type('売り切れ');
    const soldOut = { ...plain('カップ'), badge: { text: '売り切れ', look: 'line' } };
    expect(entries()).toEqual([soldOut, plain('皿')]);

    await userEvent.click(group.getByRole('button', { name: '1 つ目の紹介を後ろへ' }));
    expect(entries()).toEqual([plain('皿'), soldOut]);
    await userEvent.click(group.getByRole('button', { name: '2 つ目の紹介を前へ' }));
    await userEvent.click(group.getByRole('button', { name: '紹介を足す' }));
    expect(entries()).toEqual([soldOut, plain('皿'), plain('名前')]);
    await userEvent.click(group.getByRole('button', { name: '3 つ目の紹介を消す' }));

    type('あ'.repeat(11));
    expect(text()).toHaveAccessibleDescription('10 文字以下にしてください');
    type('');
    expect(entries()).toEqual([plain('カップ'), plain('皿')]);
    expect(entries()[0]).not.toHaveProperty('badge');
  });

  it('紹介の一覧: 写真の送信に失敗した理由は、組の文を直しても残り、組を動かす・消すと消えて別の組の欄に出ない（lp-lineup.md の R4）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onUpload = vi.fn(async (): Promise<UploadedImage> => {
      throw new Error('サーバーで失敗しました');
    });
    const entries = ['コーヒー', '紅茶', 'ケーキ'].map((name) => ({
      file: '',
      name,
      sub: '',
      detail: '',
    }));
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'lineup', entries },
        ])}
        onUpload={onUpload}
        startSelected={1}
      />,
    );
    const group = within(screen.getByRole('group', { name: '2 番目: 紹介の一覧' }));
    const upload = (n: number) =>
      userEvent.upload(
        group.getByLabelText(`写真 ${n}（無くてもよい）をアップロード`),
        new File(['x'], 'a.png', { type: 'image/png' }),
      );
    const press = (name: string) => userEvent.click(group.getByRole('button', { name }));
    const reasons = () =>
      group
        .queryAllByText('サーバーで失敗しました')
        .map((el) => el.closest('div')?.textContent?.slice(0, 4));

    await upload(1);
    expect(await group.findByText('サーバーで失敗しました')).toBeInTheDocument();
    expect(reasons()).toEqual(['写真 1']);
    // 同じ組の文を直しても、写真は入っていないので理由を残す
    fireEvent.change(group.getByLabelText('名前 1（30 文字まで）'), { target: { value: '珈琲' } });
    expect(reasons()).toEqual(['写真 1']);
    await press('1 つ目の紹介を後ろへ');
    expect(reasons()).toEqual([]);
    // 押した位置にフォーカスを残し、キーボードで続けて押せるようにする
    expect(group.getByRole('button', { name: '1 つ目の紹介を後ろへ' })).toHaveFocus();
    await upload(1);
    expect(reasons()).toEqual(['写真 1']);
    await press('1 つ目の紹介を消す');
    expect(reasons()).toEqual([]);
    expect(group.getByRole('button', { name: '1 つ目の紹介を消す' })).toHaveFocus();

    // 別の位置で送り直して成功した後は、戻して写真を外しても、前の理由を出さない
    await upload(1);
    await press('1 つ目の紹介を後ろへ');
    onUpload.mockResolvedValue({ file: 'image-2.png', width: 9, height: 9, bytes: 1 });
    await upload(2);
    await press('2 つ目の紹介を前へ');
    await press('1 つ目の写真を外す');
    expect(reasons()).toEqual([]);
  });

  it('紹介の一覧: 写真の送信に失敗した理由は、元に戻しても、別の一覧を選んでも、別の組の欄に出ない（lp-lineup.md の R4）', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const entry = (name: string) => ({ file: '', name, sub: '', detail: '' });
    const [a, b] = [entry('コーヒー'), entry('紅茶')];
    const lists = (...entries: object[]) =>
      withBlocks([
        { type: 'button', text: '始める' },
        { type: 'lineup', entries } as LpBlock,
        // 複製した一覧は、元と同じ組のオブジェクトを持つ
        { type: 'lineup', entries } as LpBlock,
      ]);
    const onUpload = vi.fn(async () => {
      throw new Error('サーバーで失敗しました');
    });
    const view = (config: ArConfig, selected: number) => (
      <LpInspector
        projectId="p1"
        config={config}
        uploads={editUploads}
        errors={[]}
        selected={selected}
        onChange={vi.fn()}
        onUpload={onUpload}
        onCutOut={vi.fn()}
      />
    );
    const { rerender } = render(view(lists(b, a), 1));
    await userEvent.upload(
      screen.getByLabelText('写真 1（無くてもよい）をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    const reason = () => screen.queryByText('サーバーで失敗しました');
    expect(await screen.findByText('サーバーで失敗しました')).toBeInTheDocument();
    const names = () =>
      screen.getAllByLabelText(/^名前 \d/).map((el) => (el as HTMLInputElement).value);
    rerender(view(lists(a, b), 1));
    expect(names()).toEqual(['コーヒー', '紅茶']);
    expect(reason()).toBeNull();
    await userEvent.upload(
      screen.getByLabelText('写真 1（無くてもよい）をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    expect(reason()).toBeInTheDocument();
    rerender(view(lists(a, b), 2));
    expect(reason()).toBeNull();
  });

  it('共有ボタン: 文言を直す。空・21 文字は欄の説明に誤りを出す（lp-share-button.md の R5）', async () => {
    render(
      <Harness
        initial={withBlocks([
          { type: 'button', text: '始める' },
          { type: 'share', text: '友だちに教える' },
        ])}
      />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = screen.getByRole('group', { name: '2 番目: 共有ボタン' });
    const field = within(group).getByLabelText('文言（20 文字まで）');
    expect(within(group).getAllByRole('textbox')).toEqual([field]);
    fireEvent.change(field, { target: { value: 'シェアする' } });
    expect(latest.lp.blocks[1]).toEqual({ type: 'share', text: 'シェアする' });
    fireEvent.change(field, { target: { value: '' } });
    expect(field).toHaveAccessibleDescription('1 文字以上にしてください');
    fireEvent.change(field, { target: { value: 'あ'.repeat(21) } });
    expect(field).toHaveAccessibleDescription('20 文字以下にしてください');
  });

  describe('クリアのカードにも出る共有ボタンの説明（find-game-clear-share.md の R7）', () => {
    const NOTE = '見つけるゲームのクリアのカードにも、同じ文言のボタンが出ます';
    const shares = withBlocks([
      { type: 'button', text: '始める' },
      { type: 'share', text: '友だちに教える' },
      { type: 'share', text: 'みんなに知らせる' },
    ]) as Ar360Config;
    const cleared = {
      ...shares,
      features: {
        ...shares.features,
        findGame: true,
        completion: { type: 'message' as const, heading: 'おめでとう', text: '' },
      },
    };

    it('カードに出る、いちばん上の共有ボタンだけに説明を添える', () => {
      const { unmount } = render(<Harness initial={cleared} startSelected={1} />);
      expect(screen.getByText(NOTE)).toBeInTheDocument();
      unmount();
      render(<Harness initial={cleared} startSelected={2} />);
      expect(screen.getByRole('group', { name: '3 番目: 共有ボタン' })).toBeInTheDocument();
      expect(screen.queryByText(NOTE)).toBeNull();
    });

    it('複製して同じ文言になった 2 つ目には添えない', () => {
      const blocks = cleared.lp.blocks;
      const twice = [blocks[0], blocks[1], blocks[1]] as LpBlock[];
      const { unmount } = render(
        <Harness
          initial={{ ...cleared, lp: { ...cleared.lp, blocks: twice } }}
          startSelected={2}
        />,
      );
      expect(screen.queryByText(NOTE)).toBeNull();
      unmount();
      render(
        <Harness
          initial={{ ...cleared, lp: { ...cleared.lp, blocks: twice } }}
          startSelected={1}
        />,
      );
      expect(screen.getByText(NOTE)).toBeInTheDocument();
    });

    it.each([
      ['クリアのメッセージが無い作品', shares, 1],
      [
        'クリアのメッセージを「なし」にした作品',
        {
          ...cleared,
          features: { ...cleared.features, completion: { type: 'none' as const } },
        },
        1,
      ],
      ['共有ボタンでない部品', cleared, 0],
      [
        '画像トラッキング',
        { ...itConfig, lp: { ...itConfig.lp, blocks: shares.lp.blocks } } as ArConfig,
        1,
      ],
    ])('%sには添えない', (_, initial, startSelected) => {
      render(<Harness initial={initial} startSelected={startSelected} />);
      expect(screen.getByRole('group', { name: /番目: / })).toBeInTheDocument();
      expect(screen.queryByText(NOTE)).toBeNull();
    });
  });

  it('カウントダウン: 見出し・日時・過ぎた後の文を直す。誤りはその欄に出す（lp-countdown.md の R5）', async () => {
    const block = { type: 'countdown', label: '開催まで', at: '2026-12-31T18:00', done: '開催中' };
    render(
      <Harness initial={withBlocks([{ type: 'button', text: '始める' }, block as LpBlock])} />,
    );
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: カウントダウン' }));
    const label = group.getByLabelText('見出し（20 文字まで）');
    const at = group.getByLabelText('日時（日本時間）');
    const done = group.getByLabelText('過ぎた後の文（40 文字まで）');
    fireEvent.change(label, { target: { value: '終了まで' } });
    fireEvent.change(at, { target: { value: '2027-01-05T17:30' } });
    fireEvent.change(done, { target: { value: '終了しました' } });
    expect(latest.lp.blocks[1]).toEqual({
      type: 'countdown',
      label: '終了まで',
      at: '2027-01-05T17:30',
      done: '終了しました',
    });
    fireEvent.change(label, { target: { value: '' } });
    fireEvent.change(at, { target: { value: '' } });
    fireEvent.change(done, { target: { value: 'あ'.repeat(41) } });
    expect(label).toHaveAccessibleDescription('1 文字以上にしてください');
    expect(at).toHaveAccessibleDescription(/^日時を入れてください/);
    expect(done).toHaveAccessibleDescription('40 文字以下にしてください');
  });

  it('お知らせの枠: 見出し・文・枠の見た目を直す。誤りはその欄に出す（lp-callout.md の R5）', async () => {
    const block: LpBlock = { type: 'callout', title: 'お知らせ', text: '文', look: 'line' };
    render(<Harness initial={withBlocks([{ type: 'button', text: '始める' }, block])} />);
    await userEvent.click(blockList()[1]?.querySelector('button') as HTMLElement);
    const group = within(screen.getByRole('group', { name: '2 番目: お知らせの枠' }));
    const title = group.getByLabelText('見出し（20 文字まで）');
    const text = group.getByLabelText('文（100 文字まで。空でもよい）');
    const look = group.getByLabelText('枠の見た目');
    expect([...look.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '枠線',
      'クーポン風の破線',
      '塗りつぶし',
    ]);
    fireEvent.change(title, { target: { value: '来場特典' } });
    fireEvent.change(text, { target: { value: '1 階\n受付で' } });
    await userEvent.selectOptions(look, 'coupon');
    expect(latest.lp.blocks[1]).toEqual({
      type: 'callout',
      title: '来場特典',
      text: '1 階\n受付で',
      look: 'coupon',
    });
    fireEvent.change(title, { target: { value: '' } });
    fireEvent.change(text, { target: { value: 'あ'.repeat(101) } });
    expect(title).toHaveAccessibleDescription('1 文字以上にしてください');
    expect(text).toHaveAccessibleDescription('100 文字以下にしてください');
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
    ).toEqual(['四角', '角丸', '丸']);
  });

  it('ボタンの動き: 「ボタンの角」の次に欄を出し、省略は「動きなし」（lp-button-motion.md の R6）', async () => {
    render(<Harness />);
    const motion = screen.getByRole('combobox', { name: 'ボタンの動き' });
    const names = screen
      .getAllByRole('combobox')
      .map((el) => (el as HTMLSelectElement).labels[0]?.textContent);
    expect(names.slice(names.indexOf('ボタンの角'))).toEqual([
      'ボタンの角',
      'ボタンの動き',
      '現れ方',
    ]);
    expect(motion).toHaveValue('none');
    expect([...motion.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '動きなし',
      '輪が広がる',
      '光が横切る',
    ]);
    for (const [label, value] of [
      ['輪が広がる', 'ripple'],
      ['光が横切る', 'shine'],
      ['動きなし', 'none'],
    ] as const) {
      await userEvent.selectOptions(motion, label);
      expect(latest.lp.buttonMotion).toBe(value);
    }
  });

  it('見出しの飾り: 省略は「なし」で、飾りを選べて「なし」に戻せる（lp-heading-mark.md の R6）', async () => {
    render(<Harness />);
    const mark = screen.getByRole('combobox', { name: '見出しの飾り' });
    expect(mark).toHaveValue('none');
    expect([...mark.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'なし',
      '蛍光ペン',
      '短い下線',
      '両わきの斜め線',
    ]);
    for (const [label, value] of [
      ['蛍光ペン', 'marker'],
      ['短い下線', 'underline'],
      ['両わきの斜め線', 'rays'],
      ['なし', 'none'],
    ] as const) {
      await userEvent.selectOptions(mark, label);
      expect(latest.lp.headingMark).toBe(value);
    }
  });

  describe('背景の模様・見出しの飾り・ボタンの動きの見本（lp-editor-style-samples.md）', () => {
    const field = (name: string) =>
      within(screen.getByRole('combobox', { name }).closest('[data-picker]') as HTMLElement);
    const toggle = (name: string) => field(name).getByRole('button', { name: '見本から選ぶ' });
    const list = (name: string) => within(field(name).getByRole('list', { name: `${name}の見本` }));
    const accentOf = (el: HTMLElement) =>
      el.querySelector('[data-accent]')?.getAttribute('data-accent');
    const solid = () =>
      userEvent.selectOptions(screen.getByRole('combobox', { name: '背景' }), '単色');

    it('選択欄の下のボタンに、いま選んでいるものの見本を出す。模様が「なし」なら絵を出さない（R1）', async () => {
      render(<Harness />);
      await solid();
      expect(toggle('背景の模様').querySelector('img')).toBeNull();
      expect(screen.queryByRole('list', { name: /の見本$/ })).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('背景の模様'), '青海波');
      expect(toggle('背景の模様').querySelector('img')).toHaveAttribute(
        'src',
        '/patterns/waves.jpg',
      );
      const accent = (name: string) =>
        toggle(name).querySelector('[data-accent]')?.getAttribute('data-accent');
      expect(accent('見出しの飾り')).toBe('lphead-none');
      expect(accent('ボタンの動き')).toBe('lpgo-none');
      await userEvent.selectOptions(screen.getByLabelText('見出しの飾り'), '蛍光ペン');
      await userEvent.selectOptions(screen.getByLabelText('ボタンの動き'), '輪が広がる');
      expect(accent('見出しの飾り')).toBe('lphead-marker');
      expect(accent('ボタンの動き')).toBe('lpgo-ripple');
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: '背景' }),
        '360 度背景をぼかす',
      );
      expect(screen.queryByRole('combobox', { name: '背景の模様' })).toBeNull();
      // 左の一覧の「足す部品」と、飾り・動き
      expect(screen.getAllByRole('button', { name: '見本から選ぶ' })).toHaveLength(3);
    });

    it.each([
      [
        '背景の模様',
        '見本の色と濃さは例です。本物はボタンの色で、もっとうすく敷かれます',
        ['なし', '水玉', 'しま', '市松', '青海波', '麻の葉', '星', 'ハート', '紙吹雪'],
        ['紙吹雪', { pattern: 'confetti' }],
        undefined,
        itConfig,
      ],
      [
        '見出しの飾り',
        '見本の文字と色は例です。飾りの色は、ボタンの色から決まります',
        ['なし', '蛍光ペン', '短い下線', '両わきの斜め線'],
        ['両わきの斜め線', { headingMark: 'rays' }],
        ['lphead-none', 'lphead-marker', 'lphead-underline', 'lphead-rays'],
        editConfig,
      ],
      [
        'ボタンの動き',
        '見本の文字と色は例です。動きだけが変わります',
        ['動きなし', '輪が広がる', '光が横切る'],
        ['光が横切る', { buttonMotion: 'shine' }],
        ['lpgo-none', 'lpgo-ripple', 'lpgo-shine'],
        itConfig,
      ],
    ] as const)(
      '%s: 開くと見本が並び、押すとその項目だけが変わる（R2〜R5）',
      async (name, note, labels, [picked, patch], accents, initial) => {
        const spy = vi.fn();
        render(<Harness spy={spy} initial={initial} />);
        await solid();
        await userEvent.click(toggle(name));
        expect(screen.getAllByRole('list', { name: /の見本$/ })).toHaveLength(1);
        expect(screen.getByText(note)).toBeInTheDocument();
        const options = () => list(name).getAllByRole('button');
        expect(options().map((b) => b.lastElementChild?.textContent)).toEqual(labels);
        const [none] = options() as [HTMLElement];
        expect(none).toHaveAttribute('aria-pressed', 'true');
        const before = latest;
        spy.mockClear();
        await userEvent.click(none);
        expect(spy).not.toHaveBeenCalled();
        const picks = name === '背景の模様' ? undefined : options().map(accentOf);
        expect(picks).toEqual(accents);
        await userEvent.click(list(name).getByRole('button', { name: picked }));
        expect(latest).toEqual({ ...before, lp: { ...before.lp, ...patch } });
        expect(spy).toHaveBeenCalledExactlyOnceWith(latest, true);
        expect(screen.getByLabelText(name)).toHaveDisplayValue(picked);
        expect(list(name).getByRole('button', { pressed: true })).toHaveFocus();
        expect(list(name).getByRole('button', { pressed: true })).toHaveAccessibleName(picked);
        await userEvent.click(field(name).getByRole('button', { name: '見本を閉じる' }));
        expect(field(name).queryByRole('list')).toBeNull();
        expect(screen.queryByText(note)).toBeNull();
      },
    );

    it('模様の「なし」は文だけ、ほかは見本の画像を出す（R2）', async () => {
      render(<Harness />);
      await solid();
      await userEvent.click(toggle('背景の模様'));
      const images = list('背景の模様')
        .getAllByRole('button')
        .map((b) => b.querySelector('img')?.getAttribute('src'));
      expect(images).toEqual([
        undefined,
        ...['dots', 'stripes', 'check', 'waves', 'asanoha', 'stars', 'hearts', 'confetti'].map(
          (pattern) => `/patterns/${pattern}.jpg`,
        ),
      ]);
    });
  });

  it('現れ方: 省略は「動きなし」で、動きを選ぶと編集画面では動かないことを添える（lp-entrance.md の R5）', async () => {
    render(<Harness />);
    const entrance = screen.getByRole('combobox', { name: '現れ方' });
    const note = '編集画面では動きません。確定した後のプレビューで動きます';
    expect(entrance).toHaveValue('none');
    expect([...entrance.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '動きなし',
      'ふわっと現れる',
      '下から浮かび上がる',
    ]);
    expect(screen.queryByText(note)).toBeNull();
    for (const [label, value] of [
      ['ふわっと現れる', 'fade'],
      ['下から浮かび上がる', 'rise'],
    ] as const) {
      await userEvent.selectOptions(entrance, label);
      expect(latest.lp.entrance).toBe(value);
      expect(screen.getByText(note)).toBeInTheDocument();
    }
    await userEvent.selectOptions(entrance, '動きなし');
    expect(latest.lp.entrance).toBe('none');
    expect(screen.queryByText(note)).toBeNull();
  });

  it('背景の模様: 単色・グラデーションのときだけ欄を出し、背景を切り替えて戻しても残る（lp-pattern.md の R4）', async () => {
    render(<Harness />);
    const background = screen.getByRole('combobox', { name: '背景' });
    await userEvent.selectOptions(background, '単色');
    const field = () => screen.queryByRole('combobox', { name: '背景の模様' });
    expect(field()).toHaveValue('none');
    expect([...(field()?.querySelectorAll('option') ?? [])].map((o) => o.textContent)).toEqual([
      'なし',
      '水玉',
      'しま',
      '市松',
      '青海波',
      '麻の葉',
      '星',
      'ハート',
      '紙吹雪',
    ]);
    await userEvent.selectOptions(field() as HTMLElement, '青海波');
    expect(latest.lp.pattern).toBe('waves');
    await userEvent.selectOptions(background, '360 度背景をぼかす');
    expect(field()).toBeNull();
    expect(latest.lp.pattern).toBe('waves');
    await userEvent.selectOptions(background, 'グラデーション');
    expect(field()).toHaveValue('waves');
    await userEvent.selectOptions(field() as HTMLElement, 'なし');
    expect(latest.lp.pattern).toBe('none');
  });

  it('背景の模様: 画像のアップロードを待つ間は、まだ前の背景なので出しておく', async () => {
    render(<Harness uploads={[]} />);
    const background = screen.getByRole('combobox', { name: '背景' });
    await userEvent.selectOptions(background, '単色');
    expect(screen.getByRole('combobox', { name: '背景の模様' })).toBeInTheDocument();
    await userEvent.selectOptions(background, '画像');
    expect(screen.getByRole('combobox', { name: '背景の模様' })).toBeInTheDocument();
  });

  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])(
    'ロゴの色に合わせる（%s）: ロゴがあり、部品を選んでいないときだけ、いちばん上に出す（editor-logo-colors.md の R1）',
    async (_, base) => {
      const fetchMock = vi.fn(async () => new Response('', { status: 404 }));
      vi.stubGlobal('fetch', fetchMock);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const group = () => screen.queryByRole('group', { name: 'ロゴの色に合わせる' });
      const logo = (file: string) => ({ type: 'logo' as const, file, alt: '' });
      const button = { type: 'button' as const, text: '始める' };
      const blocks = [button, logo('image-2.png'), logo('image-3.png')];
      render(<Harness initial={{ ...base, lp: { ...base.lp, blocks } }} />);
      const press = (name: string | RegExp) =>
        userEvent.click(screen.getByRole('button', { name }));
      expect(group()?.nextElementSibling).toBe(
        screen.getByRole('group', { name: '見た目のセット' }),
      );
      expect(await screen.findByText('ロゴの色を読み取れませんでした')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/ar/p1/image-2.png', expect.anything());
      await press(/^開始ボタン/);
      expect(group()).toBeNull();
      await press('ページ全体');
      expect(group()).not.toBeNull();
      for (const name of ['image-2.png', 'image-3.png']) {
        await press(`ロゴ: ${name}`);
        await press('2 番目を削除');
      }
      await press('ページ全体');
      expect(group()).toBeNull();
      expect(screen.getByRole('group', { name: '見た目のセット' })).toBeInTheDocument();
      vi.unstubAllGlobals();
    },
  );

  it('見た目のセット: 部品を選んでいないときだけ、全体の見た目の上に出し、押すと下の欄も変わる', async () => {
    render(<Harness />);
    const themes = screen.getByRole('group', { name: '見た目のセット' });
    const look = screen.getByRole('group', { name: '全体の見た目' });
    expect(themes.nextElementSibling).toBe(look);
    fireEvent.change(within(look).getByLabelText('文字の色'), { target: { value: '#FF' } });
    expect(within(look).getByLabelText('文字の色')).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(within(themes).getByRole('button', { name: '海' }));
    expect(within(look).getByLabelText('文字の色')).toHaveValue('#042534');
    expect(within(look).getByLabelText('文字の色')).not.toHaveAttribute('aria-invalid', 'true');
    expect(within(look).getByLabelText('ボタンの角')).toHaveValue('rounded');
    expect(within(themes).getByRole('button', { pressed: true })).toHaveTextContent('海');
    await userEvent.selectOptions(within(look).getByLabelText('書体'), 'mincho');
    expect(within(themes).queryByRole('button', { pressed: true })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /^見出し/ }));
    expect(screen.queryByRole('group', { name: '見た目のセット' })).toBeNull();
  });

  it('見た目のセット: 背景の画像を選ぶ前に押すと、画像を待つのをやめる', async () => {
    render(<Harness uploads={[]} />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    await userEvent.selectOptions(within(look).getByLabelText('背景'), 'image');
    expect(within(look).getByText('背景の画像')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '夜空' }));
    expect(within(look).queryByText('背景の画像')).toBeNull();
    expect(within(look).getByLabelText('背景')).toHaveValue('gradient');
    expect(latest.lp.background).toEqual({ type: 'gradient', from: '#0B1030', to: '#2A2F6B' });
    // いまと同じセットを押し直しても（設定は変わらない）、待つのはやめる
    const before = latest;
    await userEvent.selectOptions(within(look).getByLabelText('背景'), 'image');
    expect(within(look).getByText('背景の画像')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '夜空' }));
    expect(within(look).queryByText('背景の画像')).toBeNull();
    expect(within(look).getByLabelText('背景')).toHaveValue('gradient');
    expect(latest).toBe(before);
  });

  it('背景: 画像トラッキングでは、ぼかしを「かざす画像をぼかす」と呼ぶ', async () => {
    render(<Harness initial={itConfig} uploads={[]} />);
    const kind = within(screen.getByRole('group', { name: '全体の見た目' })).getByLabelText('背景');
    expect([...kind.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '単色',
      'グラデーション',
      'かざす画像をぼかす',
      '画像',
    ]);
    await userEvent.selectOptions(kind, 'blurredPanorama');
    expect(latest.lp.background).toEqual({ type: 'blurredPanorama' });
    expect(latest).toMatchObject({ arType: 'imageTracking', target: itConfig.target });
  });

  it('背景: 360 度背景をゆっくり回すを選び、暗さを直す（lp-turning-scenery.md の R1）', async () => {
    render(<Harness />);
    const look = within(screen.getByRole('group', { name: '全体の見た目' }));
    const note = 'この画面では、景色は止めて見せます';
    expect(look.queryByText(note)).toBeNull();
    await userEvent.selectOptions(look.getByLabelText('背景'), 'turningPanorama');
    expect(latest.lp.background).toEqual({ type: 'turningPanorama', dim: 0.5 });
    expect(look.getByText(note)).toBeInTheDocument();
    expect(look.queryByText('背景の画像')).toBeNull();
    fireEvent.change(look.getByLabelText('暗さ（0〜0.8）'), { target: { value: '0.7' } });
    expect(latest.lp.background).toEqual({ type: 'turningPanorama', dim: 0.7 });
  });

  it('背景: 単色・グラデーション・ぼかし・画像を切り替えて、それぞれの項目を直す', async () => {
    render(<Harness />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    const kind = within(look).getByLabelText('背景');
    expect([...kind.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      '単色',
      'グラデーション',
      '360 度背景をぼかす',
      '360 度背景をゆっくり回す',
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

  it('画像を待つ間に、元に戻すなどで背景が変わったら、変わった背景を出す', async () => {
    const props = {
      uploads: [],
      errors: [],
      selected: null,
      onChange: vi.fn(),
      onUpload: vi.fn(),
      onCutOut: vi.fn(),
    };
    const { rerender } = render(<LpInspector projectId="p1" config={editConfig} {...props} />, {
      wrapper: FoldProvider,
    });
    const kind = screen.getByLabelText('背景');
    await userEvent.selectOptions(kind, 'image');
    expect(kind).toHaveValue('image');
    const background = { type: 'gradient', from: '#000000', to: '#FFFFFF' } as const;
    const next = { ...editConfig, lp: { ...editConfig.lp, background } };
    rerender(<LpInspector projectId="p1" config={next} {...props} />);
    expect(kind).toHaveValue('gradient');
    expect(screen.queryByLabelText('背景の画像')).toBeNull();
    // 元の背景に変わっても、待っていた画像の欄は出し直さない
    rerender(<LpInspector projectId="p1" config={editConfig} {...props} />);
    expect(kind).toHaveValue('solid');
  });

  it('選んでいる番号の部品が無ければ項目を出さない', () => {
    render(<Harness startSelected={9} />);
    expect(screen.queryByRole('group', { name: /番目/ })).toBeNull();
  });

  it('部品の欄の選択肢と、文言・代わりの文の誤り（それぞれの欄の説明に出す）', async () => {
    const longAlt = 'あ'.repeat(61);
    render(
      <Harness
        initial={withBlocks([
          { type: 'heading', text: '見出し', size: 'large' },
          { type: 'text', text: '文' },
          { type: 'list', items: ['一', '二'] },
          { type: 'button', text: '始める' },
          { type: 'image', file: 'image-2.png', width: 'medium', rounded: false, alt: longAlt },
          { type: 'logo', file: 'image-2.png', alt: longAlt },
          { type: 'spacer', size: 'medium' },
        ])}
      />,
    );
    const open = async (index: number) => {
      await userEvent.click(blockList()[index]?.querySelector('button') as HTMLElement);
      return screen.getByRole('group', {
        name: (name) => name.startsWith(`${index + 1} 番目`),
      });
    };
    const optionTexts = (el: HTMLElement) =>
      [...el.querySelectorAll('option')].map((o) => o.textContent);

    let group = await open(0);
    expect(optionTexts(within(group).getByLabelText('大きさ'))).toEqual(['小', '中', '大']);

    group = await open(1);
    const text = within(group).getByLabelText('文言（300 文字まで）');
    fireEvent.change(text, { target: { value: '' } });
    expect(text).toHaveAccessibleDescription('1 文字以上にしてください');

    group = await open(2);
    expect(within(group).getByLabelText('項目（1 行に 1 つ、6 つ・各 60 文字まで）')).toHaveValue(
      '一\n二',
    );

    group = await open(3);
    const button = within(group).getByLabelText('文言（20 文字まで）');
    fireEvent.change(button, { target: { value: '' } });
    expect(button).toHaveAccessibleDescription('1 文字以上にしてください');

    group = await open(4);
    expect(optionTexts(within(group).getByLabelText('幅'))).toEqual(['小', '中', 'いっぱい']);
    expect(within(group).getByLabelText('代わりの文（60 文字まで）')).toHaveAccessibleDescription(
      '60 文字以下にしてください',
    );

    group = await open(5);
    expect(within(group).getByLabelText('代わりの文（60 文字まで）')).toHaveAccessibleDescription(
      '60 文字以下にしてください',
    );

    group = await open(6);
    expect(optionTexts(within(group).getByLabelText('大きさ'))).toEqual(['小', '中', '大']);
  });

  it('全体の見た目の色の誤りは、その欄の説明に出す。背景の種類の欄は、いまの種類を出す', async () => {
    render(<Harness />);
    const look = screen.getByRole('group', { name: '全体の見た目' });
    const kind = within(look).getByLabelText('背景');
    expect(kind).toHaveValue('solid');
    expect(within(look).queryByLabelText('背景の画像')).toBeNull();
    for (const label of ['背景の色', '文字の色', 'ボタンの色']) {
      const field = within(look).getByLabelText(label);
      fireEvent.change(field, { target: { value: 'x' } });
      expect(field).toHaveAccessibleDescription('#RRGGBB の形にしてください');
    }
    await userEvent.selectOptions(kind, 'gradient');
    expect(kind).toHaveValue('gradient');
    for (const label of ['上の色', '下の色']) {
      const field = within(look).getByLabelText(label);
      fireEvent.change(field, { target: { value: 'x' } });
      expect(field).toHaveAccessibleDescription('#RRGGBB の形にしてください');
    }
  });
});

describe('読みにくい色の知らせ', () => {
  const withColors = (lp: Partial<ArConfig['lp']>): ArConfig => ({
    ...editConfig,
    lp: { ...editConfig.lp, background: { type: 'solid', color: '#FFFFFF' }, ...lp },
  });
  const TEXT = '文字と背景の明るさが近く、屋外のスマホなどで読みにくくなります';
  const BUTTON = 'ボタンの文字とボタンの明るさが近く、屋外のスマホなどで読みにくくなります';
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });

  it.each([
    ['360 度', editConfig],
    ['画像トラッキング', itConfig],
  ])('%s: 文字が背景に近いと知らせ、ボタンで文字の色だけを直す', async (_, base) => {
    const user = userEvent.setup();
    render(<Harness initial={{ ...base, lp: withColors({}).lp }} />);
    expect(screen.queryByText(TEXT)).toBeNull();
    type('文字の色', '#FFE45C');
    expect(screen.getByText(TEXT).closest('[aria-live="polite"]')).toHaveClass('hint');
    const before = latest;
    await user.click(screen.getByRole('button', { name: '文字を濃い灰色にする' }));
    expect(latest).toEqual({ ...before, lp: { ...before.lp, textColor: '#222222' } });
    expect(screen.queryByText(TEXT)).toBeNull();
    expect(screen.queryByText(BUTTON)).toBeNull();
  });

  it('ボタンの文字がボタンに近いと知らせ、ボタンの文字の色だけを直す', async () => {
    const user = userEvent.setup();
    render(
      <Harness initial={withColors({ buttonColor: '#1A1A2E', buttonTextColor: '#333333' })} />,
    );
    expect(screen.getByText(BUTTON)).toBeInTheDocument();
    expect(screen.queryByText(TEXT)).toBeNull();
    const before = latest;
    await user.click(screen.getByRole('button', { name: 'ボタンの文字を白にする' }));
    expect(latest).toEqual({ ...before, lp: { ...before.lp, buttonTextColor: '#FFFFFF' } });
    expect(screen.queryByText(BUTTON)).toBeNull();
  });

  it('模様を敷いて読みにくくなったら直せて、模様は残る。ボタンの色の書きかけでは知らせない（lp-pattern.md の R6）', async () => {
    render(
      <Harness
        initial={withColors({
          background: { type: 'solid', color: '#FFFFFF' },
          textColor: '#5E5E5E',
          buttonColor: '#222222',
        })}
      />,
    );
    expect(screen.queryByText(TEXT)).toBeNull();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '背景の模様' }), '水玉');
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    const button = screen.getByLabelText('ボタンの色');
    fireEvent.change(button, { target: { value: '#FF' } });
    expect(button).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(TEXT)).toBeNull();
    fireEvent.change(button, { target: { value: '#222222' } });
    await userEvent.click(screen.getByRole('button', { name: '文字を濃い灰色にする' }));
    expect(latest.lp).toMatchObject({ textColor: '#222222', pattern: 'dots' });
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it('模様を替えて知らせが消えても、その高さを残し、文字の色を直したら残さない（lp-editor-style-samples.md の R3。縮むと見本の位置がずれる）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      const content = this.textContent?.includes(TEXT) ? 108 : 0;
      return Math.max(content, Number.parseFloat(this.style.minHeight) || 0);
    });
    render(<Harness initial={withColors({ textColor: '#5E5E5E', buttonColor: '#222222' })} />);
    const pattern = screen.getByRole('combobox', { name: '背景の模様' });
    await userEvent.selectOptions(pattern, '水玉');
    const kept = screen.getByText(TEXT).closest('[aria-live="polite"]')?.parentElement;
    expect(kept).toHaveStyle({ minHeight: '108px' });
    await userEvent.selectOptions(pattern, 'なし');
    expect(screen.queryByText(TEXT)).toBeNull();
    expect(kept).toHaveStyle({ minHeight: '108px' });
    type('文字の色', '#222222');
    expect(kept).toHaveStyle({ minHeight: '0px' });
  });

  it('模様のせいで直す色が無ければ、模様を「なし」にすることも出す（lp-pattern.md の R6）', async () => {
    render(
      <Harness
        initial={withColors({
          background: { type: 'gradient', from: '#0A3F73', to: '#12708F' },
          textColor: '#FFFFFF',
          buttonColor: '#FFD23F',
        })}
      />,
    );
    expect(screen.queryByText(TEXT)).toBeNull();
    const field = screen.getByRole('combobox', { name: '背景の模様' });
    await userEvent.selectOptions(field, '水玉');
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    expect(
      screen.getByText(
        'この背景では、どの文字の色でも読みにくさが残ります。背景の模様を「なし」にするか、背景（グラデーションは上と下の両方）を、もっと明るい色か暗い色にしてください',
      ),
    ).toBeInTheDocument();
    await userEvent.selectOptions(field, 'なし');
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it('グラデーションの色が離れすぎていれば、直すボタンの代わりに背景の直し方を出す', () => {
    render(
      <Harness
        initial={withColors({
          background: { type: 'gradient', from: '#000000', to: '#FFFFFF' },
          textColor: '#FFFFFF',
        })}
      />,
    );
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    expect(
      screen.getByText(
        'この背景では、どの文字の色でも読みにくさが残ります。背景（グラデーションは上と下の両方）を、もっと明るい色か暗い色にしてください',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^文字を/ })).toBeNull();
  });

  it('色の書きかけと画像の背景では文字の知らせを出さず、ボタンの文字は知らせる', () => {
    render(
      <Harness
        initial={withColors({
          background: { type: 'image', file: 'image-1.png', dim: 0 },
          textColor: '#FFFFFF',
          buttonColor: '#FFFFFF',
          buttonTextColor: '#FFFFFF',
        })}
      />,
    );
    expect(screen.queryByText(TEXT)).toBeNull();
    expect(screen.getByText(BUTTON)).toBeInTheDocument();
    type('ボタンの文字の色', '#FF');
    expect(screen.queryByText(BUTTON)).toBeNull();
  });

  it('文字の色に触れなくても、背景を変えて読みにくくなれば知らせ、書きかけの間は消す', async () => {
    const user = userEvent.setup();
    render(<Harness initial={withColors({ textColor: '#14213D' })} />);
    expect(screen.queryByText(TEXT)).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: '背景' }), 'gradient');
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    type('文字の色', '#FF');
    expect(screen.queryByText(TEXT)).toBeNull();
    type('文字の色', '#14213D');
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    type('上の色', '#FF');
    expect(screen.queryByText(TEXT)).toBeNull();
  });

  it('image-cutout.md の R1・R2: ロゴと画像の欄だけに「背景を透明にする」を出し、できた画像を選ぶ', async () => {
    const file = 'image-2.png';
    const blocks: LpBlock[] = [
      { type: 'logo', file, alt: '' },
      { type: 'image', file, width: 'medium', rounded: false, alt: '' },
      {
        type: 'photos',
        photos: [
          { file, caption: '' },
          { file, caption: '' },
        ],
      },
    ];
    const added = { file: 'image-3.png', width: 9, height: 9, bytes: 1 };
    const uploads = [...editUploads, added];
    const button = () => screen.queryByRole('button', { name: '背景を透明にする' });
    for (const [index, type] of blocks.entries()) {
      const onCutOut = vi.fn(async () => added);
      const view = render(
        <Harness
          initial={withBlocks(blocks)}
          uploads={uploads}
          startSelected={index}
          onCutOut={onCutOut}
        />,
      );
      if (type.type === 'photos') {
        expect(button()).toBeNull();
      } else {
        await userEvent.click(button() as HTMLElement);
        expect(onCutOut).toHaveBeenCalledWith(file, false);
        expect(latest.lp.blocks[index]).toEqual({ ...type, file: 'image-3.png' });
      }
      view.unmount();
    }
    const background = { type: 'image', file, dim: 0.3 } as const;
    render(
      <Harness initial={{ ...editConfig, lp: { ...editConfig.lp, background } } as ArConfig} />,
    );
    expect(screen.getByLabelText('背景の画像')).toHaveValue(file);
    expect(button()).toBeNull();
  });
});
