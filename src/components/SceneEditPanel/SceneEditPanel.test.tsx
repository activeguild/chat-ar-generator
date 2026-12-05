import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { DEFAULT_SKY, draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { SceneEditPanel, SHAPE_NAMES } from './SceneEditPanel';

let latest: Ar360Config = editConfig;

function Harness({
  initial = editConfig,
  uploads = editUploads,
  original = initial.background,
  onUpload = vi.fn(),
  startSelected = null,
}: {
  initial?: Ar360Config;
  uploads?: UploadedImage[];
  original?: Ar360Config['background'] | null;
  onUpload?: (file: File) => Promise<UploadedImage>;
  startSelected?: number | null;
}) {
  const [config, setConfig] = useState(initial);
  const [selected, setSelected] = useState<number | null>(startSelected);
  latest = config;
  return (
    <SceneEditPanel
      config={config}
      uploads={uploads}
      errors={draftErrors(config, uploads)}
      originalBackground={original}
      selected={selected}
      onSelect={setSelected}
      onChange={setConfig}
      onUpload={onUpload}
    />
  );
}

const objectsGroup = () => screen.getByRole('group', { name: 'オブジェクト' });
const objectNames = () =>
  within(objectsGroup())
    .getAllByRole('listitem')
    .map((li) => li.textContent);
const optionTexts = (el: HTMLElement) =>
  [...el.querySelectorAll('option')].map((o) => o.textContent);

describe('SceneEditPanel', () => {
  it('オブジェクトの一覧（ラベルが無ければ形の名前）と案内', () => {
    render(<Harness />);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D']);
    expect(objectsGroup()).toHaveTextContent(
      'プレビューで押して選び、ドラッグで方角と高さを動かせます',
    );
    expect(Object.keys(SHAPE_NAMES)).toEqual([
      'torusKnot',
      'icosahedron',
      'octahedron',
      'torus',
      'dodecahedron',
      'cone',
      'box',
      'sphere',
      'tetrahedron',
    ]);
  });

  it('選んだオブジェクトの形・色・ラベル・大きさ・高さを直す。型の並べ方では方角・距離は出さない', async () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: '選んだものを削除' })).toBeDisabled();
    const second = screen.getByRole('button', { name: '2. 円すい' });
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    const group = screen.getByRole('group', { name: '2. 円すい' });
    expect(optionTexts(within(group).getByLabelText('形'))).toEqual(Object.values(SHAPE_NAMES));
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'torus');
    fireEvent.change(
      within(screen.getByRole('group', { name: '2. ドーナツ' })).getByLabelText('色'),
      {
        target: { value: '#00AA88' },
      },
    );
    const scale = screen.getByLabelText('大きさ（0.2〜3）');
    expect(scale).toHaveValue(2);
    fireEvent.change(scale, { target: { value: '1.5' } });
    const height = screen.getByLabelText('高さ（-2〜5 m）');
    expect(height).toHaveValue(1);
    fireEvent.change(height, { target: { value: '6' } });
    expect(height).toHaveAccessibleDescription('5 以下にしてください');
    await userEvent.type(screen.getByLabelText('ラベル（12 文字まで）'), '星');
    expect(latest.objects[1]).toEqual({
      shape: 'torus',
      color: '#00AA88',
      label: '星',
      scale: 1.5,
      height: 6,
    });
    expect(latest.objects[0]).toEqual(editConfig.objects[0]);
    expect(screen.queryByLabelText('方角（0〜359.9 度）')).toBeNull();
    expect(screen.getByText(/方角と距離は並べ方で決まります/)).toBeInTheDocument();
  });

  it('大きさ・高さが無いオブジェクトは 1 と 0 を出す', async () => {
    render(<Harness startSelected={0} />);
    expect(screen.getByLabelText('大きさ（0.2〜3）')).toHaveValue(1);
    expect(screen.getByLabelText('高さ（-2〜5 m）')).toHaveValue(0);
  });

  it('「個別に指定」では方角・距離を直せる（無い値は 0 と 5 を出す）', async () => {
    const manual: Ar360Config = {
      ...editConfig,
      layout: { type: 'manual' },
      objects: [
        { shape: 'box', color: '#FFFFFF', label: '', azimuth: 30, distance: 4 },
        { shape: 'box', color: '#FFFFFF', label: '' },
      ],
    };
    render(<Harness initial={manual} startSelected={0} />);
    const azimuth = screen.getByLabelText('方角（0〜359.9 度）');
    expect(azimuth).toHaveValue(30);
    fireEvent.change(azimuth, { target: { value: '45.5' } });
    fireEvent.change(screen.getByLabelText('距離（1〜20 m）'), { target: { value: '21' } });
    expect(latest.objects[0]).toMatchObject({ azimuth: 45.5, distance: 21 });
    expect(screen.getByLabelText('距離（1〜20 m）')).toHaveAccessibleDescription(
      '20 以下にしてください',
    );
    fireEvent.change(screen.getByLabelText('距離（1〜20 m）'), { target: { value: '4' } });
    await userEvent.click(screen.getByRole('button', { name: '2. 立方体' }));
    expect(screen.getByLabelText('方角（0〜359.9 度）')).toHaveValue(0);
    expect(screen.getByLabelText('距離（1〜20 m）')).toHaveValue(5);
    expect(screen.getByLabelText('方角（0〜359.9 度）')).toHaveAccessibleDescription(
      '配置が manual のときは必須です',
    );
  });

  it('足すと最後に入って選ばれ、12 個で押せない。削除は選んだものを消し、1 個なら押せない', async () => {
    render(<Harness />);
    const add = screen.getByRole('button', { name: 'オブジェクトを足す' });
    await userEvent.click(add);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D', '5. 球']);
    expect(screen.getByRole('button', { name: '5. 球' })).toHaveAttribute('aria-pressed', 'true');
    for (let i = 0; i < 7; i += 1) await userEvent.click(add);
    expect(latest.objects).toHaveLength(12);
    expect(add).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '12. 球' }));
    const remove = screen.getByRole('button', { name: '選んだものを削除' });
    await userEvent.click(remove);
    expect(latest.objects).toHaveLength(11);
    expect(screen.getByRole('button', { name: '11. 球' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    await userEvent.click(remove);
    expect(objectNames().slice(0, 2)).toEqual(['1. 円すい', '2. C']);
    expect(screen.getByRole('button', { name: '1. 円すい' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('足す物の距離は選んでいる物と同じ', async () => {
    const manual: Ar360Config = {
      ...editConfig,
      layout: { type: 'manual' },
      objects: [
        { shape: 'box', color: '#FFFFFF', label: '', azimuth: 0, distance: 3 },
        { shape: 'box', color: '#FFFFFF', label: '', azimuth: 90, distance: 9 },
      ],
    };
    render(<Harness initial={manual} startSelected={1} />);
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    expect(latest.objects[2]).toMatchObject({ azimuth: 0, distance: 9, height: 0 });
  });

  it('1 個のときは削除を押せない', () => {
    render(
      <Harness
        initial={{ ...editConfig, objects: [editConfig.objects[0] as never] }}
        startSelected={0}
      />,
    );
    expect(screen.getByRole('button', { name: '選んだものを削除' })).toBeDisabled();
  });

  it('並べ方: 型を選び直し、型ごとの項目を直す', async () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: '並べ方' });
    const kind = within(group).getByLabelText('並べ方');
    expect(optionTexts(kind)).toEqual([
      'ぐるり一周',
      '前方に弧',
      '正面に並べる',
      'ばらばら',
      '個別に指定',
    ]);
    fireEvent.change(within(group).getByLabelText('距離（1〜20 m）'), { target: { value: '8' } });
    expect(latest.layout).toEqual({ type: 'ring', distance: 8 });
    await userEvent.selectOptions(kind, 'arc');
    fireEvent.change(within(group).getByLabelText('広がり（30〜330 度）'), {
      target: { value: '200' },
    });
    expect(latest.layout).toEqual({ type: 'arc', distance: 8, width: 200 });
    await userEvent.selectOptions(kind, 'scatter');
    fireEvent.change(within(group).getByLabelText('ばらつきの種（0〜999999）'), {
      target: { value: '42' },
    });
    expect(latest.layout).toEqual({ type: 'scatter', distance: 8, seed: 42 });
    expect(within(group).queryByLabelText('広がり（30〜330 度）')).toBeNull();
    await userEvent.selectOptions(kind, 'manual');
    expect(latest.layout).toEqual({ type: 'manual' });
    expect(latest.objects.every((o) => o.azimuth !== undefined && o.distance !== undefined)).toBe(
      true,
    );
    expect(within(group).queryByLabelText('距離（1〜20 m）')).toBeNull();
    expect(within(group).queryByLabelText('ばらつきの種（0〜999999）')).toBeNull();
  });

  it('背景: 画像を選び直す・自動生成へ切り替えて空や山を直す', async () => {
    render(<Harness />);
    const group = screen.getByRole('group', { name: '背景' });
    const kind = within(group).getByLabelText('背景');
    expect(optionTexts(kind)).toEqual(['自動生成（空と山並み）', '360 度画像']);
    const picker = within(group).getByLabelText('360 度画像');
    expect(picker).toHaveValue('image-1.jpg');
    await userEvent.selectOptions(picker, 'image-2.png');
    expect(latest.background).toEqual({ type: 'image', file: 'image-2.png' });
    await userEvent.selectOptions(kind, 'procedural');
    expect(latest.background).toEqual(DEFAULT_SKY);
    expect(within(group).queryByLabelText('360 度画像')).toBeNull();
    const colors: [string, string][] = [
      ['空の上', '#000001'],
      ['空の中ほど', '#000002'],
      ['地平線', '#000003'],
      ['遠くの山', '#000004'],
      ['近くの山', '#000005'],
      ['地面', '#000006'],
      ['地面の線', '#000007'],
    ];
    for (const [label, value] of colors) {
      fireEvent.change(within(group).getByLabelText(label), { target: { value } });
    }
    fireEvent.change(within(group).getByLabelText('星の数（0〜800）'), {
      target: { value: '900' },
    });
    fireEvent.change(within(group).getByLabelText('太陽・月の方角（0〜359 度）'), {
      target: { value: '90' },
    });
    const celestial = within(group).getByLabelText('太陽・月');
    expect(optionTexts(celestial)).toEqual(['太陽', '月', '出さない']);
    await userEvent.selectOptions(celestial, 'sun');
    expect(latest.background).toEqual({
      type: 'procedural',
      sky: { top: '#000001', middle: '#000002', horizon: '#000003' },
      stars: 900,
      celestial: 'sun',
      celestialAzimuth: 90,
      mountains: { far: '#000004', near: '#000005' },
      ground: '#000006',
      gridLine: '#000007',
    });
    expect(within(group).getByLabelText('星の数（0〜800）')).toHaveAccessibleDescription(
      '800 以下にしてください',
    );
    // 画像へ戻すと、編集を始めたときの画像に戻る
    await userEvent.selectOptions(kind, 'image');
    expect(latest.background).toEqual({ type: 'image', file: 'image-1.jpg' });
  });

  it('画像が 1 枚も無ければ、画像の背景はアップロードしてから切り替わる', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-1.png', width: 9, height: 9, bytes: 1 }));
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} uploads={[]} original={null} onUpload={onUpload} />);
    const group = screen.getByRole('group', { name: '背景' });
    const kind = within(group).getByLabelText('背景');
    await userEvent.selectOptions(kind, 'image');
    expect(kind).toHaveValue('image');
    expect(latest.background).toEqual(DEFAULT_SKY);
    expect(within(group).queryByLabelText('空の上')).toBeNull();
    await userEvent.upload(
      within(group).getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(latest.background).toEqual({ type: 'image', file: 'image-1.png' }),
    );
    expect(onUpload).toHaveBeenCalledWith(expect.any(File), 'background');
    expect(kind).toHaveValue('image');
  });

  it('機能と体験中の UI。組み合わせの決まりに合わないときは理由を出す', async () => {
    render(<Harness />);
    const features = screen.getByRole('group', { name: '機能' });
    expect(
      within(features)
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['見つけるゲーム', '立体音響', '花火', '歩いて近づく']);
    const ui = screen.getByRole('group', { name: '体験中の UI' });
    expect(
      ['目盛り', '背景の切り替え', '音のボタン', '正面をそろえる', '見つけた数'].map((label) =>
        optionTexts(within(ui).getByLabelText(label)),
      ),
    ).toEqual(Array(5).fill(['出さない', '上', '下']));
    await userEvent.selectOptions(within(ui).getByLabelText('音のボタン'), 'top');
    expect(within(ui).getByLabelText('音のボタン')).toHaveAccessibleDescription(
      '音のボタンは立体音響か花火を ON にしたときだけ出せます',
    );
    await userEvent.click(within(ui).getByRole('checkbox', { name: '照準を出す' }));
    expect(
      within(ui).getByText('見つけた数・照準は見つけるゲームを ON にしたときだけ出せます'),
    ).toHaveClass('error');
    await userEvent.click(within(features).getByRole('checkbox', { name: '花火' }));
    await userEvent.click(within(features).getByRole('checkbox', { name: '見つけるゲーム' }));
    for (const [label, value] of [
      ['目盛り', 'top'],
      ['背景の切り替え', 'bottom'],
      ['正面をそろえる', 'top'],
      ['見つけた数', 'bottom'],
    ] as const) {
      await userEvent.selectOptions(within(ui).getByLabelText(label), value);
    }
    expect(latest.features).toEqual({
      findGame: true,
      spatialAudio: false,
      fireworks: true,
      walking: false,
    });
    expect(latest.ui).toEqual({
      compass: 'top',
      viewToggle: 'bottom',
      sound: 'top',
      recenter: 'top',
      counter: 'bottom',
      reticle: true,
    });
    expect(draftErrors(latest, editUploads)).toEqual([]);
    expect(within(ui).queryByText(/だけ出せます/)).toBeNull();
  });
});
