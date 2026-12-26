import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { OpenFolds } from '../../../test/OpenFolds';
import { AMBIENT_TYPES, type Ar360Config, type ClearSound } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import { SCENES } from '../../lib/ar360/scenes';
import { SHAPE_NAMES } from '../../lib/ar360/shapeNames';
import type { UploadedImage } from '../../lib/projects/types';
import {
  playClearSoundSample,
  playSoundSample,
  playTapSoundSample,
  stopSoundSample,
} from '../../lib/ui/soundSample';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import {
  SceneHierarchy,
  type SceneSection,
  type SceneSelection,
} from '../SceneHierarchy/SceneHierarchy';
import { SceneInspector } from './SceneInspector';

// 絵を描く所は PhotoSample のテストで見る（jsdom には canvas が無い）
vi.mock('../PhotoSample/PhotoSample', () => ({
  PhotoSample: ({ background }: { background: string }) => (
    <div role="img" aria-label="撮った写真の見本" data-background={background} />
  ),
}));

vi.mock('../../lib/ui/soundSample', () => ({
  playClearSoundSample: vi.fn(),
  playSoundSample: vi.fn(),
  playTapSoundSample: vi.fn(),
  stopSoundSample: vi.fn(),
}));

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
    <OpenFolds>
      <SceneHierarchy
        config={config}
        selection={selection}
        onSelect={setSelection}
        onChange={setConfig}
      />
      <SceneInspector
        projectId="p1"
        config={config}
        uploads={uploads}
        errors={draftErrors(config, uploads, [])}
        originalBackground={original}
        selection={selection}
        onChange={setConfig}
        onUpload={onUpload}
      />
    </OpenFolds>
  );
}

/** 中の見本の印で、どの欄の「見本から選ぶ」かを見分ける */
const toggleOf = (mark: string) =>
  screen
    .getAllByRole('button', { name: '見本から選ぶ' })
    .find((b) => b.querySelector(mark)) as HTMLElement;

const optionTexts = (el: HTMLElement) =>
  [...el.querySelectorAll('option')].map((o) => o.textContent);
const object = (index: number): SceneSelection => ({ kind: 'object', index });
const section = (name: SceneSection): SceneSelection => ({ kind: 'section', section: name });

const BEACH = { type: 'scene' as const, scene: 'beach-day' as const };

/** 「機能」から始まり、「背景」と行き来できる編集画面。onChange には、環境音と、別の 1 回分にするかを渡す */
function SoundEditor({
  sound,
  onChange,
}: {
  sound?: 'waves';
  onChange: (sound: string | undefined, separate?: boolean) => void;
}) {
  const [config, setConfig] = useState<Ar360Config>({
    ...editConfig,
    features: { ...editConfig.features, ...(sound && { ambientSound: sound }) },
  });
  const [selection, setSelection] = useState<SceneSelection>(section('features'));
  return (
    <FoldProvider>
      <button type="button" onClick={() => setSelection(section('background'))}>
        背景へ
      </button>
      <button type="button" onClick={() => setSelection(section('features'))}>
        機能へ
      </button>
      <SceneInspector
        projectId="p1"
        config={config}
        uploads={editUploads}
        errors={[]}
        originalBackground={null}
        selection={selection}
        onChange={(next, separate) => {
          onChange(next.features.ambientSound, separate);
          setConfig(next);
        }}
        onUpload={vi.fn()}
      />
    </FoldProvider>
  );
}

