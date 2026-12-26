import { createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import { iconOf, looks } from '../../../test/iconOf';
import { OpenFolds } from '../../../test/OpenFolds';
import type { Ar360Config } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import { SHAPE_NAMES } from '../../lib/ar360/shapeNames';
import type { UploadedImage } from '../../lib/projects/types';
import { SceneInspector } from '../SceneInspector/SceneInspector';
import {
  SceneHierarchy,
  type SceneSection,
  type SceneSelection,
  SECTION_NAMES,
} from './SceneHierarchy';

let latest: Ar360Config = editConfig;
let latestSelection: SceneSelection | null = null;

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
  latestSelection = selection;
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

const nav = () => screen.getByRole('navigation', { name: '一覧' });
const objectNames = () =>
  within(within(nav()).getAllByRole('list')[0] as HTMLElement)
    .getAllByRole('listitem')
    .map((li) => li.querySelector('button')?.textContent);
const rows = () =>
  within(within(nav()).getAllByRole('list')[0] as HTMLElement).getAllByRole('listitem');
const forward = () => screen.getByRole('button', { name: '選んだオブジェクトの順番を前へ' });
const backward = () => screen.getByRole('button', { name: '選んだオブジェクトの順番を後ろへ' });
const rowActions = () => screen.queryAllByRole('button', { name: /^選んだオブジェクト/ });
const object = (index: number): SceneSelection => ({ kind: 'object', index });
const section = (name: SceneSection): SceneSelection => ({ kind: 'section', section: name });

describe('SceneHierarchy', () => {
  it('足す・複製・削除・順番の前後はアイコンだけで、重ねると名前が出る', () => {
    render(<Harness start={object(0)} />);
    const [add, , ...actions] = within(nav()).getAllByRole('button').slice(0, 6);
    expect([add as HTMLElement, ...actions].map(looks)).toEqual(
      [
        ['オブジェクトを足す', 'plus'],
        ['選んだオブジェクトの順番を前へ', 'arrow-up', '（並べ方に沿って、置く場所も変わります）'],
        [
          '選んだオブジェクトの順番を後ろへ',
          'arrow-down',
          '（並べ方に沿って、置く場所も変わります）',
        ],
        ['選んだオブジェクトを複製', 'copy', '（Ctrl+D / ⌘D）'],
        ['選んだオブジェクトを削除', 'trash', '（Delete）'],
      ].map(([name, icon, key = '']) => [name, `${name}${key}`, '', icon]),
    );
    const grip = within(nav()).getAllByTitle('ドラッグして並べ替え')[0] as HTMLElement;
    expect(iconOf(grip)).toBe('grip-vertical');
    expect(grip).toHaveTextContent('');
  });

  it('オブジェクトの一覧（ラベルが無ければ形の名前）とシーンの項目', () => {
    render(<Harness />);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D']);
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
      'heart',
      'star',
      'crescent',
      'gem',
      'coin',
      'flower',
      'arrow',
      'fish',
      'bird',
      'balloon',
      'gift',
      'christmasTree',
      'daruma',
      'cake',
      'treasureChest',
      'snowman',
      'trophy',
      'house',
      'car',
    ]);
    expect(SECTION_NAMES).toEqual({
      layout: '並べ方',
      background: '背景',
      colors: '配色',
      season: '季節・行事',
      features: '機能',
      ui: '体験中の UI',
    });
    const sections = within(within(nav()).getAllByRole('list')[1] as HTMLElement).getAllByRole(
      'button',
    );
    expect(sections.map(iconOf)).toEqual([
      'layout-grid',
      'mountain',
      'palette',
      'calendar-days',
      'sparkles',
      'smartphone',
    ]);
    expect(sections.map((b) => b.textContent)).toEqual([
      '並べ方',
      '背景',
      '配色',
      '季節・行事',
      '機能',
      '体験中の UI',
    ]);
    expect(
      screen.getByText('左の一覧か 3D ビューで、直すものを選んでください'),
    ).toBeInTheDocument();
  });

  it('ラベルが無いオブジェクトは、形ごとの日本語の名前で並べる', () => {
    const shapes = [
      'torusKnot',
      'icosahedron',
      'octahedron',
      'torus',
      'dodecahedron',
      'cone',
      'box',
      'sphere',
      'tetrahedron',
      'heart',
      'star',
      'crescent',
      'gem',
      'coin',
      'flower',
      'arrow',
      'fish',
      'bird',
      'balloon',
      'gift',
      'christmasTree',
      'daruma',
      'cake',
      'treasureChest',
      'snowman',
      'trophy',
      'house',
      'car',
    ] as const;
    const config: Ar360Config = {
      ...editConfig,
      objects: shapes.map((shape) => ({ shape, color: '#FFFFFF', label: '' })),
    };
    render(<Harness initial={config} />);
    expect(objectNames()).toEqual([
      '1. 結び目',
      '2. 二十面体',
      '3. 八面体',
      '4. ドーナツ',
      '5. 十二面体',
      '6. 円すい',
      '7. 立方体',
      '8. 球',
      '9. 四面体',
      '10. ハート',
      '11. 星',
      '12. 三日月',
      '13. 宝石',
      '14. コイン',
      '15. 花',
      '16. 矢印',
      '17. 魚',
      '18. 鳥',
      '19. 風船',
      '20. プレゼント箱',
      '21. クリスマスツリー',
      '22. だるま',
      '23. ケーキ',
      '24. 宝箱',
      '25. 雪だるま',
      '26. 優勝カップ',
      '27. 家',
      '28. 車',
    ]);
  });

  it('オブジェクトとシーンの項目を選ぶ（選んだものだけ押された状態になる）', async () => {
    render(<Harness />);
    const second = screen.getByRole('button', { name: '2. 円すい' });
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-pressed', 'true');
    expect(latestSelection).toEqual(object(1));
    expect(screen.getByRole('group', { name: '2. 円すい' })).toBeInTheDocument();
    const background = screen.getByRole('button', { name: '背景' });
    expect(background).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(background);
    expect(background).toHaveAttribute('aria-pressed', 'true');
    expect(second).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '並べ方' })).toHaveAttribute('aria-pressed', 'false');
    expect(latestSelection).toEqual(section('background'));
  });

  it('足すと最後に入って選ばれ、12 個で押せない。削除は選んだものを消し、1 個なら押せない', async () => {
    render(<Harness />);
    const add = screen.getByRole('button', { name: 'オブジェクトを足す' });
    const remove = () => screen.getByRole('button', { name: '選んだオブジェクトを削除' });
    expect(rowActions()).toEqual([]);
    await userEvent.click(add);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D', '5. 球']);
    expect(screen.getByRole('button', { name: '5. 球' })).toHaveAttribute('aria-pressed', 'true');
    for (let i = 0; i < 7; i += 1) await userEvent.click(add);
    expect(latest.objects).toHaveLength(12);
    expect(add).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '12. 球' }));
    await userEvent.click(remove());
    expect(latest.objects).toHaveLength(11);
    expect(screen.getByRole('button', { name: '11. 球' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    await userEvent.click(remove());
    expect(objectNames().slice(0, 2)).toEqual(['1. 円すい', '2. C']);
    expect(screen.getByRole('button', { name: '1. 円すい' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // シーンの項目を選んでいるときは、行の中のボタンは出ない
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(rowActions()).toEqual([]);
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
    render(<Harness initial={manual} start={object(1)} />);
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    expect(latest.objects[2]).toMatchObject({ azimuth: 0, distance: 9, height: 0 });
  });

  it('シーンの項目を選んでいるときに足すと、最初の物の距離になる', async () => {
    render(<Harness start={section('ui')} />);
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    expect(latest.objects[4]).toMatchObject({ azimuth: 0, distance: 6 });
    expect(latestSelection).toEqual(object(4));
  });

  it('1 個のときは削除を押せない', () => {
    render(
      <Harness
        initial={{ ...editConfig, objects: [editConfig.objects[0] as never] }}
        start={object(0)}
      />,
    );
    expect(screen.getByRole('button', { name: '選んだオブジェクトを削除' })).toBeDisabled();
  });

  it('選んだ物を複製して選ぶ。12 個のときは押せず、シーンの項目を選んでいるときは出ない', async () => {
    render(<Harness />);
    const copy = () => screen.getByRole('button', { name: '選んだオブジェクトを複製' });
    await userEvent.click(screen.getByRole('button', { name: '2. 円すい' }));
    await userEvent.click(copy());
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D', '5. 円すい']);
    expect(latest.objects[4]).toMatchObject({ color: '#00FF00', scale: 2, height: 1, distance: 6 });
    expect(latestSelection).toEqual(object(4));
    for (const name of Object.values(SECTION_NAMES)) {
      await userEvent.click(screen.getByRole('button', { name }));
      expect(rowActions()).toEqual([]);
    }
    await userEvent.click(screen.getByRole('button', { name: '1. A' }));
    for (let i = 0; i < 7; i += 1) await userEvent.click(copy());
    expect(latest.objects).toHaveLength(12);
    expect(copy()).toBeDisabled();
  });

  it('選んだ物を 1 つ前・後ろへ動かし、同じ物を選んだままにする。端では押せない', async () => {
    render(<Harness start={object(2)} />);
    await userEvent.click(forward());
    expect(objectNames()).toEqual(['1. A', '2. C', '3. 円すい', '4. D']);
    expect(latestSelection).toEqual(object(1));
    expect(backward()).toBeEnabled();
    await userEvent.click(forward());
    expect(objectNames()).toEqual(['1. C', '2. A', '3. 円すい', '4. D']);
    expect(latestSelection).toEqual(object(0));
    expect(forward()).toBeDisabled();
    backward().focus();
    await userEvent.keyboard('{Enter}{Enter}');
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D']);
    expect(latestSelection).toEqual(object(2));
    expect(backward()).toHaveFocus();
    expect(backward()).toBeEnabled();
    await userEvent.keyboard('{Enter}');
    expect(latestSelection).toEqual(object(3));
    expect(backward()).toBeDisabled();
    expect(forward()).toBeEnabled();
  });

  it('1 個だけのときは、順番を変えられない', () => {
    render(
      <Harness
        initial={{ ...editConfig, objects: [editConfig.objects[0] as never] }}
        start={object(0)}
      />,
    );
    expect(forward()).toBeDisabled();
    expect(backward()).toBeDisabled();
  });

  it('順番を変えると置く場所も変わるかを、並べ方に合わせて知らせる', () => {
    const { unmount } = render(<Harness start={object(1)} />);
    for (const button of [forward(), backward()]) {
      expect(button.title).toBe(
        `${button.getAttribute('aria-label')}（並べ方に沿って、置く場所も変わります）`,
      );
    }
    unmount();
    render(<Harness initial={{ ...editConfig, layout: { type: 'manual' } }} start={object(1)} />);
    for (const button of [forward(), backward()]) {
      expect(button.title).toBe(`${button.getAttribute('aria-label')}（置いた場所は変わりません）`);
    }
  });

  it('行をドラッグして並べ替え、動かした物を選ぶ（落とす場所に線が出る）', () => {
    render(<Harness />);
    const before = rows();
    const last = before[3] as HTMLElement;
    vi.spyOn(last, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 40 } as DOMRect);
    fireEvent.dragStart(before[0] as HTMLElement, { dataTransfer: { setData: vi.fn() } });
    // jsdom には DragEvent が無く、fireEvent の clientY が捨てられるので、作ったイベントに足す
    const over = createEvent.dragOver(last);
    Object.defineProperty(over, 'clientY', { value: 130 });
    fireEvent(last, over);
    expect(last).toHaveAttribute('data-drop', 'after');
    fireEvent.drop(last);
    expect(objectNames()).toEqual(['1. 円すい', '2. C', '3. D', '4. A']);
    expect(latestSelection).toEqual(object(3));
    for (const row of rows()) expect(row).not.toHaveAttribute('data-drop');
  });
});
