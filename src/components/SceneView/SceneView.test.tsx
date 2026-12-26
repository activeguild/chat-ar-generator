import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { iconOf, looks } from '../../../test/iconOf';
import type { Ar360Config } from '../../lib/ar360/config';
import { type Placement, placeObjects } from '../../lib/ar360/layout';
import type { SceneSelection } from '../SceneHierarchy/SceneHierarchy';
import { SceneView } from './SceneView';

let latest: Ar360Config = editConfig;
let latestSelection: SceneSelection | null = null;
let selectOutside: (selection: SceneSelection | null) => void = () => {};
let changeOutside: (config: Ar360Config) => void = () => {};

function Harness() {
  const [config, setConfig] = useState(editConfig);
  const [selection, setSelection] = useState<SceneSelection | null>(null);
  latest = config;
  latestSelection = selection;
  selectOutside = setSelection;
  changeOutside = setConfig;
  return (
    <SceneView
      projectId="p1"
      revision={0}
      config={config}
      selection={selection}
      onSelect={setSelection}
      onChange={setConfig}
    />
  );
}

/** 触れるほうのページ（直した後は、描き終わるまで前のページも残っている） */
const frame = () => document.querySelector('iframe:not([inert])') as HTMLIFrameElement;
/** 3D ビューのページに埋め込んだ最初の状態 */
function embedded() {
  const html = frame().getAttribute('srcdoc') as string;
  const json = /<script type="application\/json" id="editor-state">(.*?)<\/script>/.exec(html)?.[1];
  return JSON.parse(json as string);
}
/** 体験の視点のページの設定 */
function experience() {
  const html = frame().getAttribute('srcdoc') as string;
  const json = /<script type="application\/json" id="ar-config">(.*?)<\/script>/.exec(html)?.[1];
  return JSON.parse(json as string);
}
function post(
  data: unknown,
  source: Window | null = frame().contentWindow,
  origin = window.location.origin,
) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source, origin }));
  });
}
const from = (message: object) => ({ source: 'ar360-editor', ...message });
/** 3D ビューへ送った状態 */
function sentStates(spy: ReturnType<typeof vi.fn>) {
  return spy.mock.calls.map(([message, origin, source]) => {
    expect(origin).toBe(window.location.origin);
    expect(source).toBe(window);
    expect(message).toMatchObject({ source: 'ar360-editor-host', type: 'state' });
    return (message as { state: Record<string, unknown> }).state;
  });
}
function spyFrame() {
  const spy = vi.fn();
  const view = frame().contentWindow as Window;
  vi.spyOn(view, 'postMessage').mockImplementation(spy);
  view.addEventListener('message', ({ data, origin, source }) => spy(data, origin, source));
  return spy;
}