describe('SceneInspector', () => {
  it('選んだオブジェクトの大きさを、ほかのオブジェクトにもそろえる', async () => {
    render(<Harness start={object(1)} />);
    const button = screen.getByRole('button', { name: '大きさをそろえる' });
    await userEvent.click(button);
    expect(latest.objects.map((o) => o.scale)).toEqual([2, 2, 2, 2]);
    expect(latest.objects.map((o) => o.height)).toEqual([undefined, 1, undefined, undefined]);
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveFocus();
  });

  it('よく直す項目だけを出し、位置・向き・動きは開閉する欄に分ける（editor-look.md の R6）', () => {
    render(
      <FoldProvider>
        <SceneInspector
          projectId="p1"
          config={{ ...editConfig, layout: { type: 'manual' } }}
          uploads={editUploads}
          errors={[]}
          originalBackground={null}
          selection={object(1)}
          onChange={() => {}}
          onUpload={vi.fn()}
        />
      </FoldProvider>,
    );
    const labels = () => [...document.querySelectorAll('label')].map((l) => l.textContent);
    const always = labels();
    expect(always).toEqual([
      '形',
      '色',
      '光らせる',
      'ラベル（12 文字まで）',
      '押すと説明を出す',
      '大きさ（0.2〜3 倍）',
    ]);
    const inside = (name: string) => {
      const head = screen.getByRole('button', { name });
      fireEvent.click(head);
      const added = labels().filter((l) => !always.includes(l));
      fireEvent.click(head);
      return added;
    };
    expect(inside('位置（m）')).toEqual(['X（右が +）', 'Y（上が +）', 'Z（手前が +）']);
    expect(inside('向き（度）')).toEqual(['X の向き', 'Y の向き', 'Z の向き']);
    expect(inside('動き')).toEqual(['周りを回る', '揺れ方', '自転する']);
  });

  it.each([
    ['位置（m）', { height: 9 }],
    ['位置（m）', { distance: 99 }],
    ['向き（度）', { rotation: { x: 0, y: 999, z: 0 } }],
  ])('閉じた「%s」の中に誤りがあれば、開いて見せる（editor-look.md の R8）', (title, wrong) => {
    const objects = editConfig.objects.map((o, i) =>
      i === 0
        ? { ...o, azimuth: 0, distance: 5, height: 0, ...wrong }
        : { ...o, azimuth: 0, distance: 5 },
    );
    const config = { ...editConfig, layout: { type: 'manual' as const }, objects };
    render(
      <FoldProvider>
        <SceneInspector
          projectId="p1"
          config={config}
          uploads={editUploads}
          errors={draftErrors(config, editUploads, [])}
          originalBackground={null}
          selection={object(0)}
          onChange={() => {}}
          onUpload={vi.fn()}
        />
      </FoldProvider>,
    );
    const opened = screen
      .getAllByRole('button', { expanded: true })
      .map((button) => button.textContent);
    expect(opened).toEqual([title]);
  });

  it('誤りのある項目は、直すまでほかのオブジェクトにそろえられない', () => {
    render(<Harness start={object(0)} />);
    const enabled = (name: string) =>
      !(screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
    fireEvent.change(screen.getByLabelText('大きさ（0.2〜3 倍）'), { target: { value: '5' } });
    expect(enabled('大きさをそろえる')).toBe(false);
    expect(enabled('色をそろえる')).toBe(true);
    fireEvent.change(screen.getByLabelText('大きさ（0.2〜3 倍）'), { target: { value: '' } });
    expect(enabled('大きさをそろえる')).toBe(false);
    fireEvent.change(screen.getByLabelText('大きさ（0.2〜3 倍）'), { target: { value: '3' } });
    expect(enabled('大きさをそろえる')).toBe(true);
    const code = screen.getAllByDisplayValue('#FF0000').at(-1) as HTMLElement;
    fireEvent.change(code, { target: { value: '#FF' } });
    expect(enabled('色をそろえる')).toBe(false);
    fireEvent.change(code, { target: { value: '#FF0000' } });
    expect(enabled('色をそろえる')).toBe(true);
  });

  it('見本から形を選ぶと形だけが変わり、別の 1 回分になる。別の物を選んでも開いたまま（editor-shape-picker.md の R3〜R5）', async () => {
    const onChange = vi.fn();
    const inspector = (selection: SceneSelection) => (
      <FoldProvider>
        <SceneInspector
          projectId="p1"
          config={editConfig}
          uploads={editUploads}
          errors={[]}
          originalBackground={null}
          selection={selection}
          onChange={onChange}
          onUpload={vi.fn()}
        />
      </FoldProvider>
    );
    const { rerender } = render(inspector(object(1)));
    await userEvent.click(screen.getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(screen.getByRole('button', { name: '宝箱' }));
    const objects = editConfig.objects.map((o, i) =>
      i === 1 ? { ...o, shape: 'treasureChest' } : o,
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...editConfig, objects }, true);
    rerender(inspector(section('background')));
    expect(screen.queryByRole('list', { name: '形の見本' })).toBeNull();
    rerender(inspector(object(0)));
    const shapes = within(screen.getByRole('list', { name: '形の見本' }));
    expect(shapes.getByRole('button', { pressed: true })).toHaveTextContent(
      SHAPE_NAMES[editConfig.objects[0]?.shape as keyof typeof SHAPE_NAMES],
    );
  });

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
    await userEvent.selectOptions(within(group).getByLabelText('形'), '宝箱');
    expect(latest.objects[1]).toMatchObject({ shape: 'treasureChest' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), '雪だるま');
    expect(latest.objects[1]).toMatchObject({ shape: 'snowman' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), '優勝カップ');
    expect(latest.objects[1]).toMatchObject({ shape: 'trophy' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), '家');
    expect(latest.objects[1]).toMatchObject({ shape: 'house' });
    await userEvent.selectOptions(within(group).getByLabelText('形'), '車');
    expect(latest.objects[1]).toMatchObject({ shape: 'car' });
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

  it('見つけるゲームが ON なら「見つけるまで名前を隠す」を選べ、体験での見え方を添える（find-game-hidden-names.md の R7）', async () => {
    render(<Harness initial={gameConfig} start={section('features')} />);
    const hide = screen.getByRole('checkbox', { name: '見つけるまで名前を隠す' });
    const note = '体験では、ラベルが「？」（順番があれば番号だけ）になり、見つけると名前が出ます';
    expect(hide).not.toBeChecked();
    expect(screen.queryByText(note)).toBeNull();
    await userEvent.click(hide);
    expect(latest.features).toEqual({ ...gameConfig.features, hideNames: true });
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(hide);
    expect(latest.features).toEqual({ ...gameConfig.features, hideNames: false });
  });

  it('見つけるゲームが ON なら「見つからないときヒントを出す」を選べ、いつ出るかを添える（find-game-hint.md の R6）', async () => {
    render(<Harness initial={gameConfig} start={section('features')} />);
    const field = screen.getByRole('checkbox', { name: '見つからないときヒントを出す' });
    expect(field).not.toBeChecked();
    await userEvent.click(field);
    expect(latest.features).toEqual({ ...gameConfig.features, findHint: true });
    expect(
      screen.getByText(
        '編集画面では出ません。書き出したページで 20 秒の間 1 つも見つからないと、残りの物の向きを矢印と文で知らせます',
      ),
    ).toBeInTheDocument();
    await userEvent.click(field);
    expect(latest.features).toEqual({ ...gameConfig.features, findHint: false });
    expect(screen.queryByText(/残りの物の向きを/)).toBeNull();
  });

  it('ヒントが効かない設定では、理由を添える。見つけるゲームが OFF なら、ON にしてあるときだけ残す（find-game-hint.md の R6）', async () => {
    const field = () => screen.queryByRole('checkbox', { name: '見つからないときヒントを出す' });
    const decoyed = {
      ...gameConfig,
      objects: gameConfig.objects.map((o, i) => (i === 0 ? { ...o, decoy: true } : o)),
      features: { ...gameConfig.features, findHint: true },
    };
    const first = render(<Harness initial={decoyed} start={section('features')} />);
    expect(
      screen.getByText('はずれの物がある間は、答えが分かってしまうので出ません'),
    ).toBeInTheDocument();
    first.unmount();
    const second = render(<Harness start={section('features')} />);
    expect(field()).toBeNull();
    second.unmount();
    const off = { ...editConfig, features: { ...editConfig.features, findHint: true } };
    render(<Harness initial={off} start={section('features')} />);
    expect(screen.getByText('見つけるゲームが OFF の間は、ヒントは出ません')).toBeInTheDocument();
    await userEvent.click(field() as HTMLElement);
    expect(field()).toBeNull();
  });

  it('見つけるゲームが OFF なら名前を隠す欄は出さず、ON にしてあるときだけ、効かないことを添えて残す', () => {
    const { unmount } = render(<Harness start={section('features')} />);
    expect(screen.queryByRole('checkbox', { name: '見つけるまで名前を隠す' })).toBeNull();
    unmount();
    const features = { ...editConfig.features, hideNames: true };
    render(<Harness initial={{ ...editConfig, features }} start={section('features')} />);
    expect(screen.getByRole('checkbox', { name: '見つけるまで名前を隠す' })).toBeChecked();
    expect(screen.getByText('見つけるゲームが OFF の間は、名前は隠れません')).toBeInTheDocument();
  });

  it('見つけるゲームが OFF なら「手に取って見る」を選べ、編集画面では動かないことを添える（ar360-pick-up.md の R9）', async () => {
    render(<Harness start={section('features')} />);
    const pickUp = screen.getByRole('checkbox', { name: '手に取って見る' });
    const note =
      '編集画面では動きません。書き出したページで物を押すと、目の前に来て、なぞって回せます';
    expect(pickUp).not.toBeChecked();
    expect(screen.queryByText(note)).toBeNull();
    await userEvent.click(pickUp);
    expect(latest.features).toEqual({ ...editConfig.features, pickUp: true });
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(pickUp);
    expect(latest.features).toEqual({ ...editConfig.features, pickUp: false });
  });

  it('押すと説明を出す: 見出しと文を直せ、空の見出しは誤りになる。外すと項目を消す（ar360-tap-info.md の R8）', async () => {
    render(<Harness start={object(0)} />);
    const check = screen.getByRole('checkbox', { name: '押すと説明を出す' });
    expect(check).not.toBeChecked();
    await userEvent.click(check);
    expect(latest.objects[0]?.info).toEqual({ heading: '見出し', text: '' });
    const heading = screen.getByLabelText('説明の見出し（30 文字まで）');
    await userEvent.clear(heading);
    expect(heading).toHaveAccessibleDescription('1 文字以上にしてください');
    await userEvent.type(heading, '月のランプ');
    const text = screen.getByLabelText('説明の文（200 文字まで）');
    await userEvent.type(text, '月面の明かり');
    expect(latest.objects[0]?.info).toEqual({ heading: '月のランプ', text: '月面の明かり' });
    expect(latest.objects[1]).toEqual(editConfig.objects[1]);
    expect(heading).not.toHaveAccessibleDescription();
    fireEvent.change(text, { target: { value: 'あ'.repeat(201) } });
    expect(text).toHaveAccessibleDescription(/200 文字以下/);
    expect(screen.getByText(/この画面では押しても開かない/)).toBeInTheDocument();
    await userEvent.click(check);
    expect(latest.objects[0]).toEqual(editConfig.objects[0]);
  });

  it('説明の写真は、選んだ物にだけ付く。断られた理由は、別の物を選んだら出さない（info-photo.md の R6）', async () => {
    const info = { heading: '工場', text: '' };
    const initial = { ...editConfig, objects: editConfig.objects.map((o) => ({ ...o, info })) };
    render(<Harness initial={initial} start={object(0)} />);
    fireEvent.change(screen.getByLabelText('説明の写真（無くてもよい）をアップロード'), {
      target: { files: [new File(['a'], 'a.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    expect(screen.queryByRole('alert')).toBeNull();
    const picker = screen.getByRole('combobox', { name: '説明の写真（無くてもよい）' });
    await userEvent.selectOptions(picker, 'image-2.png');
    expect(latest.objects.map((o) => o.info)).toEqual(
      initial.objects.map((_, i) => (i === 1 ? { ...info, photo: 'image-2.png' } : info)),
    );
  });

  it('写真を断られた物を消しても、その理由を次の物の欄に残さない（info-photo.md の R6）', async () => {
    const info = { heading: '工場', text: '' };
    const initial = { ...editConfig, objects: editConfig.objects.map((o) => ({ ...o, info })) };
    render(<Harness initial={initial} start={object(0)} />);
    // 直した後も同じ物なので、理由は残る
    fireEvent.change(screen.getByLabelText('説明の写真（無くてもよい）をアップロード'), {
      target: { files: [new File(['a'], 'a.txt', { type: 'text/plain' })] },
    });
    await userEvent.type(screen.getByLabelText('説明の文（200 文字まで）'), '文');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '選んだオブジェクトを削除' }));
    expect(latest.objects).toHaveLength(3);
    expect(screen.getByLabelText('ラベル（12 文字まで）')).toHaveValue('');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('見つけるゲームが ON なら、いつ説明が出るかを、はずれかどうかで書き分ける（find-game-info.md の R9）', async () => {
    const initial = {
      ...editConfig,
      features: { ...editConfig.features, findGame: true },
      objects: editConfig.objects.map((o, i) => (i === 0 ? { ...o, decoy: true } : o)),
    };
    const { unmount } = render(<Harness initial={initial} start={object(0)} />);
    await userEvent.click(screen.getByRole('checkbox', { name: '押すと説明を出す' }));
    expect(screen.getByText(/^はずれの物は、押すと説明が出ます/)).toBeInTheDocument();
    unmount();
    render(<Harness initial={initial} start={object(1)} />);
    await userEvent.click(screen.getByRole('checkbox', { name: '押すと説明を出す' }));
    expect(screen.getByText(/^見つけると、画面の下に説明が出ます/)).toBeInTheDocument();
  });

  describe('環境音を聞いて選ぶ（editor-sound-samples.md）', () => {
    const FOLD = '環境音を聞いて選ぶ';
    const list = () => within(screen.getByRole('list', { name: '環境音の見本' }));
    const chosen = () =>
      list()
        .getAllByRole('button', { pressed: true })
        .map((b) => b.textContent);
    const onChange = vi.fn();

    const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

    beforeEach(() => {
      vi.mocked(playSoundSample).mockReset().mockReturnValue(true);
      vi.mocked(stopSoundSample).mockReset();
      onChange.mockReset();
    });

    it('始めは閉じていて、開くと選択欄と同じ順に並び、いまの音を示す（R1・R2）', async () => {
      render(<SoundEditor onChange={onChange} />);
      expect(screen.getByRole('button', { name: FOLD, expanded: false })).toBeInTheDocument();
      expect(screen.queryByRole('list', { name: '環境音の見本' })).toBeNull();
      await click(FOLD);
      const items = list().getAllByRole('listitem');
      expect(items.map((li) => li.textContent)).toEqual(
        optionTexts(screen.getByLabelText('環境音')),
      );
      expect(chosen()).toEqual(['なし']);
      expect(
        items.map((li) => within(li).queryByRole('button', { name: /を聞く$/ }) !== null),
      ).toEqual([false, ...Array(13).fill(true)]);
    });

    it('聞いても設定は変わらず、名前を押すと、鳴らしたまま別の 1 回分として変わる（R3・R4・R5）', async () => {
      render(<SoundEditor onChange={onChange} />);
      await click(FOLD);
      await click('「風鈴」を聞く');
      expect(playSoundSample).toHaveBeenCalledExactlyOnceWith('windchime', expect.any(Function));
      expect(onChange).not.toHaveBeenCalled();
      await click('風鈴');
      await click('波');
      expect(onChange.mock.calls).toEqual([
        ['windchime', true],
        ['waves', true],
      ]);
      expect(chosen()).toEqual(['波']);
      expect(screen.getByLabelText('環境音')).toHaveValue('waves');
      expect(stopSoundSample).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: '「風鈴」を止める' })).toBeEnabled();
    });

    it('いまの音を押しても、何も知らせない（R5）', async () => {
      render(<SoundEditor sound="waves" onChange={onChange} />);
      await click(FOLD);
      await click('波');
      expect(onChange).not.toHaveBeenCalled();
    });

    it.each([
      ['欄を閉じる', FOLD],
      ['ほかの項目へ移る', '背景へ'],
    ])('%s と、鳴っている音を止める（R4）', async (_, name) => {
      render(<SoundEditor onChange={onChange} />);
      await click(FOLD);
      await click('「波」を聞く');
      await click(name);
      expect(stopSoundSample).toHaveBeenCalledTimes(1);
    });

    it('ほかの項目へ移って戻っても、開いたまま（R6）', async () => {
      render(<SoundEditor onChange={onChange} />);
      await click(FOLD);
      await click('背景へ');
      expect(screen.queryByRole('button', { name: FOLD })).toBeNull();
      await click('機能へ');
      expect(screen.getByRole('button', { name: FOLD, expanded: true })).toBeInTheDocument();
    });

    it('選ぶと出る添え書きは見本より下。上に出ると見本がずれ、続けて押すと隣の「聞く」に当たる（R1）', async () => {
      render(<SoundEditor onChange={vi.fn()} />);
      await click(FOLD);
      await click('波');
      const samples = screen.getByRole('list', { name: '環境音の見本' });
      for (const text of [/体験を始めると流れます$/, /^音を消せるように/]) {
        expect(samples.compareDocumentPosition(screen.getByText(text))).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        );
      }
    });
  });

  describe('クリアの音（find-game-clear-sound.md の R8）', () => {
    const silent = '3D ビューでは鳴りません。書き出したページで全部見つけると鳴ります';
    const off = '見つけるゲームが OFF の間は、クリアの音は鳴りません';
    const gameOf = (findGame: boolean, clearSound?: ClearSound): Ar360Config => ({
      ...editConfig,
      features: { ...editConfig.features, findGame, ...(clearSound && { clearSound }) },
    });

    it('全部見つけたときの景色の後で選べ、選んでいる間だけ添え書きを見せる', async () => {
      render(<Harness start={section('features')} initial={gameOf(true)} />);
      const field = screen.getByLabelText('クリアの音');
      expect(optionTexts(field)).toEqual(['なし', 'ファンファーレ', 'お祝いの鐘', '和太鼓']);
      expect(field).toHaveValue('none');
      const scene = screen.getByLabelText('全部見つけたときの景色');
      expect(scene.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(field.compareDocumentPosition(screen.getByLabelText('クリアのメッセージを出す'))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(screen.getByText(silent)).toHaveClass('note', 'reserved');
      await userEvent.selectOptions(field, 'お祝いの鐘');
      expect(latest.features).toEqual({ ...gameOf(true).features, clearSound: 'chime' });
      expect(screen.getByText(silent)).not.toHaveClass('reserved');
    });

    it('聞いて選べる。聞いても変わらず、名前を押すと別の 1 回分として変わる', async () => {
      vi.mocked(playClearSoundSample).mockReset().mockReturnValue(true);
      const onChange = vi.fn();
      render(
        <OpenFolds>
          <SceneInspector
            projectId="p1"
            config={gameOf(true, 'chime')}
            uploads={editUploads}
            errors={[]}
            originalBackground={null}
            selection={section('features')}
            onChange={onChange}
            onUpload={vi.fn()}
          />
        </OpenFolds>,
      );
      const list = within(screen.getByRole('list', { name: 'クリアの音の見本' }));
      expect(list.getByRole('button', { pressed: true })).toHaveTextContent('お祝いの鐘');
      await userEvent.click(list.getByRole('button', { name: '「和太鼓」を聞く' }));
      expect(playClearSoundSample).toHaveBeenCalledExactlyOnceWith('taiko', expect.any(Function));
      expect(onChange).not.toHaveBeenCalled();
      await userEvent.click(list.getByRole('button', { name: '和太鼓' }));
      expect(onChange).toHaveBeenCalledExactlyOnceWith(gameOf(true, 'taiko'), true);
    });

    it('見つけるゲームが OFF なら出さない。選んであれば、鳴らないことを添えて戻せるようにする', async () => {
      const { unmount } = render(<Harness start={section('features')} initial={gameOf(false)} />);
      expect(screen.queryByLabelText('クリアの音')).toBeNull();
      unmount();
      render(<Harness start={section('features')} initial={gameOf(false, 'fanfare')} />);
      expect(screen.getByText(off)).not.toHaveClass('reserved');
      // 格子の「なし」を続けて押すと、欄が消えた所の別の設定に当たる
      expect(screen.queryByRole('list', { name: 'クリアの音の見本' })).toBeNull();
      expect(screen.queryByText(silent)).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText('クリアの音'), 'なし');
      expect(screen.queryByLabelText('クリアの音')).toBeNull();
    });
  });

  describe('押したときの音（ar360-tap-sound.md の R8）', () => {
    const silent = '3D ビューでは鳴りません。書き出したページで物を押すと鳴ります';
    const names = [
      'なし',
      'ポン',
      'ベル',
      'キラキラ',
      '水のしずく',
      '太鼓',
      '琴',
      'ゲームのコイン',
    ];

    it('選択欄で選べ、選んでいる間だけ、3D ビューでは鳴らないことを見せる', async () => {
      render(<Harness start={section('features')} />);
      const field = screen.getByLabelText('押したときの音');
      expect(optionTexts(field)).toEqual(names);
      expect(field).toHaveValue('none');
      expect(screen.getByText(silent)).toHaveClass('note', 'reserved');
      await userEvent.selectOptions(field, '琴');
      expect(latest.features).toEqual({ ...editConfig.features, tapSound: 'koto' });
      expect(screen.getByText(silent)).not.toHaveClass('reserved');
    });

    it('聞いて選べる。聞いても変わらず、名前を押すと別の 1 回分として変わる。いまの音なら知らせない', async () => {
      vi.mocked(playTapSoundSample).mockReset().mockReturnValue(true);
      const onChange = vi.fn();
      render(
        <OpenFolds>
          <SceneInspector
            projectId="p1"
            config={{ ...editConfig, features: { ...editConfig.features, tapSound: 'bell' } }}
            uploads={editUploads}
            errors={[]}
            originalBackground={null}
            selection={section('features')}
            onChange={onChange}
            onUpload={vi.fn()}
          />
        </OpenFolds>,
      );
      const samples = screen.getByRole('list', { name: '押したときの音の見本' });
      const list = within(samples);
      expect(list.getAllByRole('listitem').map((li) => li.textContent)).toEqual(names);
      expect(list.getByRole('button', { pressed: true })).toHaveTextContent('ベル');
      expect(samples.compareDocumentPosition(screen.getByText(silent))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      await userEvent.click(list.getByRole('button', { name: '「太鼓」を聞く' }));
      expect(playTapSoundSample).toHaveBeenCalledExactlyOnceWith('drum', expect.any(Function));
      await userEvent.click(list.getByRole('button', { name: 'ベル' }));
      expect(onChange).not.toHaveBeenCalled();
      await userEvent.click(list.getByRole('button', { name: '太鼓' }));
      expect(onChange).toHaveBeenCalledExactlyOnceWith(
        { ...editConfig, features: { ...editConfig.features, tapSound: 'drum' } },
        true,
      );
    });
  });

  it('環境音を選べ、3D ビューでは鳴らないことと、音のボタンのすすめを添える（ar360-ambient-sound.md の R8・editor-sound-samples.md の R8）', async () => {
    const { unmount } = render(<Harness start={section('features')} />);
    const field = screen.getByLabelText('環境音');
    const silent = '3D ビューでは鳴りません。書き出したページで体験を始めると流れます';
    const advice = '音を消せるように、体験中の UI で「音のボタン」を出すのがおすすめです';
    /** 「なし」の間は、見本の位置が動かないよう、見えない文の場所だけを空けておく */
    const notes = () => screen.getByText(silent).parentElement;
    expect(field).toHaveValue('none');
    expect([...field.querySelectorAll('option')].map((o) => o.textContent)).toEqual([
      'なし',
      '波',
      '雨',
      '風',
      '小鳥',
      '虫の声',
      '水の中',
      '川のせせらぎ',
      'たき火',
      'セミの声',
      '風鈴',
      'オルゴール',
      'お祭りの太鼓',
      '冬の鈴',
    ]);
    expect(notes()).toHaveClass('notes', 'reserved');
    expect(notes()).toContainElement(screen.getByText(advice));
    await userEvent.selectOptions(field, '波');
    expect(latest.features).toEqual({ ...editConfig.features, ambientSound: 'waves' });
    expect(notes()).not.toHaveClass('reserved');
    expect(notes()).toContainElement(screen.getByText(advice));
    await userEvent.selectOptions(field, 'なし');
    expect(latest.features).toEqual({ ...editConfig.features, ambientSound: 'none' });
    expect(notes()).toHaveClass('notes', 'reserved');
    expect(notes()).toContainElement(screen.getByText(advice));
    unmount();
    const withButton: Ar360Config = {
      ...editConfig,
      features: { ...editConfig.features, ambientSound: 'rain' },
      ui: { ...editConfig.ui, sound: 'bottom' },
    };
    render(<Harness initial={withButton} start={section('features')} />);
    expect(notes()).not.toHaveClass('reserved');
    expect(screen.queryByText(advice)).toBeNull();
  });

  it('見つけるゲームが OFF なら「触らないと自動で見回す」を選べ、いつ動くかを添える（ar360-auto-look.md の R6）', async () => {
    render(<Harness start={section('features')} />);
    const autoLook = screen.getByRole('checkbox', { name: '触らないと自動で見回す' });
    const note =
      '編集画面では動きません。書き出したページを PC などで開き、6 秒触らないでいると、景色がゆっくり回ります';
    expect(autoLook).not.toBeChecked();
    expect(screen.queryByText(note)).toBeNull();
    await userEvent.click(autoLook);
    expect(latest.features).toEqual({ ...editConfig.features, autoLook: true });
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(autoLook);
    expect(latest.features).toEqual({ ...editConfig.features, autoLook: false });
  });

  it.each([
    [
      '自動で見回す ON',
      { autoLook: true },
      '。「触らないと自動で見回す」も ON なので、触らないでいる間は、回り始めてから 20 秒ごとに次の景色へ自動で進みます',
    ],
    [
      '自動で見回す OFF',
      {},
      '。「触らないと自動で見回す」も ON にすると、触らないでいる間に、次の景色へ自動で進みます',
    ],
    ['見つけるゲーム ON', { autoLook: true, findGame: true }, ''],
  ])(
    '景色めぐりの欄の下に、自動で進むことを添える（%s。scene-tour-auto.md の R6）',
    (_, features, text) => {
      render(
        <Harness
          initial={{
            ...editConfig,
            features: { ...editConfig.features, sceneTour: ['beach-day'], ...features },
          }}
          start={section('features')}
        />,
      );
      expect(
        screen.getByText(
          `体験する人が、画面の下の「‹」「›」で順に移れます。置いた物は、どの景色でも同じ場所にあります${text}`,
        ),
      ).toBeInTheDocument();
    },
  );

  it('見つけるゲームが ON なら自動で見回す欄は出さず、ON にしてあるときだけ、効かないことを添えて残す（ar360-auto-look.md の R6）', async () => {
    const { unmount } = render(<Harness initial={gameConfig} start={section('features')} />);
    const field = () => screen.queryByRole('checkbox', { name: '触らないと自動で見回す' });
    expect(field()).toBeNull();
    unmount();
    const features = { ...gameConfig.features, autoLook: true };
    render(<Harness initial={{ ...gameConfig, features }} start={section('features')} />);
    expect(field()).toBeChecked();
    expect(screen.getByText('見つけるゲームが ON の間は、自動で回りません')).toBeInTheDocument();
    await userEvent.click(field() as HTMLElement);
    expect(latest.features).toEqual({ ...gameConfig.features, autoLook: false });
    expect(field()).toBeNull();
  });

  it('「物を順に線でつなぐ」を選べ、どう見えるかを添える（ar360-link-line.md の R10）', async () => {
    const { unmount } = render(<Harness start={section('features')} />);
    const field = () => screen.getByRole('checkbox', { name: '物を順に線でつなぐ' });
    const note = '「体験の視点」で見えます。つなぐ順番は、左の一覧の順です';
    expect(field()).not.toBeChecked();
    expect(screen.queryByText(note)).toBeNull();
    await userEvent.click(field());
    expect(latest.features).toEqual({ ...editConfig.features, linkLine: true });
    expect(screen.getByText(note)).toBeInTheDocument();
    await userEvent.click(field());
    expect(latest.features).toEqual({ ...editConfig.features, linkLine: false });
    unmount();
    const game = { ...gameConfig, features: { ...gameConfig.features, linkLine: true } };
    const shown = render(<Harness initial={game} start={section('features')} />);
    expect(
      screen.getByText(
        '「体験の視点」では、全部つながった形で見えます。書き出したページでは、見つけた物から順につながります',
      ),
    ).toBeInTheDocument();
    shown.unmount();
    const objects = editConfig.objects.map((o, i) =>
      i > 0 ? { ...o, orbit: 'slow' as const } : o,
    );
    const alone = { ...editConfig, objects, features: { ...editConfig.features, linkLine: true } };
    render(<Harness initial={alone} start={section('features')} />);
    expect(
      screen.getByText(
        'つなげる物が 2 つ以上あるときに出ます（周りを回る物・はずれは、つなぎません）',
      ),
    ).toBeInTheDocument();
  });

  it('見つけるゲームが ON なら手に取って見る欄は出さず、ON にしてあるときだけ、効かないことを添えて残す', async () => {
    const { unmount } = render(<Harness initial={gameConfig} start={section('features')} />);
    expect(screen.queryByRole('checkbox', { name: '手に取って見る' })).toBeNull();
    unmount();
    const features = { ...gameConfig.features, pickUp: true };
    render(<Harness initial={{ ...gameConfig, features }} start={section('features')} />);
    expect(screen.getByRole('checkbox', { name: '手に取って見る' })).toBeChecked();
    expect(screen.getByText('見つけるゲームが ON の間は、手に取れません')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: '手に取って見る' }));
    expect(latest.features).toEqual({ ...gameConfig.features, pickUp: false });
    expect(screen.queryByRole('checkbox', { name: '手に取って見る' })).toBeNull();
  });

  it('見つけるゲームが ON なら、全部見つけたときの景色を選べ、見本と注意を添える（find-game-clear-scene.md の R8）', async () => {
    const initial: Ar360Config = {
      ...gameConfig,
      background: { type: 'scene', scene: 'pirate-cave' },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const select = screen.getByRole('combobox', { name: '全部見つけたときの景色' });
    const note = '編集画面では変わりません。書き出したページで全部見つけると変わります';
    expect(select).toHaveValue('none');
    expect(screen.queryByText(note)).toBeNull();
    const options = within(select).getAllByRole('option');
    // いまの背景は選べない
    expect(options.map((o) => o.textContent)).toEqual([
      '変えない',
      ...SCENES.filter((s) => s.id !== 'pirate-cave').map((s) => s.name),
    ]);
    await userEvent.selectOptions(select, '昼の海辺');
    expect(latest.features).toEqual({ ...gameConfig.features, clearScene: 'beach-day' });
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '昼の海辺の見本' })).toHaveAttribute(
      'src',
      '/scenes/beach-day.jpg',
    );
    await userEvent.selectOptions(select, '変えない');
    expect(latest.features).toEqual({ ...gameConfig.features, clearScene: 'none' });
    expect(screen.queryByRole('img', { name: '昼の海辺の見本' })).toBeNull();
  });

  it('背景と同じ景色になったら、選んだまま理由を出す', () => {
    const initial: Ar360Config = {
      ...gameConfig,
      background: { type: 'scene', scene: 'beach-day' },
      features: { ...gameConfig.features, clearScene: 'beach-day' },
    };
    render(<Harness initial={initial} start={section('features')} />);
    expect(screen.getByRole('combobox', { name: '全部見つけたときの景色' })).toHaveValue(
      'beach-day',
    );
    expect(screen.getByText(/^背景と同じ景色です。/)).toBeInTheDocument();
  });

  it('見つけるゲームが OFF なら景色の欄は出さず、選んであるときだけ、効かないことを添えて残す', () => {
    const { unmount } = render(<Harness start={section('features')} />);
    expect(screen.queryByRole('combobox', { name: '全部見つけたときの景色' })).toBeNull();
    unmount();
    const features = { ...editConfig.features, clearScene: 'beach-day' as const };
    render(<Harness initial={{ ...editConfig, features }} start={section('features')} />);
    expect(screen.getByRole('combobox', { name: '全部見つけたときの景色' })).toHaveValue(
      'beach-day',
    );
    expect(screen.getByText('見つけるゲームが OFF の間は、景色は変わりません')).toBeInTheDocument();
  });

  describe('景色めぐり（scene-tour.md の R9）', () => {
    const cave: Ar360Config = {
      ...editConfig,
      background: { type: 'scene', scene: 'pirate-cave' },
    };
    const place = (n: number) => screen.queryByRole('combobox', { name: `${n} つ目の景色` });
    const names = (n: number) =>
      within(place(n) as HTMLElement)
        .getAllByRole('option')
        .map((o) => o.textContent);

    it('選ぶと次の欄が出る。背景と、ほかで選んだ景色は選べない', async () => {
      render(<Harness initial={cave} start={section('features')} />);
      expect(place(2)).toHaveValue('none');
      expect(place(3)).toBeNull();
      expect(names(2)).not.toContain('海賊の入り江');
      await userEvent.selectOptions(place(2) as HTMLElement, '昼の海辺');
      expect(latest.features.sceneTour).toEqual(['beach-day']);
      expect(names(2)).toContain('昼の海辺');
      expect(names(3)).not.toContain('昼の海辺');
      expect(screen.getByRole('img', { name: '昼の海辺の見本' })).toHaveAttribute(
        'src',
        '/scenes/beach-day.jpg',
      );
      await userEvent.selectOptions(place(3) as HTMLElement, '海の中');
      await userEvent.selectOptions(place(4) as HTMLElement, '桜並木');
      expect(latest.features.sceneTour).toEqual(['beach-day', 'underwater-reef', 'sakura-day']);
      expect(place(5)).toBeNull();
    });

    it('「なし」に戻すと後ろが詰まり、選び直すとその場所だけが替わる', async () => {
      const features = {
        ...cave.features,
        sceneTour: ['beach-day' as const, 'underwater-reef' as const],
      };
      render(<Harness initial={{ ...cave, features }} start={section('features')} />);
      await userEvent.selectOptions(place(2) as HTMLElement, '桜並木');
      expect(latest.features.sceneTour).toEqual(['sakura-day', 'underwater-reef']);
      await userEvent.selectOptions(place(2) as HTMLElement, 'なし');
      expect(latest.features.sceneTour).toEqual(['underwater-reef']);
      expect(place(2)).toHaveValue('underwater-reef');
      await userEvent.selectOptions(place(2) as HTMLElement, 'なし');
      expect(latest.features.sceneTour).toEqual([]);
      expect(place(3)).toBeNull();
    });

    it('見つけるゲームで「全部見つけたときの景色」も選ぶと、一緒に使えない理由を出す', async () => {
      const features = { ...cave.features, findGame: true, sceneTour: ['beach-day' as const] };
      render(<Harness initial={{ ...cave, features }} start={section('features')} />);
      const reason = /^全部見つけたときの景色（clearScene）とは一緒に使えません/;
      expect(screen.queryByText(reason)).toBeNull();
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: '全部見つけたときの景色' }),
        '街の夜景',
      );
      expect(screen.getByText(reason)).toBeInTheDocument();
    });

    it('背景と同じ景色になったら、選んだまま理由を出す。背景がアップロードした画像なら、どの景色も選べる', () => {
      const features = { ...cave.features, sceneTour: ['pirate-cave' as const] };
      const { unmount } = render(
        <Harness initial={{ ...cave, features }} start={section('features')} />,
      );
      expect(place(2)).toHaveValue('pirate-cave');
      expect(screen.getByText(/^同じ景色が 2 つあります。/)).toBeInTheDocument();
      unmount();
      const background = { type: 'image', file: 'image-1.jpg' } as const;
      render(<Harness initial={{ ...cave, background }} start={section('features')} />);
      expect(names(2)).toEqual(['なし', ...SCENES.map((s) => s.name)]);
    });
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

  it('揺れ方を動く見本からも選べ、「ふわふわ浮く」は項目ごと消える。案内は見本の下に出る（editor-motion-picker.md の R2・R3）', async () => {
    render(<Harness start={object(1)} />);
    const group = screen
      .getByRole('combobox', { name: '揺れ方' })
      .closest('fieldset') as HTMLElement;
    const toggle = screen
      .getAllByRole('button', { name: '見本から選ぶ' })
      .find((b) => b.querySelector('[data-motion="float"]')) as HTMLElement;
    await userEvent.click(toggle);
    const list = screen.getByRole('list', { name: '揺れ方の見本' });
    const samples = within(list);
    expect(group).toContainElement(list);
    expect(samples.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'ふわふわ浮く',
      '弾む',
      '左右に揺れる',
      '脈打つ',
      '揺れない',
    ]);
    await userEvent.click(samples.getByRole('button', { name: '脈打つ' }));
    expect(latest.objects[1]).toMatchObject({ motion: 'pulse', color: '#00FF00', scale: 2 });
    const note = screen.getByText('「体験の視点」に切り替えると動きを確かめられます');
    expect(list.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await userEvent.click(samples.getByRole('button', { name: 'ふわふわ浮く' }));
    expect(latest.objects[1]).not.toHaveProperty('motion');
  });

  it('揺れ方の案内が消えても高さを残し、別の物では捨てる（editor-motion-picker.md の R3）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    render(<Harness start={object(1)} />);
    const motion = () => screen.getByRole('combobox', { name: '揺れ方' });
    await userEvent.selectOptions(motion(), '弾む');
    const kept = screen.getByText('「体験の視点」に切り替えると動きを確かめられます').parentElement;
    await userEvent.selectOptions(motion(), 'ふわふわ浮く');
    expect(kept).toBeInTheDocument();
    expect(kept).toBeEmptyDOMElement();
    expect(kept).toHaveStyle({ minHeight: '36px' });
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    expect(kept).not.toBeInTheDocument();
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

  it('並べ方: 見本から選ぶと、距離を残して並べ方が変わり、型ごとの欄は見本の下に出る（editor-layout-picker.md の R3・R4）', async () => {
    render(<Harness start={section('layout')} />);
    const group = screen.getByRole('group', { name: '並べ方' });
    fireEvent.change(within(group).getByLabelText('距離（1〜20 m）'), { target: { value: '8' } });
    await userEvent.click(within(group).getByRole('button', { name: '見本から選ぶ' }));
    await userEvent.click(within(group).getByRole('button', { name: '正面に弧' }));
    expect(latest.layout).toEqual({ type: 'arc', distance: 8, width: 120 });
    const width = within(group).getByLabelText('広がり（30〜330 度）');
    expect(
      within(group).getByRole('list', { name: '並べ方の見本' }).compareDocumentPosition(width),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.change(width, { target: { value: '200' } });
    await userEvent.click(within(group).getByRole('button', { name: '正面に弧' }));
    expect(latest.layout).toEqual({ type: 'arc', distance: 8, width: 200 });
  });

  it('並べ方: 型ごとの欄が消えても高さを残す（editor-layout-picker.md の R3。縮むと、下までスクロールしているときに見本がずれる）', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(130);
    render(<Harness start={section('layout')} />);
    const group = screen.getByRole('group', { name: '並べ方' });
    const kept = () => group.lastElementChild;
    await userEvent.selectOptions(within(group).getByLabelText('並べ方'), 'arc');
    expect(kept()).toContainElement(within(group).getByLabelText('広がり（30〜330 度）'));
    height.mockReturnValue(65);
    await userEvent.selectOptions(within(group).getByLabelText('並べ方'), 'spiral');
    expect(within(group).queryByLabelText('広がり（30〜330 度）')).toBeNull();
    expect(kept()).toHaveStyle({ minHeight: '130px' });
    await userEvent.selectOptions(within(group).getByLabelText('並べ方'), 'manual');
    expect(kept()).toHaveStyle({ minHeight: '130px' });
  });

  it('背景: 画像を選び直す・用意した景色へ切り替える・元の画像へ戻す', async () => {
    render(<Harness start={section('background')} />);
    const group = screen.getByRole('group', { name: '背景' });
    const kind = within(group).getByLabelText('背景');
    expect(optionTexts(kind)).toEqual(['用意した景色', '自分の 360 度画像']);
    const picker = within(group).getByLabelText('360 度画像');
    expect(picker).toHaveValue('image-1.jpg');
    expect(within(group).queryByRole('list', { name: '景色' })).toBeNull();
    await userEvent.selectOptions(picker, 'image-2.png');
    expect(latest.background).toEqual({ type: 'image', file: 'image-2.png' });
    await userEvent.selectOptions(kind, 'scene');
    expect(kind).toHaveValue('scene');
    expect(latest.background).toEqual({ type: 'scene', scene: 'above-clouds' });
    expect(within(group).queryByLabelText('360 度画像')).toBeNull();
    // 画像へ戻すと、編集を始めたときの画像に戻る
    await userEvent.selectOptions(kind, 'image');
    expect(latest.background).toEqual({ type: 'image', file: 'image-1.jpg' });
  });

  it('用意した景色（scene-background.md の R11）: 見本から選ぶ。画像を選ぶのを待つ間は出さない', async () => {
    const blurred = {
      ...editConfig,
      background: BEACH,
      lp: { ...editConfig.lp, background: { type: 'blurredPanorama' as const } },
    };
    render(
      <Harness initial={blurred} uploads={[]} original={null} start={section('background')} />,
    );
    const kind = screen.getByLabelText('背景');
    const list = () => screen.queryByRole('list', { name: '景色' });
    expect(screen.getByText(/LP の背景も変わります/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '竹林の道' }));
    expect(latest.background).toEqual({ type: 'scene', scene: 'bamboo-path' });
    expect(screen.getByRole('button', { name: '竹林の道', pressed: true })).toBeInTheDocument();
    await userEvent.selectOptions(kind, 'image');
    expect(latest.background).toEqual({ type: 'scene', scene: 'bamboo-path' });
    expect(list()).toBeNull();
    await userEvent.selectOptions(kind, 'scene');
    expect(list()).toBeInTheDocument();
  });

  it.each([
    [{ type: 'turningPanorama', dim: 0.5 }, 1],
    [{ type: 'solid', color: '#FFFFFF' }, 0],
  ] as const)(
    'LP に景色を映しているときだけ、LP も変わることを伝える（%o）',
    (background, count) => {
      const initial = { ...editConfig, background: BEACH, lp: { ...editConfig.lp, background } };
      render(
        <Harness initial={initial} uploads={[]} original={null} start={section('background')} />,
      );
      expect(screen.queryAllByText(/LP の背景も変わります/)).toHaveLength(count);
    },
  );

  it('正面の向き（background-front.md の R3・R4）: つまみで変え、別の景色・画像を選ぶと中央に戻る', async () => {
    const turned = { ...editConfig, background: { ...BEACH, turn: 30 } };
    const { container } = render(<Harness initial={turned} start={section('background')} />);
    const slider = () => screen.getByRole('slider', { name: '正面にする向き' });
    const strip = () =>
      container.querySelector<HTMLElement>('[style*="background-image"]')?.style.backgroundImage;
    expect(slider()).toHaveValue('30');
    expect(strip()).toBe('url("/ar/p1/scene-beach-day-preview.jpg")');
    fireEvent.input(slider(), { target: { value: '90' } });
    fireEvent(slider(), new Event('change', { bubbles: true }));
    expect(latest.background).toEqual({ ...BEACH, turn: 90 });
    // いまと同じ景色を押し直しても、向きは残る
    await userEvent.click(screen.getByRole('button', { name: '昼の海辺' }));
    expect(latest.background).toEqual({ ...BEACH, turn: 90 });
    await userEvent.click(screen.getByRole('button', { name: '竹林の道' }));
    expect(latest.background).toEqual({ type: 'scene', scene: 'bamboo-path' });
    expect(slider()).toHaveValue('0');
    await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
    // 粗い画像の無いアップロードは、元の画像で見せる
    expect(strip()).toBe('url("/ar/p1/image-2.png")');
    fireEvent.input(slider(), { target: { value: '-45' } });
    fireEvent(slider(), new Event('change', { bubbles: true }));
    expect(latest.background).toEqual({ type: 'image', file: 'image-2.png', turn: -45 });
    await userEvent.selectOptions(screen.getByLabelText('360 度画像'), 'image-1.jpg');
    expect(latest.background).toEqual({ type: 'image', file: 'image-1.jpg' });
  });

  it('正面の向き（background-front.md の決定 4）: 始めは閉じている', async () => {
    render(
      <FoldProvider>
        <SceneInspector
          projectId="p1"
          config={{ ...editConfig, background: BEACH }}
          uploads={[]}
          errors={[]}
          originalBackground={null}
          selection={section('background')}
          onChange={vi.fn()}
          onUpload={vi.fn()}
        />
      </FoldProvider>,
    );
    expect(screen.queryByRole('slider')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '正面の向きを変える' }));
    expect(screen.getByRole('slider', { name: '正面にする向き' })).toBeInTheDocument();
  });

  it('画像が 1 枚も無ければ、画像の背景はアップロードしてから切り替わる', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-1.png', width: 9, height: 9, bytes: 1 }));
    const sky = { ...editConfig, background: BEACH };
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
    expect(latest.background).toEqual(BEACH);
    expect(within(group).queryByRole('list', { name: '景色' })).toBeNull();
    // まだ背景になっていないので、向きも選べない（background-front.md の R3）
    expect(within(group).queryByRole('slider')).toBeNull();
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
    ).toEqual([
      '見つけるゲーム',
      '手に取って見る',
      '触らないと自動で見回す',
      '物を順に線でつなぐ',
      '立体音響',
      '花火',
      '歩いて近づく',
    ]);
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
      '音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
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

  it('写真の枠（photo-frame.md の R7）: 撮影ボタンを出すときに、写真の文字・日付・QR コードのすぐ下で選べる', async () => {
    render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const frame = () => within(ui()).queryByLabelText('写真の枠') as HTMLSelectElement | null;
    expect(frame()).toBeNull();
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'bottom');
    expect(frame()).toHaveValue('none');
    expect([...(frame() as HTMLSelectElement).options].map((o) => o.text)).toEqual([
      'なし',
      '白いふち',
      'インスタント写真風',
      'ボタンの色のふち',
      '紙吹雪のふち',
      '金の二重線',
      '桜のふち',
      '雪の結晶のふち',
      'ハートのふち',
      '星空のふち',
      '紅葉のふち',
      'ハロウィンのふち',
      '青海波のふち',
      '風船のふち',
    ]);
    const fields = [...ui().querySelectorAll('select, input')];
    const qr = within(ui()).getByLabelText('この AR の QR コードを入れる');
    expect(fields[fields.indexOf(qr) + 1]).toBe(frame());

    await userEvent.selectOptions(frame() as HTMLElement, '金の二重線');
    expect(latest.ui.photoFrame).toBe('gold');
    await userEvent.selectOptions(frame() as HTMLElement, '桜のふち');
    expect(latest.ui.photoFrame).toBe('sakura');
    await userEvent.selectOptions(frame() as HTMLElement, '紅葉のふち');
    expect(latest.ui.photoFrame).toBe('maple');

    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'none');
    expect(frame()).toBeNull();
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
  });

  it('写真の日付（photo-date.md の R8）: 撮影ボタンを出すときに、写真の文字のすぐ下で ON にできる', async () => {
    render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const date = () => within(ui()).queryByRole('checkbox', { name: '撮った日付を入れる' });
    expect(date()).toBeNull();
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'bottom');
    expect(date()).not.toBeChecked();
    const fields = [...ui().querySelectorAll('select, input')];
    const caption = within(ui()).getByLabelText('写真の文字（30 文字まで）');
    expect(fields[fields.indexOf(caption) + 1]).toBe(date());

    await userEvent.click(date() as HTMLElement);
    expect(latest.ui.photoDate).toBe(true);
    expect(date()).toBeChecked();

    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'none');
    expect(date()).toBeNull();
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
  });

  it('撮った写真の見本（editor-photo-sample.md の R1・R3）: 枠・文字・日付のどれかがあるときだけ、写真の枠のすぐ下に、いまの背景で出す', async () => {
    const { unmount } = render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const sample = () => within(ui()).queryByRole('img', { name: '撮った写真の見本' });
    const choose = (label: string, value: string) =>
      userEvent.selectOptions(within(ui()).getByLabelText(label), value);
    await choose('撮影ボタン', 'bottom');
    expect(sample()).toBeNull();

    await choose('写真の枠', 'sakura');
    expect(sample()).toHaveAttribute('data-background', '/ar/p1/image-1.jpg');
    const frame = within(ui()).getByLabelText('写真の枠');
    const order = frame.compareDocumentPosition(sample() as HTMLElement);
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const reticle = within(ui()).getByRole('checkbox', { name: '照準を出す' });
    const after = reticle.compareDocumentPosition(sample() as HTMLElement);
    expect(after & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    await choose('写真の枠', 'none');
    expect(sample()).toBeNull();

    await userEvent.click(within(ui()).getByRole('checkbox', { name: '撮った日付を入れる' }));
    expect(sample()).toBeInTheDocument();
    await choose('撮影ボタン', 'none');
    expect(sample()).toBeNull();
    unmount();

    // 用意した景色なら、その景色の画像
    const ui360 = { ...editConfig.ui, photo: 'top' as const, photoDate: true };
    render(
      <Harness initial={{ ...editConfig, background: BEACH, ui: ui360 }} start={section('ui')} />,
    );
    expect(sample()).toHaveAttribute('data-background', '/ar/p1/scene-beach-day.jpg');
  });

  it('写真の QR コード（photo-qr.md の R8）: 撮影ボタンを出すときに、日付のすぐ下で ON にでき、見本が出る', async () => {
    render(<Harness start={section('ui')} />);
    const ui = () => screen.getByRole('group', { name: '体験中の UI' });
    const qr = () => within(ui()).queryByRole('checkbox', { name: 'この AR の QR コードを入れる' });
    const sample = () => within(ui()).queryByRole('img', { name: '撮った写真の見本' });
    expect(qr()).toBeNull();
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'bottom');
    expect(qr()).not.toBeChecked();
    expect(sample()).toBeNull();
    const fields = [...ui().querySelectorAll('select, input')];
    const date = within(ui()).getByLabelText('撮った日付を入れる');
    expect(fields[fields.indexOf(date) + 1]).toBe(qr());

    await userEvent.click(qr() as HTMLElement);
    expect(latest.ui.photoQr).toBe(true);
    expect(sample()).toBeInTheDocument();
    await userEvent.click(qr() as HTMLElement);
    expect(sample()).toBeNull();

    await userEvent.click(qr() as HTMLElement);
    await userEvent.selectOptions(within(ui()).getByLabelText('撮影ボタン'), 'none');
    expect(qr()).toBeNull();
    expect(sample()).toBeNull();
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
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
      '見つけるまで名前を隠す',
      '見つからないときヒントを出す',
      '物を順に線でつなぐ',
      'クリアのメッセージを出す',
      'コードをこすって出す',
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

  it('クリアのカードに出すクーポンコード・合言葉を書ける（find-game-clear-code.md の R8）', async () => {
    const initial: Ar360Config = {
      ...editConfig,
      features: {
        ...editConfig.features,
        findGame: true,
        completion: { type: 'message', heading: 'クリア', text: '景品あり' },
      },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const code = () => screen.getByLabelText('クーポンコード・合言葉（20 文字まで）');
    expect(code()).toHaveValue('');
    await userEvent.type(code(), 'AKI-2026');
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'クリア',
      text: '景品あり',
      code: 'AKI-2026',
    });
    expect(code()).not.toHaveAccessibleDescription();
    fireEvent.change(code(), { target: { value: 'A'.repeat(21) } });
    expect(code()).toHaveAccessibleDescription('20 文字以下にしてください');
    await userEvent.clear(code());
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'クリア',
      text: '景品あり',
      code: '',
    });
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
  });

  it('コードをこすって出すかを、コードの欄の下で選べる（find-game-scratch-code.md の R11）', async () => {
    const initial: Ar360Config = {
      ...editConfig,
      features: {
        ...editConfig.features,
        findGame: true,
        completion: { type: 'message', heading: 'クリア', text: '' },
      },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    const scratch = () => features.getByRole('checkbox', { name: 'コードをこすって出す' });
    const EMPTY = 'コードを書くと使えます';
    const READY = '銀色の面を指でこすると出ます';
    expect(scratch()).not.toBeChecked();
    expect(features.getByText(EMPTY)).toBeInTheDocument();
    const code = features.getByLabelText('クーポンコード・合言葉（20 文字まで）');
    await userEvent.type(code, ' ');
    expect(features.getByText(EMPTY)).toBeInTheDocument();
    await userEvent.type(code, 'AKI');
    expect(features.getByText(READY)).toBeInTheDocument();
    expect(features.queryByText(EMPTY)).toBeNull();
    await userEvent.click(scratch());
    expect(scratch()).toBeChecked();
    expect(latest.features.completion).toEqual({
      type: 'message',
      heading: 'クリア',
      text: '',
      code: ' AKI',
      codeScratch: true,
    });
    await userEvent.click(scratch());
    expect(latest.features.completion).toMatchObject({ code: ' AKI', codeScratch: false });
  });

  it('機能を OFF にすると、使えなくなる体験中の UI も出さなくし、ON に戻すと元に戻す（editor-feature-off.md）', async () => {
    const initial: Ar360Config = {
      ...editConfig,
      features: { ...editConfig.features, findGame: true, fireworks: true },
      ui: { ...editConfig.ui, sound: 'bottom', counter: 'top', reticle: true },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const toggle = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }));
    await toggle('見つけるゲーム');
    expect(latest.ui).toEqual({ ...initial.ui, counter: 'none', reticle: false });
    await toggle('花火');
    expect(latest.ui).toEqual({ ...initial.ui, sound: 'none', counter: 'none', reticle: false });
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
    // ほかの項目を開いて戻っても覚えている
    await userEvent.click(screen.getByRole('button', { name: '背景' }));
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    await toggle('見つけるゲーム');
    await toggle('花火');
    expect(latest).toEqual(initial);
  });

  it.each<[string, Partial<Ar360Config['features']>, string]>([
    ['環境音', { ambientSound: 'waves' }, '環境音'],
    ['押したときの音', { tapSound: 'bell' }, '押したときの音'],
    ['クリアの音', { findGame: true, clearSound: 'fanfare' }, 'クリアの音'],
  ])(
    '%sを「なし」にして音が無くなると、音のボタンも出さなくする（editor-feature-off.md の R2）',
    async (_, features, label) => {
      const initial: Ar360Config = {
        ...editConfig,
        features: { ...editConfig.features, ...features },
        ui: { ...editConfig.ui, sound: 'top' },
      };
      render(<Harness initial={initial} start={section('features')} />);
      const select = screen.getByRole('combobox', { name: label });
      const { value } = select as HTMLSelectElement;
      await userEvent.selectOptions(select, 'none');
      expect(latest.ui.sound).toBe('none');
      expect(draftErrors(latest, editUploads, [])).toEqual([]);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: label }), value);
      expect(latest.ui.sound).toBe('top');
    },
  );

  it('体験中の UI で選び直した物は、機能を ON に戻しても選び直したままにする（editor-feature-off.md の R3）', async () => {
    const initial: Ar360Config = {
      ...editConfig,
      features: { ...editConfig.features, findGame: true, fireworks: true },
      ui: { ...editConfig.ui, sound: 'bottom', counter: 'top', reticle: true },
    };
    render(<Harness initial={initial} start={section('features')} />);
    const toggle = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }));
    await toggle('見つけるゲーム');
    await toggle('花火');
    await userEvent.click(screen.getByRole('button', { name: '体験中の UI' }));
    for (const label of ['音のボタン', '見つけた数']) {
      await userEvent.selectOptions(screen.getByRole('combobox', { name: label }), 'top');
      expect(draftErrors(latest, editUploads, [])).not.toEqual([]);
      await userEvent.selectOptions(screen.getByRole('combobox', { name: label }), 'none');
    }
    await toggle('照準を出す');
    await toggle('照準を出す');
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    await toggle('見つけるゲーム');
    await toggle('花火');
    expect(latest.features).toEqual(initial.features);
    expect(latest.ui).toEqual({ ...initial.ui, sound: 'none', counter: 'none', reticle: false });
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

  it('花火の色を選べ、打っている途中は確定できない。花火を OFF にすれば確定できる（firework-colors.md の R3・R6）', async () => {
    render(<Harness start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    await userEvent.click(features.getByRole('checkbox', { name: '花火' }));
    await userEvent.selectOptions(features.getByLabelText('花火の色'), '色を選ぶ');
    expect(latest.features.fireworkColors).toEqual(['#E60012', '#FFFFFF']);
    expect(features.getByText(/書き出したページで空を押すと上がります/)).toBeInTheDocument();
    await userEvent.type(features.getByLabelText('花火の色 2'), '{Backspace}');
    expect(features.getByLabelText('花火の色 2')).toHaveAttribute('aria-invalid', 'true');
    expect(draftErrors(latest, editUploads, [])).not.toEqual([]);
    await userEvent.click(features.getByRole('checkbox', { name: '花火' }));
    expect(latest.features).toMatchObject({ fireworks: false, fireworkColors: ['#E60012'] });
    expect(draftErrors(latest, editUploads, [])).toEqual([]);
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

  it('押したときの演出を選べ、選んでいる間は3D ビューでは出ないことを書く（ar360-tap-burst.md の R7）', async () => {
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    const field = features.getByLabelText('押したときの演出');
    const note = '3D ビューでは出ません。書き出したページでオブジェクトを押すと出ます';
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

  it('押したときの演出を動く見本からも選べ、演出だけが変わる。案内は見本の下に出て、消えても高さを残す（editor-tap-picker.md の R2・R3・R6）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    await userEvent.click(toggleOf('.tapBurst'));
    const list = features.getByRole('list', { name: '押したときの演出の見本' });
    const samples = within(list);
    expect(samples.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '出さない',
      '紙吹雪',
      'きらめき',
      'ハート',
      '星',
    ]);
    expect(samples.getByRole('button', { pressed: true })).toHaveTextContent('出さない');
    await userEvent.click(samples.getByRole('button', { name: '星' }));
    expect(latest).toEqual({
      ...editConfig,
      features: { ...editConfig.features, tap: 'stars' },
    });
    const note = features.getByText(/^3D ビューでは出ません。/);
    expect(list.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const kept = note.parentElement;
    await userEvent.click(samples.getByRole('button', { name: '出さない' }));
    expect(kept).toBeEmptyDOMElement();
    expect(kept).toHaveStyle({ minHeight: '36px' });
  });

  it('登場のしかたを動く見本からも選べ、押すたびに「元に戻す」の別の 1 回分になる。案内は見本の下に出て、消えても高さを残す（editor-entrance-picker.md の R2〜R4・R6）', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    await userEvent.click(toggleOf('[data-entrance]'));
    const list = features.getByRole('list', { name: '登場のしかたの見本' });
    const samples = within(list);
    expect(
      samples
        .getAllByRole('button')
        .map((b) => [b.textContent, b.querySelector('svg')?.getAttribute('data-entrance')]),
    ).toEqual([
      ['ふくらむ', 'entrance-pop'],
      ['降ってくる', 'entrance-drop'],
      ['浮き上がる', 'entrance-rise'],
      ['回って現れる', 'entrance-spin'],
      ['動きなし', 'entrance-none'],
    ]);
    expect(samples.getByRole('button', { pressed: true })).toHaveTextContent('ふくらむ');
    await userEvent.click(samples.getByRole('button', { name: '回って現れる' }));
    expect(latest).toEqual({
      ...editConfig,
      features: { ...editConfig.features, entrance: 'spin' },
    });
    const note = features.getByText(/^3D ビューでは動きません。書き出したページで体験を始めた/);
    expect(list.compareDocumentPosition(note)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const kept = note.parentElement;
    await userEvent.click(samples.getByRole('button', { name: 'ふくらむ' }));
    expect(kept).toBeEmptyDOMElement();
    expect(kept).toHaveStyle({ minHeight: '36px' });
  });

  it('登場のしかたを選べ、動く種類の間は編集画面では動かないことを書く（ar360-entrance-style.md の R6）', async () => {
    render(<Harness initial={editConfig} start={section('features')} />);
    const features = within(screen.getByRole('group', { name: '機能' }));
    const field = features.getByLabelText('登場のしかた');
    const note = '3D ビューでは動きません。書き出したページで体験を始めたときに動きます';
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
    ['butterflies', ['#FFA03C', '#4FB3FF', '#FFE27A']],
    ['fireflies', ['#D8FF5C', '#A8F06A', '#FFF07A']],
    ['shootingStars', ['#FFFFFF', '#BFE3FF', '#FFE9B0']],
    ['rosePetals', ['#C8193C', '#E8607F', '#F9C6D0']],
    ['feathers', ['#FFFFFF', '#F6EEDF', '#DCE9F7']],
    ['balloons', ['#E8384F', '#FFC93C', '#2F6FED']],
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
      '蝶',
      'ホタル',
      '流れ星',
      'バラの花びら',
      '羽',
      '風船',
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
    // 消すボタンは、その色の入力欄と同じ行の右に置く（editor-look.md の R10）
    expect(within(features()).getByRole('button', { name: '色 2 を消す' }).previousSibling).toBe(
      within(features()).getByLabelText('色 2'),
    );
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

  describe('周囲の演出を見本の絵から選ぶ（editor-ambient-picker.md）', () => {
    const features = () => within(screen.getByRole('group', { name: '機能' }));
    const picker = () =>
      within(features().getByLabelText('周囲の演出').closest('[data-picker]') as HTMLElement);
    const samples = () => within(features().getByRole('list', { name: '周囲の演出の見本' }));
    const image = (button: HTMLElement) => button.querySelector('img')?.getAttribute('src') ?? null;

    it('選択欄の下に、いまの演出の絵の付いたボタンを出し、押すと選択欄と同じ順に見本を並べる（R1・R2・R5）', async () => {
      render(<Harness start={section('features')} />);
      const toggle = () => picker().getByRole('button', { name: '見本から選ぶ', expanded: false });
      expect(image(toggle())).toBeNull();
      expect(toggle().querySelector('.blank')).toBeInTheDocument();
      expect(features().queryByRole('list', { name: '周囲の演出の見本' })).toBeNull();
      await userEvent.selectOptions(features().getByLabelText('周囲の演出'), '蝶');
      expect(image(toggle())).toBe('/ambients/butterflies.jpg');

      await userEvent.click(toggle());
      const buttons = samples().getAllByRole('button');
      expect(buttons.map((b) => b.textContent)).toEqual(
        optionTexts(features().getByLabelText('周囲の演出')),
      );
      expect(buttons.map(image)).toEqual([
        null,
        ...AMBIENT_TYPES.map((type) => `/ambients/${type}.jpg`),
      ]);
      expect(samples().getByRole('button', { pressed: true })).toHaveTextContent('蝶');
      expect(
        picker().getByText(
          '見本の景色・色・粒の量は例です。別の演出を選ぶと、下の色と量も、その演出に合うものに変わります。きらめき・ホタル・流れ星は、暗い景色や画像の上で映えます',
        ),
      ).toBeInTheDocument();
      await userEvent.click(picker().getByRole('button', { name: '見本を閉じる', expanded: true }));
      expect(features().queryByRole('list', { name: '周囲の演出の見本' })).toBeNull();
    });

    it('見本を押すと、その種類の既定の色と量になり、「なし」で色と量の欄が消える（R3）', async () => {
      render(<Harness start={section('features')} />);
      await userEvent.click(picker().getByRole('button', { name: '見本から選ぶ' }));
      await userEvent.click(samples().getByRole('button', { name: 'ランタン' }));
      expect(latest.features).toEqual({
        ...editConfig.features,
        ambient: {
          type: 'lanterns',
          colors: ['#FFB347', '#FF8C42', '#FFD27F'],
          amount: 'normal',
        },
      });
      expect(features().getByLabelText('周囲の演出')).toHaveValue('lanterns');
      // 欄は見本の下に出す（上に出すと、続けて押したときに隣の見本に当たる）
      const list = features().getByRole('list', { name: '周囲の演出の見本' });
      expect(
        list.compareDocumentPosition(features().getByLabelText('色 1')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await userEvent.click(samples().getByRole('button', { name: 'なし' }));
      expect(latest.features.ambient).toEqual({ type: 'none' });
      expect(features().queryByLabelText('色 1')).toBeNull();
      expect(features().queryByLabelText('量')).toBeNull();
    });

    it('色が打ちかけのときに別の見本を押すと、既定の色に替わって誤りが消える（R3）', async () => {
      render(
        <Harness
          initial={{
            ...editConfig,
            features: {
              ...editConfig.features,
              ambient: { type: 'snow', colors: ['#GG'], amount: 'normal' },
            },
          }}
          start={section('features')}
        />,
      );
      expect(features().getByLabelText('色 1')).toBeInvalid();
      await userEvent.click(picker().getByRole('button', { name: '見本から選ぶ' }));
      await userEvent.click(samples().getByRole('button', { name: '雨' }));
      expect(features().getByLabelText('色 1')).toHaveValue('#C8D8E8');
      expect(features().getByLabelText('色 1')).toBeValid();
    });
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

  it('アップロードした画像を選んだ後に外から用意した景色に戻ったら、景色の一覧を出す', async () => {
    const onUpload = vi.fn(async () => ({ file: 'image-1.png', width: 9, height: 9, bytes: 1 }));
    const onChange = vi.fn();
    const sky = { ...editConfig, background: BEACH };
    const props = {
      projectId: 'p1',
      uploads: [] as UploadedImage[],
      errors: [],
      originalBackground: null,
      selection: section('background'),
      onChange,
      onUpload,
    };
    const { rerender } = render(<SceneInspector config={sky} {...props} />, { wrapper: OpenFolds });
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
    expect(screen.getByLabelText('背景')).toHaveValue('scene');
    expect(screen.getByRole('list', { name: '景色' })).toBeInTheDocument();
  });

  it('360 度画像を待つ間に、元に戻すなどで背景が変わったら、変わった背景を出す', async () => {
    const sky = { ...editConfig, background: BEACH };
    const props = {
      projectId: 'p1',
      uploads: [] as UploadedImage[],
      errors: [],
      originalBackground: null,
      selection: section('background'),
      onChange: vi.fn(),
      onUpload: vi.fn(),
    };
    const { rerender } = render(<SceneInspector config={sky} {...props} />, { wrapper: OpenFolds });
    await userEvent.selectOptions(screen.getByLabelText('背景'), 'image');
    expect(screen.queryByRole('list', { name: '景色' })).toBeNull();
    const before = {
      ...editConfig,
      background: { type: 'scene' as const, scene: 'candy-land' as const },
    };
    rerender(<SceneInspector config={before} {...props} />);
    expect(screen.getByLabelText('背景')).toHaveValue('scene');
    expect(screen.getByRole('button', { name: 'お菓子の国', pressed: true })).toBeInTheDocument();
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
      within(ui).getAllByText(
        '音のボタンは立体音響・花火・環境音・押したときの音・クリアの音のどれかを ON にしたときだけ出せます',
      ),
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

  it('季節・行事: 選ぶと景色と物の色がまとめて変わり、そのセットが選んだ見た目になる', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '季節・行事' }));
    const group = screen.getByRole('group', { name: '季節・行事' });
    await userEvent.click(within(group).getByRole('button', { name: 'クリスマス' }));
    expect(latest.background).toEqual({ type: 'scene', scene: 'christmas-room' });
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
