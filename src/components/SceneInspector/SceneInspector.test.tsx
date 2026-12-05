import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { DEFAULT_SKY, draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import {
  SceneHierarchy,
  type SceneSection,
  type SceneSelection,
  SHAPE_NAMES,
} from '../SceneHierarchy/SceneHierarchy';
import { SceneInspector } from './SceneInspector';

let latest: Ar360Config = editConfig;

function Harness({
  initial = editConfig,
  uploads = editUploads,
  original = initial.background,
  onUpload = vi.fn(),
  start = null,
}: {
  initial?: Ar360Config;
  uploads?: UploadedImage[];
  original?: Ar360Config['background'] | null;
  onUpload?: (file: File) => Promise<UploadedImage>;
  start?: SceneSelection | null;
}) {
  const [config, setConfig] = useState(initial);
  const [selection, setSelection] = useState<SceneSelection | null>(start);
  latest = config;
  return (
    <>
      <SceneHierarchy
        config={config}
        selection={selection}
        onSelect={setSelection}
        onChange={setConfig}
      />
      <SceneInspector
        config={config}
        uploads={uploads}
        errors={draftErrors(config, uploads)}
        originalBackground={original}
        selection={selection}
        onChange={setConfig}
        onUpload={onUpload}
      />
    </>
  );
}

const optionTexts = (el: HTMLElement) =>
  [...el.querySelectorAll('option')].map((o) => o.textContent);
const object = (index: number): SceneSelection => ({ kind: 'object', index });
const section = (name: SceneSection): SceneSelection => ({ kind: 'section', section: name });

describe('SceneInspector', () => {
  it('選んだオブジェクトの形・色・ラベル・大きさを直す', async () => {
    render(<Harness start={object(1)} />);
    const group = screen.getByRole('group', { name: '2. 円すい' });
    expect(optionTexts(within(group).getByLabelText('形'))).toEqual(Object.values(SHAPE_NAMES));
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'torus');
    fireEvent.change(
      within(screen.getByRole('group', { name: '2. ドーナツ' })).getByLabelText('色'),
      { target: { value: '#00AA88' } },
    );
    const scale = screen.getByLabelText('大きさ（0.2〜3 倍）');
    expect(scale).toHaveValue(2);
    fireEvent.change(scale, { target: { value: '3.5' } });
    expect(scale).toHaveAccessibleDescription('3 以下にしてください');
    fireEvent.change(scale, { target: { value: '1.5' } });
    await userEvent.type(screen.getByLabelText('ラベル（12 文字まで）'), '星');
    expect(latest.objects[1]).toEqual({
      shape: 'torus',
      color: '#00AA88',
      label: '星',
      scale: 1.5,
      height: 1,
    });
    expect(latest.objects[0]).toEqual(editConfig.objects[0]);
    expect(latest.layout).toEqual(editConfig.layout);
  });

  it('位置は X・Y・Z（m）で出し、直すと「個別に指定」になって方角・距離・高さに直る', async () => {
    // ring・距離 6・4 個: 2 つ目は右（方角 90 度）、高さ 1
    render(<Harness start={object(1)} />);
    const x = screen.getByLabelText('X（右が +）');
    const y = screen.getByLabelText('Y（上が +）');
    const z = screen.getByLabelText('Z（手前が +）');
    expect([x, y, z].map((el) => (el as HTMLInputElement).valueAsNumber)).toEqual([6, 1, 0]);
    expect(screen.getByText(/体験する人が原点/)).toBeInTheDocument();
    fireEvent.change(x, { target: { value: '3' } });
    expect(latest.layout).toEqual({ type: 'manual' });
    expect(latest.objects[1]).toMatchObject({ azimuth: 90, distance: 3, height: 1 });
    fireEvent.change(z, { target: { value: '-4' } });
    expect(latest.objects[1]).toMatchObject({ azimuth: 36.9, distance: 5 });
    fireEvent.change(y, { target: { value: '9' } });
    expect(latest.objects[1]).toMatchObject({ height: 5 });
    expect(y).toHaveValue(5);
    // 1 m より近くは 1 m で止まる
    fireEvent.change(z, { target: { value: '0' } });
    fireEvent.change(x, { target: { value: '0.5' } });
    expect(latest.objects[1]).toMatchObject({ azimuth: 90, distance: 1 });
    // 空にした途中では動かさない
    const before = latest;
    fireEvent.change(x, { target: { value: '' } });
    expect(latest).toBe(before);
    // 他のオブジェクトは見えていた位置のまま
    expect(latest.objects[0]).toMatchObject({ azimuth: 0, distance: 6 });
    expect(latest.objects[2]).toMatchObject({ azimuth: 180, distance: 6 });
  });

  it('向き（度）と自転。向きは -180〜180 度に収まり、空にした途中では変えない', async () => {
    render(<Harness start={object(0)} />);
    const ry = screen.getByLabelText('Y の向き');
    expect(ry).toHaveValue(0);
    fireEvent.change(ry, { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('X の向き'), { target: { value: '200' } });
    fireEvent.change(screen.getByLabelText('Z の向き'), { target: { value: '-30' } });
    expect(latest.objects[0]).toMatchObject({ rotation: { x: -160, y: 90, z: -30 } });
    const before = latest;
    fireEvent.change(ry, { target: { value: '' } });
    expect(latest).toBe(before);
    const spin = screen.getByRole('checkbox', { name: '自転する' });
    expect(spin).toBeChecked();
    await userEvent.click(spin);
    expect(latest.objects[0]).toMatchObject({ spin: false });
    expect(spin).not.toBeChecked();
    await userEvent.click(spin);
    expect(latest.objects[0]).toMatchObject({ spin: true });
  });

  it('大きさが無いオブジェクトは 1 を出す。範囲外の番号なら何も出さない', () => {
    const { unmount } = render(<Harness start={object(0)} />);
    expect(screen.getByLabelText('大きさ（0.2〜3 倍）')).toHaveValue(1);
    unmount();
    const { container } = render(<Harness start={object(9)} />);
    expect(container.querySelector('fieldset')).toBeNull();
  });
  it('並べ方: 型を選び直し、型ごとの項目を直す', async () => {
    render(<Harness start={section('layout')} />);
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
    render(<Harness start={section('background')} />);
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
    render(
      <Harness
        initial={sky}
        uploads={[]}
        original={null}
        onUpload={onUpload}
        start={section('background')}
      />,
    );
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
    render(<Harness start={section('features')} />);
    const features = () => screen.getByRole('group', { name: '機能' });
    expect(
      within(features())
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual(['見つけるゲーム', '立体音響', '花火', '歩いて近づく']);
    await userEvent.click(screen.getByRole('button', { name: '体験中の UI' }));
    expect(screen.queryByRole('group', { name: '機能' })).toBeNull();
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
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    await userEvent.click(within(features()).getByRole('checkbox', { name: '花火' }));
    await userEvent.click(within(features()).getByRole('checkbox', { name: '見つけるゲーム' }));
    await userEvent.click(screen.getByRole('button', { name: '体験中の UI' }));
    for (const [label, value] of [
      ['目盛り', 'top'],
      ['背景の切り替え', 'bottom'],
      ['正面をそろえる', 'top'],
      ['見つけた数', 'bottom'],
    ] as const) {
      await userEvent.selectOptions(
        within(screen.getByRole('group', { name: '体験中の UI' })).getByLabelText(label),
        value,
      );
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
    expect(screen.queryByText(/だけ出せます/)).toBeNull();
  });
});