describe('SceneView', () => {
  it('3D ビューにも、周囲の演出の色のうち打っている途中のものを外して送る（量などの変更はすぐ映る）', () => {
    render(<Harness />);
    const spy = spyFrame();
    post(from({ type: 'ready' }));
    act(() =>
      changeOutside({
        ...editConfig,
        features: {
          ...editConfig.features,
          ambient: { type: 'snow', colors: ['#FFFFFF', '#FF'], amount: 'many' },
        },
      }),
    );
    expect(sentStates(spy).at(-1)).toMatchObject({
      ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'many' },
    });
  });

  it('体験の視点は、周囲の演出の色を打っている途中（#RRGGBB でない）には組み直さない', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    const withColor = (color: string): Ar360Config => ({
      ...editConfig,
      features: {
        ...editConfig.features,
        ambient: { type: 'snow', colors: [color], amount: 'normal' },
      },
    });
    act(() => changeOutside(withColor('#FFFFFF')));
    const doc = frame().getAttribute('srcdoc');
    expect(experience().features.ambient.colors).toEqual(['#FFFFFF']);
    act(() => changeOutside(withColor('#00')));
    // 打っている途中の色は見せない（粒は消える）
    expect(experience().features.ambient).toEqual({ type: 'none' });
    const typing = frame().getAttribute('srcdoc');
    expect(typing).not.toBe(doc);
    act(() => changeOutside(withColor('#00A')));
    expect(frame().getAttribute('srcdoc')).toBe(typing);
    // 打っている途中でも、ほかの編集はすぐ映る
    act(() =>
      changeOutside({
        ...withColor('#00AA'),
        features: { ...withColor('#00AA').features, fireworks: true },
      }),
    );
    expect(experience().features.fireworks).toBe(true);
    act(() => changeOutside(withColor('#00AA00')));
    expect(experience().features.ambient.colors).toEqual(['#00AA00']);
  });

  it('グリッドの 3D ビューを開く（最初の状態をページに埋め込む）。操作と視点のボタン', () => {
    render(<Harness />);
    expect(frame().title).toBe('3D ビュー');
    expect(frame()).toHaveClass('frame');
    expect(embedded()).toMatchObject({
      objects: editConfig.objects,
      selected: null,
      mode: 'translate',
    });
    expect(embedded().placements).toHaveLength(4);
    const tools = screen.getByRole('group', { name: '操作' });
    expect(
      within(tools)
        .getAllByRole('button')
        .map((b) => looks(b)),
    ).toEqual([
      ['移動', '移動（W）。矢印キーで少しずつ動かせます（Shift＋↑↓ で高さ）', '', 'move'],
      ['向き', '向き（E）', '', 'rotate-3d'],
      ['大きさ', '大きさ（R）', '', 'scaling'],
    ]);
    expect(within(tools).getByRole('button', { name: '移動' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const views = screen.getByRole('group', { name: '視点' });
    expect(
      within(views)
        .getAllByRole('button')
        .map((b) => [b.textContent, iconOf(b)]),
    ).toEqual([
      ['グリッド', 'grid-3x3'],
      ['体験の視点', 'eye'],
    ]);
    expect(within(views).getByRole('button', { name: 'グリッド' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(views).getByRole('button', { name: '体験の視点' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('準備ができたら状態を送り、選択・操作・設定が変わるたびに送り直す（ページは組み直さない）', async () => {
    render(<Harness />);
    const doc = frame().getAttribute('srcdoc');
    const spy = spyFrame();
    expect(spy).not.toHaveBeenCalled();
    post(from({ type: 'ready' }));
    expect(sentStates(spy).at(-1)).toMatchObject({ selected: null, mode: 'translate' });
    act(() => selectOutside({ kind: 'object', index: 2 }));
    expect(sentStates(spy).at(-1)).toMatchObject({ selected: 2 });
    await userEvent.click(screen.getByRole('button', { name: '向き' }));
    expect(sentStates(spy).at(-1)).toMatchObject({ selected: 2, mode: 'rotate' });
    expect(screen.getByRole('button', { name: '向き' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '移動' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '大きさ' })).toHaveAttribute('aria-pressed', 'false');
    // シーンの項目を選んでいるときは、オブジェクトは選ばれていない
    act(() => selectOutside({ kind: 'section', section: 'ui' }));
    expect(sentStates(spy).at(-1)).toMatchObject({ selected: null });
    const count = spy.mock.calls.length;
    // 同じ状態なら送らない
    act(() => selectOutside({ kind: 'section', section: 'features' }));
    expect(spy.mock.calls.length).toBe(count);
    expect(frame().getAttribute('srcdoc')).toBe(doc);
  });

  it('3D ビューで選ぶ・外す・キーで操作を変える・動かす', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 1 }));
    expect(latestSelection).toEqual({ kind: 'object', index: 1 });
    post(from({ type: 'select', index: null }));
    expect(latestSelection).toBeNull();
    post(from({ type: 'select', index: 0 }));
    expect(latestSelection).toEqual({ kind: 'object', index: 0 });
    post(from({ type: 'select', index: -1 }));
    expect(latestSelection).toEqual({ kind: 'object', index: 0 });
    post(from({ type: 'select', index: null }));
    post(from({ type: 'mode', mode: 'scale' }));
    expect(screen.getByRole('button', { name: '大きさ' })).toHaveAttribute('aria-pressed', 'true');
    post(from({ type: 'mode', mode: 'fly' }));
    expect(screen.getByRole('button', { name: '大きさ' })).toHaveAttribute('aria-pressed', 'true');
    post(
      from({
        type: 'transform',
        index: 2,
        position: { x: 0, y: 1.5, z: 4 },
        rotation: { x: 0, y: 45, z: 0 },
        scale: 1.25,
      }),
    );
    expect(latest.layout).toEqual({ type: 'manual' });
    expect(latest.objects[2]).toMatchObject({
      azimuth: 180,
      distance: 4,
      height: 1.5,
      rotation: { x: 0, y: 45, z: 0 },
      scale: 1.25,
    });
    expect(latestSelection).toEqual({ kind: 'object', index: 2 });
  });

  it('動かしていない値は変えない: 押しただけなら設定はそのまま、向き・大きさだけなら並べ方は型のまま', () => {
    render(<Harness />);
    // ring・距離 6: 2 つ目は右（X 6・Z 0）、高さ 1、大きさ 2
    const still = {
      type: 'transform',
      index: 1,
      position: { x: 6.02, y: 1, z: -0.01 },
      rotation: { x: 0, y: 0.2, z: 0 },
      scale: 2.001,
    };
    post(from(still));
    expect(latest).toBe(editConfig);
    expect(latestSelection).toEqual({ kind: 'object', index: 1 });
    post(from({ ...still, rotation: { x: 0, y: 90, z: 0 } }));
    expect(latest.layout).toEqual(editConfig.layout);
    expect(latest.objects[1]).toEqual({
      ...editConfig.objects[1],
      rotation: { x: 0, y: 90, z: 0 },
    });
    post(from({ ...still, rotation: { x: 0, y: 90, z: 0 }, scale: 1.5 }));
    expect(latest.layout).toEqual(editConfig.layout);
    expect(latest.objects[1]).toMatchObject({ scale: 1.5, rotation: { x: 0, y: 90, z: 0 } });
    // 位置が 0.05 m 以上変わったときだけ「個別に指定」にする
    post(
      from({
        ...still,
        position: { x: 6, y: 1.1, z: 0 },
        rotation: { x: 0, y: 90, z: 0 },
        scale: 1.5,
      }),
    );
    expect(latest.layout).toEqual({ type: 'manual' });
    expect(latest.objects[1]).toMatchObject({ height: 1.1, distance: 6, azimuth: 90 });
  });

  it.each([
    { type: 'ring', distance: Number.NaN } as const,
    { type: 'arc', distance: 6, width: Number.NaN } as const,
  ])(
    '並べ方の欄が空（$type）でも、送る位置は読める値で、向きだけを変えたら並べ方は型のまま',
    async (layout) => {
      render(<Harness />);
      const spy = spyFrame();
      post(from({ type: 'ready' }));
      act(() => changeOutside({ ...editConfig, layout }));
      const filled =
        layout.type === 'ring' ? { ...layout, distance: 5 } : { ...layout, width: 120 };
      const { placements } = sentStates(spy).at(-1) as { placements: Placement[] };
      expect(placements).toEqual(placeObjects(editConfig.objects, filled));
      const { azimuth, distance, height } = placements[2] as Placement;
      const rad = (azimuth * Math.PI) / 180;
      post(
        from({
          type: 'transform',
          index: 2,
          position: { x: Math.sin(rad) * distance, y: height, z: -Math.cos(rad) * distance },
          rotation: { x: 0, y: 45, z: 0 },
          scale: 1,
        }),
      );
      expect(latest.layout).toEqual(layout);
      expect(latest.objects[2]).toEqual({
        ...editConfig.objects[2],
        rotation: { x: 0, y: 45, z: 0 },
      });
      await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
      expect(experience().placements).toEqual(placements);
    },
  );

  describe('体験の視点で選んだ物を知らせる（editor-look-at-selected.md）', () => {
    const selects = (spy: ReturnType<typeof vi.fn>) =>
      spy.mock.calls.map(([message, origin]) => {
        expect(origin).toBe(window.location.origin);
        expect(message).toMatchObject({ source: 'ar360-editor-host', type: 'select' });
        return (message as { index: number | null }).index;
      });
    const open = async () => {
      render(<Harness />);
      await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
      return spyFrame();
    };

    it('一覧で選ぶたびに送り、物以外を選ぶと「無し」を送る。ページは組み直さない', async () => {
      const spy = await open();
      const doc = frame().getAttribute('srcdoc');
      act(() => selectOutside({ kind: 'object', index: 2 }));
      act(() => selectOutside({ kind: 'object', index: 0 }));
      act(() => selectOutside({ kind: 'section', section: 'ui' }));
      // 物を選んでいないままなら送らない
      act(() => selectOutside({ kind: 'section', section: 'features' }));
      expect(selects(spy)).toEqual([2, 0, null]);
      expect(frame().getAttribute('srcdoc')).toBe(doc);
    });

    it('ページの準備ができたら、読み込む間に選び直した分を送る', async () => {
      const spy = await open();
      act(() => selectOutside({ kind: 'object', index: 3 }));
      post(from({ type: 'ready' }));
      expect(selects(spy)).toEqual([3, 3]);
    });

    it('設定も一緒に変わったら（物を足したなど）、前のページには送らず、選んだ物を入れて組み直す', async () => {
      const spy = await open();
      const objects = [...editConfig.objects, editConfig.objects[0]] as Ar360Config['objects'];
      act(() => {
        changeOutside({ ...editConfig, objects });
        selectOutside({ kind: 'object', index: 4 });
      });
      expect(spy).not.toHaveBeenCalled();
      expect(experience().editor.selected).toBe(4);
    });

    it('設定を直したら、描き終えるまで前のページを残す（editor-steady-view.md）。前のページからの知らせは受け取らない', async () => {
      await open();
      post(from({ type: 'drawn' }));
      const before = frame();
      act(() => changeOutside({ ...editConfig, title: '別' }));
      expect(Array.from(document.querySelectorAll('iframe'))).toEqual([before, frame()]);
      expect(before).not.toBe(frame());
      post(from({ type: 'select', index: 1 }), before.contentWindow);
      expect(latestSelection).toBeNull();
      post(from({ type: 'drawn' }));
      expect(Array.from(document.querySelectorAll('iframe'))).toEqual([frame()]);
      expect(experience().title).toBe('別');
    });

    it('同じ物を選び直したときも送る（見回した後に、もう一度そちらを向けるように）', async () => {
      const spy = await open();
      act(() => selectOutside({ kind: 'object', index: 2 }));
      act(() => selectOutside({ kind: 'object', index: 2 }));
      expect(selects(spy)).toEqual([2, 2]);
    });

    it('3D を押して選んだ分は、光らせ方だけを揃え（向きは変えない）、続けて一覧で同じ物を選べば向かせる', async () => {
      const spy = await open();
      post(from({ type: 'select', index: 1 }));
      expect(latestSelection).toEqual({ kind: 'object', index: 1 });
      act(() => selectOutside({ kind: 'object', index: 1 }));
      expect(selects(spy)).toEqual([1, 1]);
      expect(spy.mock.calls.map(([message]) => message.turn)).toEqual([false, true]);
    });

    it('3D をドラッグして選んだ分も、向きは変えない', async () => {
      await open();
      post(from({ type: 'move', index: 1, azimuth: 90, height: 1 }));
      const spy = spyFrame();
      post(from({ type: 'ready' }));
      expect(spy.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'select', index: 1, turn: false });
    });

    it('グリッドに戻した後に、閉じる前の体験の視点のページから準備の知らせが届いても、グリッドの準備ができたとみなさない', async () => {
      await open();
      const closed = frame().contentWindow;
      await userEvent.click(screen.getByRole('button', { name: 'グリッド' }));
      const spy = spyFrame();
      post(from({ type: 'ready' }), closed);
      act(() => selectOutside({ kind: 'object', index: 1 }));
      expect(spy).not.toHaveBeenCalled();
      post(from({ type: 'ready' }));
      expect(sentStates(spy).at(-1)).toMatchObject({ selected: 1 });
    });

    it('グリッドには送らない', () => {
      render(<Harness />);
      const spy = spyFrame();
      post(from({ type: 'ready' }));
      act(() => selectOutside({ kind: 'object', index: 1 }));
      expect(sentStates(spy).at(-1)).toMatchObject({ selected: 1 });
    });
  });

  it('位置がちょうど 0.05 m 変わったら「個別に指定」にする', () => {
    render(<Harness />);
    post(
      from({
        type: 'transform',
        index: 1,
        position: { x: 6, y: 1, z: 0.05 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 2,
      }),
    );
    expect(latest.layout).toEqual({ type: 'manual' });
  });

  it('押しただけなら変更を知らせない（選択だけ知らせる）', () => {
    const onChange = vi.fn();
    const onSelect = vi.fn();
    render(
      <SceneView
        projectId="p1"
        revision={0}
        config={editConfig}
        selection={null}
        onSelect={onSelect}
        onChange={onChange}
      />,
    );
    post(
      from({
        type: 'transform',
        index: 1,
        position: { x: 6, y: 1, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: 2,
      }),
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith({ kind: 'object', index: 1 });
  });

  it('端数のある向き（22.5 度）のものを押しただけでも、変更を知らせない', () => {
    const onChange = vi.fn();
    const objects = editConfig.objects.map((o, i) =>
      i === 1 ? { ...o, rotation: { x: 22.5, y: 0, z: 0 } } : o,
    );
    render(
      <SceneView
        projectId="p1"
        revision={0}
        config={{ ...editConfig, objects }}
        selection={null}
        onSelect={vi.fn()}
        onChange={onChange}
      />,
    );
    post(
      from({
        type: 'transform',
        index: 1,
        position: { x: 6, y: 1, z: 0 },
        rotation: { x: 22.5, y: 0, z: 0 },
        scale: 2,
      }),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('形の違う知らせ・3D ビュー以外からの知らせは無視する', () => {
    render(<Harness />);
    const transform = {
      type: 'transform',
      index: 0,
      position: { x: 1, y: 0, z: -3 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: 1,
    };
    post(from(transform), window);
    post(from(transform), null);
    post(from(transform), frame().contentWindow, 'https://evil.example');
    post({ ...transform, source: 'other' });
    post(null);
    post(from({ ...transform, index: 4 }));
    post(from({ ...transform, position: { x: 1, y: 0 } }));
    post(from({ ...transform, position: null }));
    post(from({ ...transform, rotation: { x: 0, y: '0', z: 0 } }));
    post(from({ ...transform, scale: Number.NaN }));
    post(from({ type: 'move', index: 0, azimuth: Number.POSITIVE_INFINITY, height: 0 }));
    post(from({ type: 'move', index: 0, azimuth: 10, height: '1' }));
    post(from({ type: 'move', index: 9, azimuth: 10, height: 1 }));
    post(from({ type: 'select', index: 4 }));
    post(from({ type: 'select', index: '1' }));
    post(from({ type: 'unknown' }));
    post(from({ type: 'unknown', index: 0, azimuth: 10, height: 1 }));
    expect(latest).toBe(editConfig);
    expect(latestSelection).toBeNull();
  });

  it('体験の視点に切り替えると、中心から見回すページを出し、ドラッグで方角と高さを動かす', async () => {
    render(<Harness />);
    act(() => selectOutside({ kind: 'object', index: 1 }));
    await userEvent.click(screen.getByRole('button', { name: '体験の視点' }));
    expect(frame().title).toBe('体験の視点');
    expect(screen.getByRole('button', { name: '体験の視点' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'グリッド' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    // 体験の視点のページが準備できたら、選んだ物だけを送る（3D ビュー向けの状態は送らない）
    const experienceSpy = spyFrame();
    post(from({ type: 'ready' }));
    expect(experienceSpy.mock.calls).toEqual([
      [
        { source: 'ar360-editor-host', type: 'select', index: 1, turn: true },
        window.location.origin,
      ],
    ]);
    expect(frame().getAttribute('srcdoc')).toContain('<base href="/ar/p1/">');
    expect(experience().editor).toEqual({
      mode: 'scene',
      view: null,
      selected: 1,
      focus: false,
      revision: 0,
    });
    for (const tool of within(screen.getByRole('group', { name: '操作' })).getAllByRole('button')) {
      expect(tool).toBeDisabled();
    }
    // 選択だけ変わったときは組み直さない
    const doc = frame().getAttribute('srcdoc');
    post(from({ type: 'select', index: 3 }));
    expect(latestSelection).toEqual({ kind: 'object', index: 3 });
    expect(frame().getAttribute('srcdoc')).toBe(doc);
    // 見回した向きは、組み直したページでも使う（設定が変わるたびに正面へ戻さない）
    post(from({ type: 'view', yaw: 90, pitch: -10 }));
    post(from({ type: 'view', yaw: '30', pitch: 0 }));
    post(from({ type: 'move', index: 3, azimuth: 200.04, height: 1.5 }));
    expect(latest.objects[3]).toMatchObject({ azimuth: 200, height: 1.5, distance: 6 });
    expect(experience().editor.view).toEqual({ yaw: 90, pitch: -10 });
    expect(experience().objects[3]).toMatchObject({ azimuth: 200 });
    expect(experience().editor.selected).toBe(3);
    // グリッドに戻すと、準備ができるまで状態を送らない
    await userEvent.click(screen.getByRole('button', { name: 'グリッド' }));
    expect(frame().title).toBe('3D ビュー');
    const spy = spyFrame();
    act(() => selectOutside({ kind: 'object', index: 0 }));
    expect(spy).not.toHaveBeenCalled();
    post(from({ type: 'ready' }));
    expect(sentStates(spy).at(-1)).toMatchObject({ selected: 0 });
  });

  it('外したら知らせを聞くのをやめる', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<Harness />);
    unmount();
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
  });
});
