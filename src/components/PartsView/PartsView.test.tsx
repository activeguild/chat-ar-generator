import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { iconOf, looks } from '../../../test/iconOf';
import { itConfig } from '../../../test/imageTrackingConfig';
import type { ImageTrackingConfig } from '../../lib/imageTracking/config';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { PartsView } from './PartsView';

const text = {
  type: 'text',
  text: 'あ',
  color: '#000000',
  x: 0.1,
  y: 0.2,
  z: 0.3,
  size: 0.5,
  tilt: 40,
  appear: 'pop',
} as const;
const start: ImageTrackingConfig = { ...itConfig, parts: [...itConfig.parts, text] };

let latest: ImageTrackingConfig = start;
let latestSelection: PartsSelection | null = null;
let changeOutside: (config: ImageTrackingConfig) => void = () => {};
let selectOutside: (selection: PartsSelection | null) => void = () => {};

function Harness() {
  const [config, setConfig] = useState(start);
  const [selection, setSelection] = useState<PartsSelection | null>(null);
  latest = config;
  latestSelection = selection;
  changeOutside = setConfig;
  selectOutside = setSelection;
  return (
    <PartsView
      projectId="p1"
      revision={0}
      config={config}
      selection={selection}
      onSelect={setSelection}
      onChange={setConfig}
    />
  );
}

