import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { iconOf } from '../../../test/iconOf';
import { stubResizeObserver } from '../../../test/resizeObserver';
import type { ArConfig } from '../../lib/ar/config';
import { LpCanvas } from './LpCanvas';

let latest: ArConfig = editConfig;
let latestSelected: number | null = null;
let setOutside: (config: ArConfig) => void = () => {};
let selectOutside: (index: number | null) => void = () => {};

function Harness({ initial = editConfig }: { initial?: ArConfig }) {
  const [config, setConfig] = useState<ArConfig>(initial);
  const [selected, setSelected] = useState<number | null>(null);
  latest = config;
  latestSelected = selected;
  setOutside = setConfig;
  selectOutside = setSelected;
  return (
    <LpCanvas
      projectId="p1"
      revision={0}
      config={config}
      selected={selected}
      onSelect={setSelected}
      onChange={setConfig}
    />
  );
}

const frame = () => screen.getByTitle('LP のキャンバス') as HTMLIFrameElement;
const srcDoc = () => frame().getAttribute('srcdoc') as string;
function shown() {
  const json = /<script type="application\/json" id="ar-config">(.*?)<\/script>/.exec(
    srcDoc(),
  )?.[1];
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

describe('LpCanvas', () => {
  it('画面の大きさは、文字の前にアイコンを添える', () => {
    render(<Harness />);
    const sizes = within(screen.getByRole('group', { name: '画面の大きさ' })).getAllByRole(
      'button',
    );
    expect(sizes.map((b) => [b.textContent, iconOf(b)])).toEqual([
      ['スマホ', 'smartphone'],
      ['PC', 'monitor'],
    ]);
  });

  it('生成ページの LP を編集の形で出す（プロジェクトの画像を読めるように base を付ける）', () => {
    render(<Harness />);
    expect(frame()).toHaveClass('canvas');
    expect(srcDoc()).toContain('<base href="/ar/p1/">');
    expect(shown().editor).toEqual({
      mode: 'lp',
      view: null,
      selected: null,
      focus: false,
      revision: 0,
    });
    expect(shown().lp).toEqual(editConfig.lp);
  });

  it('キャンバスで押して選ぶと、その部品の文字にすぐ入力できる形で組み直す。何も無いところで外す', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 1 }));
    expect(latestSelected).toBe(1);
    expect(shown().editor).toMatchObject({ selected: 1, focus: true });
    post(from({ type: 'select', index: null }));
    expect(latestSelected).toBeNull();
    expect(shown().editor).toMatchObject({ selected: null, focus: false });
    // 外から選んだときは入力位置を置かない
    act(() => selectOutside(2));
    expect(shown().editor).toMatchObject({ selected: 2, focus: false });
  });

  it('選んでいる部品をもう一度押しても、あとで右の設定を変えたときに入力位置を奪わない', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 1 }));
    post(from({ type: 'select', index: 1 }));
    act(() => setOutside({ ...latest, lp: { ...latest.lp, align: 'left' } }));
    expect(shown().lp.align).toBe('left');
    expect(shown().editor).toMatchObject({ selected: 1, focus: false });
  });

  it('キャンバスで書き換えた文字は設定に入れるが、ページは組み直さない（入力位置を保つ）', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 0 }));
    const before = srcDoc();
    post(from({ type: 'text', index: 0, text: '星の森' }));
    expect(latest.lp.blocks[0]).toEqual({ type: 'heading', text: '星の森', size: 'large' });
    expect(srcDoc()).toBe(before);
    post(from({ type: 'text', index: 0, text: '星の森へ' }));
    expect(latest.lp.blocks[0]).toEqual({ type: 'heading', text: '星の森へ', size: 'large' });
    expect(srcDoc()).toBe(before);
    // 外で直したときは、書き換えた分も含めて組み直す
    act(() => setOutside({ ...latest, lp: { ...latest.lp, align: 'left' } }));
    expect(shown().lp.align).toBe('left');
    expect(shown().lp.blocks[0].text).toBe('星の森へ');
    // 別の部品を選んだときも、最新の設定で組み直す
    post(from({ type: 'text', index: 0, text: '月の森' }));
    post(from({ type: 'select', index: 1 }));
    expect(shown().lp.blocks[0].text).toBe('月の森');
  });

  it('書き換えた文字を元に戻したら、ページを読み直す（同じ中身の srcdoc では読み直されない）', () => {
    render(<Harness />);
    post(from({ type: 'select', index: 0 }));
    const page = frame();
    const before = srcDoc();
    post(from({ type: 'text', index: 0, text: '星の森' }));
    const typed = latest;
    expect(frame()).toBe(page);
    act(() => setOutside(editConfig));
    expect(frame()).not.toBe(page);
    expect(shown().lp.blocks[0].text).toBe('夜の森');
    expect(shown().editor).toMatchObject({ selected: 0, focus: false });
    expect(srcDoc()).not.toBe(before);
    // 打って消した後のように、中身が同じで別に作られた設定へ戻したときも読み直す
    const again = frame();
    post(from({ type: 'text', index: 0, text: '星' }));
    act(() => setOutside(structuredClone(editConfig)));
    expect(frame()).not.toBe(again);
    expect(shown().lp.blocks[0].text).toBe('夜の森');
    // やり直すと、書き換えた文字で組み直す
    const reverted = frame();
    act(() => setOutside(typed));
    expect(shown().lp.blocks[0].text).toBe('星の森');
    expect(frame()).toBe(reverted);
    // 読み直したページからの書き換えも受け取る
    post(from({ type: 'text', index: 0, text: '月の森' }));
    expect(latest.lp.blocks[0]).toMatchObject({ text: '月の森' });
  });

  it('箇条書きの各行を書き換える', () => {
    render(
      <Harness
        initial={{
          ...editConfig,
          lp: {
            ...editConfig.lp,
            blocks: [{ type: 'list', items: ['一', '二'] }, ...editConfig.lp.blocks],
          },
        }}
      />,
    );
    const before = srcDoc();
    post(from({ type: 'items', index: 0, items: ['いち', 'に'] }));
    expect(latest.lp.blocks[0]).toEqual({ type: 'list', items: ['いち', 'に'] });
    expect(srcDoc()).toBe(before);
    // 文字でない行が混ざっていたら書き換えない
    post(from({ type: 'items', index: 0, items: ['さん', 3] }));
    expect(latest.lp.blocks[0]).toEqual({ type: 'list', items: ['いち', 'に'] });
  });

  it('つまみで並べ替えると、順番を変えて動かした部品を選び、組み直す', () => {
    render(<Harness />);
    post(from({ type: 'reorder', from: 2, to: 0 }));
    expect(latest.lp.blocks.map((b) => b.type)).toEqual(['button', 'heading', 'text']);
    expect(latestSelected).toBe(0);
    expect(shown().lp.blocks.map((b: { type: string }) => b.type)).toEqual([
      'button',
      'heading',
      'text',
    ]);
    expect(shown().editor).toMatchObject({ selected: 0, focus: false });
  });

  it('キャンバス以外からの知らせ・形の違う知らせは無視する', () => {
    render(<Harness />);
    const before = srcDoc();
    post(from({ type: 'select', index: 1 }), window);
    post(from({ type: 'select', index: 1 }), null);
    post(from({ type: 'select', index: 1 }), frame().contentWindow, 'https://evil.example');
    post({ source: 'other', type: 'select', index: 1 });
    post(null);
    post(from({ type: 'select', index: 3 }));
    post(from({ type: 'select', index: -1 }));
    post(from({ type: 'select', index: 0.5 }));
    post(from({ type: 'select', index: '1' }));
    post(from({ type: 'text', index: 3, text: 'x' }));
    post(from({ type: 'text', index: 0, text: 5 }));
    post(from({ type: 'items', index: 4, items: ['x'] }));
    post(from({ type: 'items', index: 0, items: 'x' }));
    post(from({ type: 'items', index: 0, items: [1] }));
    post(from({ type: 'reorder', from: 0, to: 3 }));
    post(from({ type: 'reorder', from: -1, to: 0 }));
    post(from({ type: 'move', index: 0, azimuth: 10, height: 1 }));
    post(from({ type: 'unknown', index: 1 }));
    post(from({ type: 'unknown', from: 2, to: 0 }));
    expect(latest).toBe(editConfig);
    expect(latestSelected).toBeNull();
    expect(srcDoc()).toBe(before);
  });

  it('外したら知らせを聞くのをやめる', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<Harness />);
    unmount();
    expect(remove).toHaveBeenCalledWith('message', expect.any(Function));
  });

  describe('スマホと PC の切り替え', () => {
    const area = { width: 0, height: 0 };
    let resize: ReturnType<typeof stubResizeObserver>;
    beforeEach(() => {
      resize = stubResizeObserver();
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => area.width);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => area.height);
    });
    const place = (width: number, height: number) => Object.assign(area, { width, height });
    const button = (name: string) => screen.getByRole('button', { name });
    const noteBox = () => screen.getByText(/大きさで表示しています/);
    const note = () =>
      noteBox().style.visibility === 'hidden' ? undefined : noteBox().textContent;
    const box = () => frame().parentElement as HTMLElement;

    it('開いたときはスマホの画面（390×664）を等倍で出す', () => {
      place(800, 700);
      render(<Harness />);
      expect(screen.getByRole('group', { name: '画面の大きさ' })).toBeInTheDocument();
      expect(button('スマホ')).toHaveAttribute('aria-pressed', 'true');
      expect(button('PC')).toHaveAttribute('aria-pressed', 'false');
      expect(frame()).toHaveStyle({ width: '390px', height: '664px', transform: 'scale(1)' });
      expect(box()).toHaveStyle({ width: '390px', height: '664px' });
      expect(note()).toBeUndefined();
    });

    it('PC の画面（1280×720）は、比を保って置く場所に収まるよう縮め、何 % かを出す。ページは読み直さない', () => {
      place(640, 700);
      render(<Harness />);
      const before = frame();
      const doc = srcDoc();
      fireEvent.click(button('PC'));
      expect(button('PC')).toHaveAttribute('aria-pressed', 'true');
      expect(button('スマホ')).toHaveAttribute('aria-pressed', 'false');
      expect(frame()).toHaveStyle({ width: '1280px', height: '720px', transform: 'scale(0.5)' });
      expect(box()).toHaveStyle({ width: '640px', height: '360px' });
      expect(note()).toBe('実際の 50% の大きさで表示しています');
      expect(frame()).toBe(before);
      expect(srcDoc()).toBe(doc);
      expect(latest).toBe(editConfig);
    });

    it('縦が足りないときは縦に合わせて縮める', () => {
      place(800, 332);
      render(<Harness />);
      expect(box()).toHaveStyle({ width: '195px', height: '332px' });
      expect(note()).toBe('実際の 50% の大きさで表示しています');
    });

    it.each([
      [390, 664, undefined],
      [389, 664, '実際の 99% の大きさで表示しています'],
      [391, 665, undefined],
      [390, 663, '実際の 99% の大きさで表示しています'],
    ])('置く場所が %d×%d のときの文', (width, height, text) => {
      place(width, height);
      render(<Harness />);
      expect(note()).toBe(text);
    });

    it('窓の大きさが変わると縮め方も変わる。隠れて大きさが無くなった間は前のままにする', () => {
      place(800, 700);
      const { unmount } = render(<Harness />);
      place(195, 700);
      resize.fire();
      expect(frame()).toHaveStyle({ transform: 'scale(0.5)' });
      place(0, 0);
      resize.fire();
      expect(frame()).toHaveStyle({ transform: 'scale(0.5)' });
      unmount();
      expect(resize.disconnect).toHaveBeenCalledTimes(1);
    });

    it('ResizeObserver の無い環境でも、開いたときの大きさに合わせる', () => {
      vi.stubGlobal('ResizeObserver', undefined);
      place(195, 700);
      render(<Harness />);
      expect(frame()).toHaveStyle({ transform: 'scale(0.5)' });
    });

    it('等倍のときも文の場所は空けておく（文が折り返す窓で、出入りして置く場所の高さが変わらないように）', () => {
      place(800, 700);
      render(<Harness />);
      expect(noteBox()).not.toBeVisible();
      // 「100%」だと 1 桁ぶん広く、隠れているときだけ折り返す幅ができる
      expect(noteBox()).toHaveTextContent('実際の 99% の大きさで表示しています');
      place(195, 700);
      resize.fire();
      expect(noteBox()).toBeVisible();
    });

    it('選んだ部品と書き換えた文字は、切り替えても残る', () => {
      place(800, 700);
      render(<Harness />);
      post(from({ type: 'select', index: 0 }));
      post(from({ type: 'text', index: 0, text: '星の森' }));
      const doc = srcDoc();
      fireEvent.click(button('PC'));
      expect(latestSelected).toBe(0);
      expect(latest.lp.blocks[0]).toMatchObject({ text: '星の森' });
      expect(srcDoc()).toBe(doc);
    });
  });
});
