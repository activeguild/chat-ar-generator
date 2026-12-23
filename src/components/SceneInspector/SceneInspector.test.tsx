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
        errors={draftErrors(config, uploads, [])}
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
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'プレゼント箱');
    expect(latest.objects[1]).toMatchObject({ shape: 'gift' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'クリスマスツリー');
    expect(latest.objects[1]).toMatchObject({ shape: 'christmasTree' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'だるま');
    expect(latest.objects[1]).toMatchObject({ shape: 'daruma' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), 'ケーキ');
    expect(latest.objects[1]).toMatchObject({ shape: 'cake' });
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

  it('光らせる。省略は外れた状態で、入れると glow が true、外すと項目ごと消える', async () => {
    render(<Harness start={object(1)} />);
    const glow = screen.getByRole('checkbox', { name: '光らせる' });
    expect(glow).not.toBeChecked();
    await userEvent.click(glow);
    expect(latest.objects[1]).toMatchObject({ glow: true, color: '#00FF00', scale: 2 });
    expect(latest.objects[0]).not.toHaveProperty('glow');
    expect(glow).toBeChecked();
    await userEvent.click(glow);
    // 外したら項目ごと消す（省いたのと同じ。見た目が開いたときと同じなら、変えていない扱いにする）
    expect(latest.objects[1]).not.toHaveProperty('glow');
    expect(latest.objects[1]).toMatchObject({ color: '#00FF00', scale: 2 });
    expect(glow).not.toBeChecked();
  });

  it('光らせた設定のオブジェクトは、チェックが入った状態で出す', () => {
    const objects = editConfig.objects.map((o, i) => (i === 0 ? { ...o, glow: true } : o));
    render(<Harness initial={{ ...editConfig, objects }} start={object(0)} />);
    expect(screen.getByRole('checkbox', { name: '光らせる' })).toBeChecked();
  });

  const gameConfig = {
    ...editConfig,
    features: { ...editConfig.features, findGame: true },
  };
  const DECOY_ERROR = '探す物が 1 つもありません。はずれ（decoy）でない物を 1 つ以上にしてください';

  it('見つけるゲームが ON なら「はずれにする」を選べ、外すと項目ごと消える', async () => {
    render(<Harness initial={gameConfig} start={object(1)} />);
    const decoy = screen.getByRole('checkbox', { name: 'はずれにする' });
    expect(decoy).not.toBeChecked();
    expect(screen.queryByText(/押した物だけが答えになり/)).toBeNull();
    await userEvent.click(decoy);
    expect(latest.objects[1]).toMatchObject({ decoy: true, color: '#00FF00' });
    expect(latest.objects[0]).not.toHaveProperty('decoy');
    expect(
      screen.getByText(
        'はずれがあると、押した物だけが答えになり、見つめても近づいても見つかりません。照準も出ません。ほかの物の後ろに隠れた物は押せないので、離して置いてください',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(DECOY_ERROR)).toBeNull();
    await userEvent.click(decoy);
    expect(latest.objects[1]).not.toHaveProperty('decoy');
  });

  it('最後の探す物をはずれにすると、理由を出す', async () => {
    const objects = gameConfig.objects.map((o, i) => (i === 0 ? o : { ...o, decoy: true }));
    render(<Harness initial={{ ...gameConfig, objects }} start={object(0)} />);
    const decoy = screen.getByRole('checkbox', { name: 'はずれにする' });
    await userEvent.click(decoy);
    expect(screen.getByText(DECOY_ERROR)).toBeInTheDocument();
    await userEvent.click(decoy);
    expect(screen.queryByText(DECOY_ERROR)).toBeNull();
  });

  it('見つけるゲームが OFF なら「はずれにする」は出さず、はずれにしてある物だけ理由つきで残す', async () => {
    const objects = editConfig.objects.map((o, i) => (i === 0 ? { ...o, decoy: true } : o));
    const { unmount } = render(<Harness initial={{ ...editConfig, objects }} start={object(1)} />);
    expect(screen.queryByRole('checkbox', { name: 'はずれにする' })).toBeNull();
    unmount();
    render(<Harness initial={{ ...editConfig, objects }} start={object(0)} />);
    const decoy = screen.getByRole('checkbox', { name: 'はずれにする' });
    expect(decoy).toBeChecked();
    expect(screen.getByText('見つけるゲームが OFF の間は、はずれになりません')).toBeInTheDocument();
    await userEvent.click(decoy);
    expect(screen.queryByRole('checkbox', { name: 'はずれにする' })).toBeNull();
  });

  it('見つけるゲームが ON なら「決めた順番で見つける」を選べ、順番の決まり方を添える（find-game-order.md の R10）', async () => {
    render(<Harness initial={gameConfig} start={section('features')} />);
    const order = screen.getByRole('checkbox', { name: '決めた順番で見つける' });
    expect(order).not.toBeChecked();
    expect(screen.queryByText(/番号が付き/)).toBeNull();
    await userEvent.click(order);
    expect(latest.features).toEqual({ ...gameConfig.features, findOrder: true });
    expect(
      screen.getByText(
        '左の一覧の順に、ラベルに番号が付きます。次の番号の物しか見つからず、ほかの物を押すと順番を案内します',
      ),
    ).toBeInTheDocument();
    await userEvent.click(order);
    expect(latest.features).toEqual({ ...gameConfig.features, findOrder: false });
  });

  it('はずれのある見つけるゲームで順番を選ぶと、理由を出す', async () => {
    const objects = gameConfig.objects.map((o, i) => (i === 0 ? { ...o, decoy: true } : o));
    render(<Harness initial={{ ...gameConfig, objects }} start={section('features')} />);
    await userEvent.click(screen.getByRole('checkbox', { name: '決めた順番で見つける' }));
    expect(
      screen.getByText(
        'はずれのある見つけるゲームでは、見つける順番を決められません。はずれ（decoy）をやめるか、順番（findOrder）を false にしてください',
      ),
    ).toBeInTheDocument();
  });

  it('見つけるゲームが OFF なら順番の欄は出さず、ON にしてあるときだけ、効かないことを添えて残す', async () => {
    const { unmount } = render(<Harness start={section('features')} />);
    expect(screen.queryByRole('checkbox', { name: '決めた順番で見つける' })).toBeNull();
    unmount();
    const features = { ...editConfig.features, findOrder: true };
    render(<Harness initial={{ ...editConfig, features }} start={section('features')} />);
    expect(screen.getByRole('checkbox', { name: '決めた順番で見つける' })).toBeChecked();
    expect(screen.getByText('見つけるゲームが OFF の間は、順番は付きません')).toBeInTheDocument();
  });

  it('周りを回る。省略は「回さない」で、選ぶと orbit に入り、回さないに戻すと項目ごと消える', async () => {
    render(<Harness start={object(1)} />);
    const orbit = screen.getByRole('combobox', { name: '周りを回る' });
    const note = '編集画面では始めの位置に止めて見せます';
    expect(orbit).toHaveValue('none');
    expect(screen.queryByText(note)).toBeNull();
    for (const [label, value] of [
      ['ゆっくり', 'slow'],
      ['ふつう', 'normal'],
      ['はやい', 'fast'],
    ] as const) {
      await userEvent.selectOptions(orbit, label);
      expect(latest.objects[1]).toMatchObject({ orbit: value, color: '#00FF00', scale: 2 });
      expect(latest.objects[0]).not.toHaveProperty('orbit');
      expect(orbit).toHaveValue(value);
      expect(screen.getByText(note)).toBeInTheDocument();
    }
    await userEvent.selectOptions(orbit, '回さない');
    expect(latest.objects[1]).not.toHaveProperty('orbit');
    expect(latest.objects[1]).toMatchObject({ color: '#00FF00', scale: 2 });
    expect(orbit).toHaveValue('none');
    expect(screen.queryByText(note)).toBeNull();
  });

  it('揺れ方。省略は「ふわふわ浮く」で、選ぶと motion に入り、戻すと項目ごと消える（ar360-object-motion.md の R7）', async () => {
    render(<Harness start={object(1)} />);
    const motion = screen.getByRole('combobox', { name: '揺れ方' });
    const note = '「体験の視点」に切り替えると動きを確かめられます';
    expect(motion).toHaveValue('float');
    expect(
      within(motion)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['ふわふわ浮く', '弾む', '左右に揺れる', '脈打つ', '揺れない']);
    expect(screen.queryByText(note)).toBeNull();
    for (const [label, value] of [
      ['弾む', 'bounce'],
      ['左右に揺れる', 'sway'],
      ['脈打つ', 'pulse'],
      ['揺れない', 'still'],
    ] as const) {
      await userEvent.selectOptions(motion, label);
      expect(latest.objects[1]).toMatchObject({ motion: value, color: '#00FF00', scale: 2 });
      expect(latest.objects[0]).not.toHaveProperty('motion');
      expect(motion).toHaveValue(value);
      expect(screen.getByText(note)).toBeInTheDocument();
    }
    await userEvent.selectOptions(motion, 'ふわふわ浮く');
    expect(latest.objects[1]).not.toHaveProperty('motion');
    expect(latest.objects[1]).toMatchObject({ color: '#00FF00', scale: 2 });
    expect(motion).toHaveValue('float');
    expect(screen.queryByText(note)).toBeNull();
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
      '正面に弧',
      '正面に集める',
      'ばらばら',
      'らせん',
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
    await userEvent.selectOptions(kind, 'spiral');
    expect(latest.layout).toEqual({ type: 'spiral', distance: 8 });
    expect(within(group).getByLabelText('距離（1〜20 m）')).toHaveValue(8);
    expect(within(group).queryByLabelText('ばらつきの種（0〜999999）')).toBeNull();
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
    expect(optionTexts(kind)).toEqual(['自動（山/街/海）', '360 度画像']);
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
    fireEvent.change(within(group).getByLabelText('太陽・月・虹の方角（0〜359 度）'), {
      target: { value: '90' },
    });
    const celestial = within(group).getByLabelText('太陽・月・虹');
    expect(optionTexts(celestial)).toEqual(['太陽', '月', '虹', '出さない']);
    // 虹も太陽・月と同じ欄で選ぶ（決定 255）
    await userEvent.selectOptions(celestial, 'rainbow');
    expect(latest.background).toMatchObject({ celestial: 'rainbow', celestialAzimuth: 90 });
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

  it('空のセット（editor-sky-set.md）: 自動生成の背景のときだけ出し、押すと空・山・地面の欄がまとめて変わり、誤りも消える', async () => {
    const typing = { ...editConfig, background: { ...DEFAULT_SKY, ground: '#FF' } };
    render(<Harness initial={typing} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    expect(within(group).getByLabelText('地面')).toBeInvalid();
    await userEvent.click(within(group).getByRole('button', { name: '夕焼け' }));
    expect(within(group).getByLabelText('空の上')).toHaveValue('#3B3F86');
    expect(within(group).getByLabelText('地面')).toHaveValue('#5A3B4C');
    expect(within(group).getByLabelText('地面')).toBeValid();
    expect(within(group).getByLabelText('太陽・月・虹')).toHaveValue('sun');
    await userEvent.selectOptions(within(group).getByLabelText('背景'), 'image');
    expect(within(group).queryByRole('button', { name: '夕焼け' })).toBeNull();
  });

  it('空のセット: 画像を選ぶのを待つ間は出さず、自動に戻すとまた出る', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} uploads={[]} original={null} start={section('background')} />);
    const kind = within(screen.getByRole('group', { name: '背景' })).getByLabelText('背景');
    const sets = () => screen.queryByRole('list', { name: '空のセット' });
    await userEvent.selectOptions(kind, 'image');
    expect(latest.background).toEqual(DEFAULT_SKY);
    expect(sets()).toBeNull();
    await userEvent.selectOptions(kind, 'procedural');
    expect(sets()).toBeInTheDocument();
  });

  it('空のセット: 画像の背景から初めて自動に切り替えると、「月夜」が選んだ見た目になる', async () => {
    render(<Harness start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    await userEvent.selectOptions(within(group).getByLabelText('背景'), 'procedural');
    expect(
      within(group)
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent),
    ).toEqual(['月夜']);
  });

  it('空のセット: LP に 360 度背景をぼかして敷いているときだけ、LP も変わると書く', () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    const { unmount } = render(<Harness initial={sky} start={section('background')} />);
    expect(screen.queryByText(/LP の背景も変わります/)).toBeNull();
    unmount();
    const blurred = { ...sky, lp: { ...sky.lp, background: { type: 'blurredPanorama' as const } } };
    render(<Harness initial={blurred} start={section('background')} />);
    expect(screen.getByText(/LP の背景も変わります/)).toBeInTheDocument();
  });

  it('地面の種類（sea-background.md の R5）: 海にすると海の色の欄に替わり、戻すと前の山と地面の色に戻る', async () => {
    const land = ['遠くの山', '近くの山', '地面', '地面の線'];
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    const surface = within(group).getByLabelText('地面の種類');
    expect(optionTexts(surface)).toEqual(['地面', '海']);
    expect(surface).toHaveValue('none');
    expect(within(group).queryByLabelText('海の色')).toBeNull();
    await userEvent.selectOptions(surface, 'sea');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      water: { type: 'sea', color: '#17608F', waveColor: '#CFEFFA' },
    });
    for (const label of land) expect(within(group).queryByLabelText(label)).toBeNull();
    fireEvent.change(within(group).getByLabelText('海の色'), { target: { value: '#005060' } });
    fireEvent.change(within(group).getByLabelText('波の色'), { target: { value: '#EEFFFF' } });
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      water: { type: 'sea', color: '#005060', waveColor: '#EEFFFF' },
    });
    for (const label of ['海の色', '波の色']) {
      fireEvent.change(within(group).getByLabelText(label), { target: { value: '#FF' } });
      expect(within(group).getByLabelText(label)).toHaveAccessibleDescription(
        '#RRGGBB の形にしてください',
      );
    }
    await userEvent.selectOptions(surface, 'none');
    expect(latest.background).toEqual({ ...DEFAULT_SKY, water: { type: 'none' } });
    expect(within(group).getByLabelText('地面')).toHaveValue(DEFAULT_SKY.ground);
    for (const label of land) expect(within(group).getByLabelText(label)).toBeInTheDocument();
    expect(within(group).queryByLabelText('海の色')).toBeNull();
    expect(within(group).queryByLabelText('波の色')).toBeNull();
  });

  it('海にしても、誤りのある山と地面の欄は直せるように残す（sea-background.md の決定 6）', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    for (const label of ['遠くの山', '近くの山', '地面', '地面の線']) {
      fireEvent.change(within(group).getByLabelText(label), { target: { value: '#FF' } });
      await userEvent.selectOptions(within(group).getByLabelText('地面の種類'), 'sea');
      const field = within(group).getByLabelText(label);
      expect(field).toHaveAccessibleDescription('#RRGGBB の形にしてください');
      fireEvent.change(field, { target: { value: '#FF0000' } });
      expect(within(group).queryByLabelText(label)).toBeNull();
      await userEvent.selectOptions(within(group).getByLabelText('地面の種類'), 'none');
    }
  });

  it('遠くの景色（city-background.md の R4）: 街並みにすると街並みの欄に替わり、戻すと前の山の色に戻る', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    const view = within(group).getByLabelText('遠くの景色');
    expect(optionTexts(view)).toEqual(['山並み', '街並み']);
    expect(view).toHaveValue('none');
    expect(within(group).queryByLabelText('ビルの色')).toBeNull();
    await userEvent.selectOptions(view, 'city');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      skyline: { type: 'city', color: '#1B2340', windowColor: '#FFD98A' },
    });
    for (const label of ['遠くの山', '近くの山']) {
      expect(within(group).queryByLabelText(label)).toBeNull();
    }
    for (const label of ['地面', '地面の線']) {
      expect(within(group).getByLabelText(label)).toBeInTheDocument();
    }
    fireEvent.change(within(group).getByLabelText('ビルの色'), { target: { value: '#101820' } });
    fireEvent.change(within(group).getByLabelText('窓の明かり'), { target: { value: '#FFEECC' } });
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      skyline: { type: 'city', color: '#101820', windowColor: '#FFEECC' },
    });
    for (const label of ['ビルの色', '窓の明かり']) {
      fireEvent.change(within(group).getByLabelText(label), { target: { value: '#FF' } });
      expect(within(group).getByLabelText(label)).toHaveAccessibleDescription(
        '#RRGGBB の形にしてください',
      );
    }
    await userEvent.selectOptions(view, 'none');
    expect(latest.background).toEqual({ ...DEFAULT_SKY, skyline: { type: 'none' } });
    expect(within(group).getByLabelText('遠くの山')).toHaveValue(DEFAULT_SKY.mountains.far);
    expect(within(group).getByLabelText('近くの山')).toHaveValue(DEFAULT_SKY.mountains.near);
    expect(within(group).queryByLabelText('ビルの色')).toBeNull();
    expect(within(group).queryByLabelText('窓の明かり')).toBeNull();
    // 選び直すと既定の色から始まる（決定 8）
    await userEvent.selectOptions(view, 'city');
    expect(within(group).getByLabelText('ビルの色')).toHaveValue('#1B2340');
    expect(within(group).getByLabelText('窓の明かり')).toHaveValue('#FFD98A');
  });

  it('海と街並みは一緒に選べ、山と地面の欄はどれも隠れる（city-background.md の R3・R4）', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    await userEvent.selectOptions(within(group).getByLabelText('地面の種類'), 'sea');
    const view = within(group).getByLabelText('遠くの景色');
    expect(optionTexts(view)).toEqual(['水平線だけ', '街並み']);
    await userEvent.selectOptions(view, 'city');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      water: { type: 'sea', color: '#17608F', waveColor: '#CFEFFA' },
      skyline: { type: 'city', color: '#1B2340', windowColor: '#FFD98A' },
    });
    for (const label of ['遠くの山', '近くの山', '地面', '地面の線']) {
      expect(within(group).queryByLabelText(label)).toBeNull();
    }
    fireEvent.change(within(group).getByLabelText('ビルの色'), { target: { value: '#101820' } });
    await userEvent.selectOptions(within(group).getByLabelText('地面の種類'), 'none');
    expect(optionTexts(view)).toEqual(['山並み', '街並み']);
    expect(within(group).getByLabelText('ビルの色')).toHaveValue('#101820');
    for (const label of ['地面', '地面の線']) {
      expect(within(group).getByLabelText(label)).toBeInTheDocument();
    }
    for (const label of ['遠くの山', '近くの山']) {
      expect(within(group).queryByLabelText(label)).toBeNull();
    }
  });

  it('街並みにしても、誤りのある山の欄は直せるように残す（city-background.md の決定 3）', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    for (const [label, other] of [
      ['近くの山', '遠くの山'],
      ['遠くの山', '近くの山'],
    ] as const) {
      fireEvent.change(within(group).getByLabelText(label), { target: { value: '#FF' } });
      await userEvent.selectOptions(within(group).getByLabelText('遠くの景色'), 'city');
      const field = within(group).getByLabelText(label);
      expect(field).toHaveAccessibleDescription('#RRGGBB の形にしてください');
      expect(within(group).queryByLabelText(other)).toBeNull();
      fireEvent.change(field, { target: { value: '#FF0000' } });
      expect(within(group).queryByLabelText(label)).toBeNull();
      await userEvent.selectOptions(within(group).getByLabelText('遠くの景色'), 'none');
    }
  });

  it('背景の雲（R28）: 量を選ぶと色の欄が出て、なしに戻すと色の欄が消える（決定 195）', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    const clouds = within(group).getByLabelText('雲');
    expect(optionTexts(clouds)).toEqual(['なし', '少なめ', 'ふつう', '多め']);
    expect(clouds).toHaveValue('none');
    expect(within(group).queryByLabelText('雲の色')).toBeNull();
    await userEvent.selectOptions(clouds, 'few');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      clouds: { amount: 'few', color: '#FFFFFF' },
    });
    const color = within(group).getByLabelText('雲の色');
    expect(color).toHaveValue('#FFFFFF');
    fireEvent.change(color, { target: { value: '#FFB38A' } });
    await userEvent.selectOptions(clouds, 'many');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      clouds: { amount: 'many', color: '#FFB38A' },
    });
    fireEvent.change(color, { target: { value: '#FF' } });
    expect(within(group).getByLabelText('雲の色')).toHaveAccessibleDescription(
      '#RRGGBB の形にしてください',
    );
    await userEvent.selectOptions(clouds, 'none');
    expect(latest.background).toEqual({ ...DEFAULT_SKY, clouds: { amount: 'none' } });
    expect(within(group).queryByLabelText('雲の色')).toBeNull();
    // なしから選び直すと、色は既定の白から
    await userEvent.selectOptions(clouds, 'normal');
    expect(latest.background).toEqual({
      ...DEFAULT_SKY,
      clouds: { amount: 'normal', color: '#FFFFFF' },
    });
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
      ['目盛り', '背景の切り替え', '音のボタン', '正面をそろえる', '見つけた数', '撮影ボタン'].map(
        (label) => optionTexts(within(ui).getByLabelText(label)),
      ),
    ).toEqual(Array(6).fill(['出さない', '上', '下']));
    // 設定に無い既存のプロジェクトは「出さない」とみなす（決定 156）
    expect(within(ui).getByLabelText('撮影ボタン')).toHaveValue('none');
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
      ['撮影ボタン', 'bottom'],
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
      photo: 'bottom',
    });
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
    expect(screen.queryByText(/だけ出せます/)).toBeNull();
  });

  it('写真の文字: 撮影ボタンを出すときに、すぐ下に欄を出して書ける', async () => {
    render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const caption = () => within(ui()).queryByLabelText('写真の文字（30 文字まで）');
    expect(caption()).toBeNull();
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'bottom');
    expect(caption()).toHaveValue('');
    // 撮影ボタンのすぐ次の欄
    const fields = [...ui().querySelectorAll('select, input')];
    const button = within(ui()).getByLabelText('撮影ボタン');
    expect(fields[fields.indexOf(button) + 1]).toBe(caption());

    await userEvent.type(caption() as HTMLElement, '#春フェス');
    expect(latest.ui.photoCaption).toBe('#春フェス');
    expect(draftErrors(latest, editUploads, [])).toEqual([]);

    await userEvent.type(caption() as HTMLElement, 'あ'.repeat(26));
    expect(caption()).toHaveAccessibleDescription('30 文字以下にしてください');
  });

  it('写真の文字があるまま撮影ボタンを出さなくしても消さず、欄と理由を出す', async () => {
    render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const caption = () => within(ui()).queryByLabelText('写真の文字（30 文字まで）');
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'top');
    await userEvent.type(caption() as HTMLElement, 'あ');
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'none');
    expect(caption()).toHaveValue('あ');
    expect(caption()).toHaveAccessibleDescription(
      '写真の文字は撮影ボタン（ui.photo）を上か下に出すときだけ入れられます',
    );
    await userEvent.clear(caption() as HTMLElement);
    expect(caption()).toBeNull();
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
  });

  it('クリアのメッセージ（R27）: 見つけるゲームが ON のときに出し、見出しと文を書ける', async () => {
    render(<Harness start={section('features')} />);
    const features = () => screen.getByRole('group', { name: '機能' });
    const toggle = () =>
      within(features()).queryByRole('checkbox', { name: 'クリアのメッセージを出す' });
    // 見つけるゲームが OFF（メッセージも無い）なら出さない
    expect(toggle()).toBeNull();
    await userEvent.click(within(features()).getByRole('checkbox', { name: '見つけるゲーム' }));
    expect(toggle()).not.toBeChecked();
    expect(within(features()).queryByLabelText('見出し（20 文字まで）')).toBeNull();

    await userEvent.click(toggle() as HTMLElement);
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'おめでとうございます',
      text: '',
    });
    // 見つけるゲームのすぐ下に並ぶ（決定 171）
    expect(
      within(features())
        .getAllByRole('checkbox')
        .map((c) => c.closest('label')?.textContent),
    ).toEqual([
      '見つけるゲーム',
      '決めた順番で見つける',
      'クリアのメッセージを出す',
      '立体音響',
      '花火',
      '歩いて近づく',
    ]);
    const heading = within(features()).getByLabelText('見出し（20 文字まで）');
    await userEvent.clear(heading);
    await userEvent.type(heading, 'クリア！');
    const text = within(features()).getByLabelText('文（120 文字まで）');
    expect(text.tagName).toBe('TEXTAREA');
    await userEvent.type(text, '受付で{Enter}見せてね');
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'クリア！',
      text: '受付で\n見せてね',
    });
    expect(draftErrors(latest, editUploads, [])).toEqual([]);

    // 空・21 文字の見出しは欄の横に理由を出す
    await userEvent.clear(within(features()).getByLabelText('見出し（20 文字まで）'));
    expect(within(features()).getByLabelText('見出し（20 文字まで）')).toHaveAccessibleDescription(
      '1 文字以上にしてください',
    );
    await userEvent.type(
      within(features()).getByLabelText('見出し（20 文字まで）'),
      'あ'.repeat(21),
    );
    expect(within(features()).getByLabelText('見出し（20 文字まで）')).toHaveAccessibleDescription(
      '20 文字以下にしてください',
    );

    // 文は 120 文字まで（121 文字は欄の横に理由を出す）
    const longText = within(features()).getByLabelText('文（120 文字まで）');
    await userEvent.clear(longText);
    fireEvent.change(longText, { target: { value: 'い'.repeat(121) } });
    expect(within(features()).getByLabelText('文（120 文字まで）')).toHaveAccessibleDescription(
      '120 文字以下にしてください',
    );
    fireEvent.change(longText, { target: { value: 'い'.repeat(120) } });
    expect(within(features()).getByLabelText('文（120 文字まで）')).not.toHaveAccessibleDescription(
      '120 文字以下にしてください',
    );

    // OFF にすると「なし」にし、欄を隠す
    await userEvent.click(toggle() as HTMLElement);
    expect(latest.features.completion).toEqual({ type: 'none' });
    expect(within(features()).queryByLabelText('見出し（20 文字まで）')).toBeNull();
  });

  it('クリアのメッセージがあるまま見つけるゲームを OFF にしても消さず、欄と理由を出す（決定 171）', async () => {
    const initial: Ar360Config = {
      ...editConfig,
      features: {
        ...editConfig.features,
        findGame: true,
        completion: { type: 'message', heading: 'クリア', text: '景品あり' },
      },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const features = () => screen.getByRole('group', { name: '機能' });
    await userEvent.click(within(features()).getByRole('checkbox', { name: '見つけるゲーム' }));
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'クリア',
      text: '景品あり',
    });
    expect(
      within(features()).getByRole('checkbox', { name: 'クリアのメッセージを出す' }),
    ).toBeChecked();
    expect(within(features()).getByLabelText('文（120 文字まで）')).toHaveValue('景品あり');
    expect(
      within(features()).getByText(
        'クリアのメッセージは見つけるゲームを ON にしたときだけ出せます',
      ),
    ).toHaveClass('error');
    // メッセージを OFF にすれば確定できる
    await userEvent.click(
      within(features()).getByRole('checkbox', { name: 'クリアのメッセージを出す' }),
    );
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
    expect(
      within(features()).queryByRole('checkbox', { name: 'クリアのメッセージを出す' }),
    ).toBeNull();
  });

  it('「色を足す」は、打っている途中の色ではなく最後の正しい色（無ければ既定の色）を写す', async () => {
    render(<Harness start={section('features')} />);
    const features = () => screen.getByRole('group', { name: '機能' });
    await userEvent.selectOptions(within(features()).getByLabelText('周囲の演出'), 'petals');
    await userEvent.clear(within(features()).getByLabelText('色 2'));
    await userEvent.type(within(features()).getByLabelText('色 2'), '#FF');
    await userEvent.click(within(features()).getByRole('button', { name: '色を足す' }));
    expect(latest.features.ambient?.type !== 'none' && latest.features.ambient?.colors).toEqual([
      '#FFB7C5',
      '#FF',
      '#FFB7C5',
    ]);

    await userEvent.click(within(features()).getByRole('button', { name: '色 3 を消す' }));
    await userEvent.click(within(features()).getByRole('button', { name: '色 1 を消す' }));
    // 残った 1 色が打っている途中なら、その種類の既定の色を足す
    await userEvent.click(within(features()).getByRole('button', { name: '色を足す' }));
    expect(latest.features.ambient?.type !== 'none' && latest.features.ambient?.colors).toEqual([
      '#FF',
      '#FFB7C5',
    ]);
  });

  it('押したときの演出を選べ、選んでいる間は編集画面では出ないことを書く（ar360-tap-burst.md の R7）', async () => {
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    const field = features.getByLabelText('押したときの演出');
    const note = '編集画面では出ません。書き出したページでオブジェクトを押すと出ます';
    expect(optionTexts(field)).toEqual(['出さない', '紙吹雪', 'きらめき', 'ハート', '星']);
    expect(field).toHaveValue('none');
    expect(features.queryByText(note)).toBeNull();
    await userEvent.selectOptions(field, 'ハート');
    expect(latest.features).toEqual({ ...editConfig.features, tap: 'hearts' });
    expect(features.getByText(note)).toBeInTheDocument();
    await userEvent.selectOptions(field, '出さない');
    expect(latest.features.tap).toBe('none');
    expect(features.queryByText(note)).toBeNull();
  });

  it('登場のしかたを選べ、動く種類の間は編集画面では動かないことを書く（ar360-entrance-style.md の R6）', async () => {
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    const field = features.getByLabelText('登場のしかた');
    const note = '編集画面では動きません。書き出したページで体験を始めたときに動きます';
    expect(optionTexts(field)).toEqual([
      'ふくらむ',
      '降ってくる',
      '浮き上がる',
      '回って現れる',
      '動きなし',
    ]);
    expect(field).toHaveValue('pop');
    expect(features.queryByText(note)).toBeNull();
    for (const [label, entrance, noted] of [
      ['降ってくる', 'drop', true],
      ['浮き上がる', 'rise', true],
      ['回って現れる', 'spin', true],
      ['動きなし', 'none', false],
      ['ふくらむ', 'pop', false],
    ] as const) {
      await userEvent.selectOptions(field, label);
      expect(latest.features).toEqual({ ...editConfig.features, entrance });
      expect(features.queryAllByText(note)).toHaveLength(noted ? 1 : 0);
    }
  });

  it.each([
    ['bubbles', ['#BDEBFF', '#FFD1F0', '#FFFFFF']],
    ['hearts', ['#FF5C8A', '#FF9EBB']],
    ['leaves', ['#D9452B', '#F2994A', '#C9A227']],
    ['notes', ['#FFFFFF', '#FFD54A', '#7FD6FF']],
    ['stars', ['#FFD84D', '#FFFFFF']],
    ['rain', ['#C8D8E8']],
    ['lanterns', ['#FFB347', '#FF8C42', '#FFD27F']],
  ])(
    '周囲の演出を %s にすると、その種類の既定の色と量「ふつう」になる（決定 183）',
    async (type, colors) => {
      render(<Harness start={section('features')} />);
      const features = screen.getByRole('group', { name: '機能' });
      await userEvent.selectOptions(within(features).getByLabelText('周囲の演出'), type);
      expect(latest.features.ambient).toEqual({ type, colors, amount: 'normal' });
      expect(within(features).getByLabelText('色 1')).toHaveValue(colors[0]);
    },
  );

  it('周囲の演出の種類・色・量を変えられる（R25）', async () => {
    render(<Harness start={section('features')} />);
    const features = () => screen.getByRole('group', { name: '機能' });
    const kind = () => within(features()).getByLabelText('周囲の演出');
    expect(optionTexts(kind())).toEqual([
      'なし',
      '雪',
      '桜',
      '紙吹雪',
      'きらめき',
      'シャボン玉',
      'ハート',
      '落ち葉',
      '音符',
      '星',
      '雨',
      'ランタン',
    ]);
    // 設定に無いとき（既存のプロジェクト）は「なし」。色と量は出さない
    expect(kind()).toHaveValue('none');
    expect(within(features()).queryByLabelText('量')).toBeNull();
    expect(within(features()).queryByLabelText('色 1')).toBeNull();

    await userEvent.selectOptions(kind(), 'snow');
    expect(latest.features.ambient).toEqual({
      type: 'snow',
      colors: ['#FFFFFF'],
      amount: 'normal',
    });
    expect(optionTexts(within(features()).getByLabelText('量'))).toEqual([
      '少なめ',
      'ふつう',
      '多め',
    ]);
    // 種類を変えると、その種類の既定の色になる
    await userEvent.selectOptions(kind(), 'sparkle');
    expect(latest.features.ambient).toEqual({
      type: 'sparkle',
      colors: ['#FFF4C2', '#9FE7FF'],
      amount: 'normal',
    });
    await userEvent.selectOptions(within(features()).getByLabelText('量'), 'many');
    await userEvent.click(within(features()).getByRole('button', { name: '色を足す' }));
    // 足した色は直前の色を写したもの（決定 119）
    expect(latest.features.ambient).toEqual({
      type: 'sparkle',
      colors: ['#FFF4C2', '#9FE7FF', '#9FE7FF'],
      amount: 'many',
    });
    expect(within(features()).getByRole('button', { name: '色を足す' })).toBeDisabled();
    // 色の欄と「消す」は 1 色ずつ、間を空けるまとまりに入れる
    expect(
      within(features()).getByRole('button', { name: '色 2 を消す' }).parentElement,
    ).toHaveClass('ambientColor');
    const third = within(features()).getByLabelText('色 3');
    await userEvent.clear(third);
    await userEvent.type(third, '#0000FF');
    expect(latest.features.ambient).toEqual({
      type: 'sparkle',
      colors: ['#FFF4C2', '#9FE7FF', '#0000FF'],
      amount: 'many',
    });
    await userEvent.click(within(features()).getByRole('button', { name: '色 1 を消す' }));
    await userEvent.click(within(features()).getByRole('button', { name: '色 1 を消す' }));
    expect(latest.features.ambient).toEqual({
      type: 'sparkle',
      colors: ['#0000FF'],
      amount: 'many',
    });
    // 1 色のときは消せない
    expect(within(features()).getByRole('button', { name: '色 1 を消す' })).toBeDisabled();
    expect(draftErrors(latest, editUploads, [])).toEqual([]);

    await userEvent.selectOptions(kind(), 'none');
    expect(latest.features.ambient).toEqual({ type: 'none' });
    expect(within(features()).queryByLabelText('量')).toBeNull();
  });

  it('周囲の演出の色の誤りは、その欄の説明に出す', async () => {
    const snow: Ar360Config = {
      ...editConfig,
      features: {
        ...editConfig.features,
        ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'few' },
      },
    };
    render(<Harness initial={snow} start={section('features')} />);
    const color = within(screen.getByRole('group', { name: '機能' })).getByLabelText('色 1');
    await userEvent.clear(color);
    await userEvent.type(color, '#GGGGGG');
    expect(color).toHaveAccessibleDescription('#RRGGBB の形にしてください');
    expect(draftErrors(latest, editUploads, [])).toEqual([
      'features.ambient.colors.0: #RRGGBB の形にしてください',
    ]);
  });

  it('オブジェクトの色・ラベルの誤りは、その欄の説明に出す', () => {
    render(<Harness start={object(0)} />);
    const color = screen.getByLabelText('色');
    fireEvent.change(color, { target: { value: 'red' } });
    expect(color).toHaveAccessibleDescription('#RRGGBB の形にしてください');
    const label = screen.getByLabelText('ラベル（12 文字まで）');
    fireEvent.change(label, { target: { value: 'あいうえおかきくけこさしす' } });
    expect(label).toHaveAccessibleDescription('12 文字以下にしてください');
  });

  it('位置の欄の範囲は、Y が −2〜5 m・X と Z が −20〜20 m。誤りは X・Z に距離、Y に高さの理由を出す', () => {
    const far: Ar360Config = {
      ...editConfig,
      layout: { type: 'manual' },
      objects: editConfig.objects.map((o, i) =>
        i === 1
          ? { ...o, azimuth: 90, distance: 30, height: 9 }
          : { ...o, azimuth: 0, distance: 6 },
      ),
    };
    render(<Harness initial={far} start={object(1)} />);
    const x = screen.getByLabelText('X（右が +）');
    const y = screen.getByLabelText('Y（上が +）');
    const z = screen.getByLabelText('Z（手前が +）');
    expect([x, y, z].map((el) => [el.getAttribute('min'), el.getAttribute('max')])).toEqual([
      ['-20', '20'],
      ['-2', '5'],
      ['-20', '20'],
    ]);
    expect(x).toHaveAccessibleDescription('20 以下にしてください');
    expect(z).toHaveAccessibleDescription('20 以下にしてください');
    expect(y).toHaveAccessibleDescription('5 以下にしてください');
  });

  it('向きの欄は −180〜180 度。範囲外の向きは、その軸の欄に理由を出す', () => {
    const turned: Ar360Config = {
      ...editConfig,
      objects: editConfig.objects.map((o, i) =>
        i === 0 ? { ...o, rotation: { x: 0, y: 200, z: 0 } } : o,
      ),
    };
    render(<Harness initial={turned} start={object(0)} />);
    const ry = screen.getByLabelText('Y の向き');
    expect(ry).toHaveAttribute('min', '-180');
    expect(ry).toHaveAttribute('max', '180');
    expect(ry).toHaveAccessibleDescription('180 以下にしてください');
    expect(screen.getByLabelText('X の向き')).not.toHaveAccessibleDescription();
  });

  it('並べ方の距離・広がり・種の誤りは、その欄の説明に出す。他の項目のまとまりは出さない', async () => {
    render(<Harness start={section('layout')} />);
    expect(screen.queryByRole('group', { name: '背景' })).toBeNull();
    expect(screen.queryByRole('group', { name: '体験中の UI' })).toBeNull();
    const group = screen.getByRole('group', { name: '並べ方' });
    const distance = within(group).getByLabelText('距離（1〜20 m）');
    fireEvent.change(distance, { target: { value: '30' } });
    expect(distance).toHaveAccessibleDescription('20 以下にしてください');
    fireEvent.change(distance, { target: { value: '8' } });
    await userEvent.selectOptions(within(group).getByLabelText('並べ方'), 'arc');
    const width = within(group).getByLabelText('広がり（30〜330 度）');
    fireEvent.change(width, { target: { value: '400' } });
    expect(width).toHaveAccessibleDescription('330 以下にしてください');
    await userEvent.selectOptions(within(group).getByLabelText('並べ方'), 'scatter');
    const seed = within(group).getByLabelText('ばらつきの種（0〜999999）');
    fireEvent.change(seed, { target: { value: '-1' } });
    expect(seed).toHaveAccessibleDescription('0 以上にしてください');
  });

  it('自動生成の背景の色・方角の誤りは、その欄の説明に出す。並べ方のまとまりは出さない', () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    render(<Harness initial={sky} start={section('background')} />);
    expect(screen.queryByRole('group', { name: '並べ方' })).toBeNull();
    const group = screen.getByRole('group', { name: '背景' });
    expect(within(group).getByLabelText('背景')).toHaveValue('procedural');
    for (const label of [
      '空の上',
      '空の中ほど',
      '地平線',
      '遠くの山',
      '近くの山',
      '地面',
      '地面の線',
    ]) {
      const field = within(group).getByLabelText(label);
      fireEvent.change(field, { target: { value: 'x' } });
      expect(field).toHaveAccessibleDescription('#RRGGBB の形にしてください');
    }
    const azimuth = within(group).getByLabelText('太陽・月・虹の方角（0〜359 度）');
    fireEvent.change(azimuth, { target: { value: '400' } });
    expect(azimuth).toHaveAccessibleDescription('360 未満にしてください');
  });

  it('自動生成へ切り替えると、背景の種類の欄も自動生成になる', async () => {
    render(<Harness start={section('background')} />);
    const kind = within(screen.getByRole('group', { name: '背景' })).getByLabelText('背景');
    await userEvent.selectOptions(kind, 'procedural');
    expect(kind).toHaveValue('procedural');
  });

  it('アップロードした画像を選んだ後に外から自動生成の背景に戻ったら、自動生成の項目を出す', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-1.png', width: 9, height: 9, bytes: 1 }));
    const onChange = vi.fn();
    const sky = { ...editConfig, background: DEFAULT_SKY };
    const props = {
      uploads: [] as UploadedImage[],
      errors: [],
      originalBackground: null,
      selection: section('background'),
      onChange,
      onUpload,
    };
    const { rerender } = render(<SceneInspector config={sky} {...props} />);
    await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
    await userEvent.upload(
      screen.getByLabelText('360 度画像をアップロード'),
      new File(['x'], 'a.png', { type: 'image/png' }),
    );
    await vi.waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith({
        ...sky,
        background: { type: 'image', file: 'image-1.png' },
      }),
    );
    rerender(<SceneInspector config={sky} {...props} />);
    expect(screen.getByLabelText('背景')).toHaveValue('procedural');
    expect(screen.getByLabelText('空の上')).toBeInTheDocument();
  });

  it('360 度画像を待つ間に、元に戻すなどで背景が変わったら、変わった背景を出す', async () => {
    const sky = { ...editConfig, background: DEFAULT_SKY };
    const props = {
      uploads: [] as UploadedImage[],
      errors: [],
      originalBackground: null,
      selection: section('background'),
      onChange: vi.fn(),
      onUpload: vi.fn(),
    };
    const { rerender } = render(<SceneInspector config={sky} {...props} />);
    await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
    expect(screen.queryByLabelText('空の上')).toBeNull();
    const before = { ...editConfig, background: { ...DEFAULT_SKY, stars: 5 } };
    rerender(<SceneInspector config={before} {...props} />);
    expect(screen.getByLabelText('背景')).toHaveValue('procedural');
    expect(screen.getByLabelText('星の数（0〜800）')).toHaveValue(5);
  });

  it('体験中の UI: 「出さない」に戻せる。各欄の理由は、まとめの理由として繰り返さない。機能のまとまりは出さない', async () => {
    render(<Harness start={section('ui')} />);
    expect(screen.queryByRole('group', { name: '機能' })).toBeNull();
    const ui = screen.getByRole('group', { name: '体験中の UI' });
    const sound = within(ui).getByLabelText('音のボタン');
    expect([...sound.querySelectorAll('option')].map((o) => o.value)).toEqual([
      'none',
      'top',
      'bottom',
    ]);
    await userEvent.selectOptions(sound, 'top');
    expect(
      within(ui).getAllByText('音のボタンは立体音響か花火を ON にしたときだけ出せます'),
    ).toHaveLength(1);
    await userEvent.selectOptions(sound, 'none');
    expect(latest.ui.sound).toBe('none');
  });

  it('配色: 選ぶと全部の物の色が変わり、その配色が選んだ見た目になる', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '配色' }));
    const group = screen.getByRole('group', { name: '配色' });
    await userEvent.click(within(group).getByRole('button', { name: 'クリスマス' }));
    expect(latest.objects.map((o) => o.color)).toEqual([
      '#C81E3A',
      '#1E8E3E',
      '#F4C542',
      '#FFFFFF',
    ]);
    expect(within(group).getByRole('button', { name: 'クリスマス' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