const frame = () => screen.getByTitle('3D ビュー') as HTMLIFrameElement;
function page() {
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
const from = (message: object) => ({ source: 'image-tracking-editor', ...message });
function spyFrame() {
  const spy = vi.fn();
  vi.spyOn(frame().contentWindow as Window, 'postMessage').mockImplementation(spy);
  return spy;
}

describe('PartsView', () => {
  it('操作はアイコンだけで、重ねると名前とキーが出る。再生は文字も出す', () => {
    render(<Harness />);
    const tools = screen.getByRole('group', { name: '操作' });
    expect(within(tools).getAllByRole('button').map(looks)).toEqual([
      ['移動', '移動（W）', '', 'move'],
      ['傾き', '傾き（E）', '', 'rotate-3d'],
      ['大きさ', '大きさ（R）', '', 'scaling'],
    ]);
    const play = screen.getByRole('button', { name: '再生' });
    expect(play).toHaveTextContent('再生');
    expect(iconOf(play)).toBe('play');
  });

  it('机の上の部品を、部品の編集の指定（止めて出す）つきのページで出す', () => {
    render(<Harness />);
    const html = frame().getAttribute('srcdoc') as string;
    expect(html).toContain('<base href="/ar/p1/">');
    expect(page().editor).toEqual({
      mode: 'parts',
      selected: null,
      gizmo: 'translate',
      orbit: null,
      still: true,
      revision: 0,
    });
    expect(page().parts).toEqual(start.parts);
  });

  it('ページの準備ができたら、選択と操作の種類を送る。選択・操作を変えたときは組み直さずに送る', async () => {
    render(<Harness />);
    const spy = spyFrame();
    post(from({ type: 'ready' }));
    expect(spy).toHaveBeenLastCalledWith(
      { source: 'image-tracking-editor-host', type: 'state', selected: null, mode: 'translate' },
      window.location.origin,
    );
    const doc = frame().getAttribute('srcdoc');
    act(() => selectOutside({ kind: 'part', index: 2 }));
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected: 2, mode: 'translate' }),
      window.location.origin,
    );
    await userEvent.click(screen.getByRole('button', { name: '傾き' }));
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected: 2, mode: 'rotate' }),
      window.location.origin,
    );
    expect(screen.getByRole('button', { name: '傾き' })).toHaveAttribute('aria-pressed', 'true');
    // 機能などを選んでいるときは、部品は選んでいない
    act(() => selectOutside({ kind: 'section', section: 'ui' }));
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected: null }),
      window.location.origin,
    );
    expect(frame().getAttribute('srcdoc')).toBe(doc);
  });

  it('3D ビューで押して選ぶ・外す。W・E・R の切り替えをボタンに映す', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 1 }));
    expect(latestSelection).toEqual({ kind: 'part', index: 1 });
    post(from({ type: 'select', index: null }));
    expect(latestSelection).toBeNull();
    post(from({ type: 'mode', mode: 'scale' }));
    expect(screen.getByRole('button', { name: '大きさ' })).toHaveAttribute('aria-pressed', 'true');
    // 知らない操作・無い部品は無視する
    post(from({ type: 'mode', mode: 'fly' }));
    expect(screen.getByRole('button', { name: '大きさ' })).toHaveAttribute('aria-pressed', 'true');
    post(from({ type: 'select', index: 9 }));
    post(from({ type: 'select', index: 1.5 }));
    expect(latestSelection).toBeNull();
  });

  it('動かした結果を、動いた項目だけ丸めて設定に入れ、その部品を選ぶ。組み直したページは同じ視点・選択から始める', async () => {
    render(<Harness />);
    post(from({ type: 'orbit', azimuth: 1, elevation: 0.5, distance: 3 }));
    await userEvent.click(screen.getByRole('button', { name: '大きさ' }));
    post(from({ type: 'transform', index: 2, x: 0.6789, y: 0.2, z: 0.3, size: 0.5, tilt: 40 }));
    expect(latest.parts[2]).toMatchObject({ x: 0.68, y: 0.2, z: 0.3, size: 0.5, tilt: 40 });
    expect(latestSelection).toEqual({ kind: 'part', index: 2 });
    expect(page().editor).toEqual({
      mode: 'parts',
      selected: 2,
      gizmo: 'scale',
      orbit: { azimuth: 1, elevation: 0.5, distance: 3 },
      still: true,
      revision: 0,
    });
    // 何も動いていなければ設定を変えない
    const before = latest;
    post(from({ type: 'transform', index: 2, x: 0.68, y: 0.2, z: 0.3, size: 0.5, tilt: 40 }));
    expect(latest).toBe(before);
  });

  it('遠さを自分で決めていない視点（distance が null）も、組み直したページへ引き継ぐ', () => {
    render(<Harness />);
    post(from({ type: 'orbit', azimuth: 1, elevation: 0.5, distance: null }));
    act(() => changeOutside({ ...latest, title: '別' }));
    expect(page().editor.orbit).toEqual({ azimuth: 1, elevation: 0.5, distance: null });
    // 遠さの形が違うものは受け取らない
    post(from({ type: 'orbit', azimuth: 2, elevation: 0.5, distance: 'x' }));
    post(from({ type: 'orbit', azimuth: 2, elevation: 0.5 }));
    act(() => changeOutside({ ...latest, title: 'さらに別' }));
    expect(page().editor.orbit).toEqual({ azimuth: 1, elevation: 0.5, distance: null });
  });

  it('形の違うメッセージ・別の窓・別のオリジンからのメッセージは無視する', () => {
    render(<Harness />);
    const before = latest;
    post(from({ type: 'transform', index: 2, x: 'a', y: 0, z: 0, size: 1, tilt: 0 }));
    post(from({ type: 'transform', index: 7, x: 0, y: 0, z: 0, size: 1, tilt: 0 }));
    post(from({ type: 'orbit', azimuth: 'x', elevation: 0, distance: 1 }));
    post({ source: 'other', type: 'select', index: 1 });
    post(null);
    post(from({ type: 'select', index: 1 }), window);
    post(from({ type: 'select', index: 1 }), null);
    post(from({ type: 'select', index: 1 }), frame().contentWindow, 'https://evil.example');
    post(from({ type: 'unknown' }));
    expect(latest).toBe(before);
    expect(latestSelection).toBeNull();
    // 視点の形が違えば、組み直したページでも既定の視点
    act(() => changeOutside({ ...latest, title: '別' }));
    expect(page().editor.orbit).toBeNull();
  });

  it('「再生」で登場から流すページに組み直し、設定を変えたら止めて出すページに戻る', async () => {
    render(<Harness />);
    const still = frame();
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(page().editor.still).toBe(false);
    const played = frame();
    expect(played).not.toBe(still);
    // もう一度押すと、同じ設定でも流し直す（ページを開き直す）
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(frame()).not.toBe(played);
    expect(page().editor.still).toBe(false);
    const before = latest;
    act(() => changeOutside({ ...latest, title: '別' }));
    expect(page().editor.still).toBe(true);
    // 元に戻して再生したときと同じ設定になっても、ひとりでには流さない
    act(() => changeOutside(before));
    expect(page().editor.still).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(page().editor.still).toBe(false);
  });

  it('直したら、描き終えるまで前のページを残す（editor-steady-view.md）。「再生」では上に残さない', async () => {
    render(<Harness />);
    post(from({ type: 'drawn' }));
    const before = frame();
    act(() => changeOutside({ ...latest, title: '別' }));
    expect(Array.from(document.querySelectorAll('iframe'))).toEqual([before, frame()]);
    // 選択は新しいページにだけ送る
    const spy = spyFrame();
    act(() => selectOutside({ kind: 'part', index: 1 }));
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ selected: 1 }),
      window.location.origin,
    );
    post(from({ type: 'drawn' }));
    expect(Array.from(document.querySelectorAll('iframe'))).toEqual([frame()]);
    const still = frame();
    await userEvent.click(screen.getByRole('button', { name: '再生' }));
    expect(still).toHaveClass('frame', { exact: true });
    expect(frame()).toHaveClass('frame', { exact: true });
  });

  it('組み直したページの準備ができるまでに押した W・E・R も効く。一覧や設定の欄のキーは受けない（editor-steady-view.md の R4）', () => {
    render(
      <div role="dialog" tabIndex={-1}>
        <input aria-label="欄" />
        <Harness />
      </div>,
    );
    const pressed = (name: string) =>
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    const outer = screen.getByRole('dialog');
    fireEvent.keyDown(outer, { key: 'E' });
    pressed('傾き');
    fireEvent.keyDown(screen.getByLabelText('欄'), { key: 'r' });
    fireEvent.keyDown(outer, { key: 'r', ctrlKey: true });
    fireEvent.keyDown(outer, { key: 'x' });
    pressed('傾き');
    // 開いたページの中で押したとき
    const page = frame().contentWindow as Window;
    post({ source: 'ar360-editor', type: 'opened' });
    fireEvent.keyDown(page.document.body, { key: 'r' });
    pressed('大きさ');
    const spy = spyFrame();
    post(from({ type: 'ready' }));
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ mode: 'scale' }),
      window.location.origin,
    );
    // 準備ができた後は、ページからの知らせ（mode）で切り替える
    fireEvent.keyDown(outer, { key: 'w' });
    pressed('大きさ');
    act(() => changeOutside({ ...latest, title: '別' }));
    fireEvent.keyDown(outer, { key: 'w' });
    pressed('移動');
  });

  it('打っている途中の色は灰色にして見せる', () => {
    render(<Harness />);
    act(() => changeOutside({ ...latest, parts: [{ ...text, color: '#00' }] }));
    expect(page().parts[0].color).toBe('#888888');
  });
});
