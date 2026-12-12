import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editConfig, editUploads } from '../../../test/editConfig';
import type { Ar360Config } from '../../lib/ar360/config';
import { draftErrors } from '../../lib/ar360/editing';
import type { UploadedImage } from '../../lib/projects/types';
import { SceneInspector } from '../SceneInspector/SceneInspector';
import {
  AMBIENT_NAMES,
  SceneHierarchy,
  type SceneSection,
  type SceneSelection,
  SECTION_NAMES,
  SHAPE_NAMES,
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

const nav = () => screen.getByRole('navigation', { name: '一覧' });
const objectNames = () =>
  within(within(nav()).getAllByRole('list')[0] as HTMLElement)
    .getAllByRole('listitem')
    .map((li) => li.textContent);
const object = (index: number): SceneSelection => ({ kind: 'object', index });
const section = (name: SceneSection): SceneSelection => ({ kind: 'section', section: name });

describe('SceneHierarchy', () => {
  it('オブジェクトの一覧（ラベルが無ければ形の名前）とシーンの項目', () => {
    render(<Harness />);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D', 'パーティクル（なし）']);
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
    expect(SECTION_NAMES).toEqual({
      layout: '並べ方',
      background: '背景',
      features: '機能',
      ui: '体験中の UI',
    });
    const sections = within(within(nav()).getAllByRole('list')[1] as HTMLElement).getAllByRole(
      'button',
    );
    expect(sections.map((b) => b.textContent)).toEqual(['並べ方', '背景', '機能', '体験中の UI']);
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
      'パーティクル（なし）',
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
    const remove = screen.getByRole('button', { name: '選んだオブジェクトを削除' });
    expect(remove).toBeDisabled();
    await userEvent.click(add);
    expect(objectNames()).toEqual([
      '1. A',
      '2. 円すい',
      '3. C',
      '4. D',
      '5. 球',
      'パーティクル（なし）',
    ]);
    expect(screen.getByRole('button', { name: '5. 球' })).toHaveAttribute('aria-pressed', 'true');
    for (let i = 0; i < 7; i += 1) await userEvent.click(add);
    expect(latest.objects).toHaveLength(12);
    expect(add).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '12. 球' }));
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
    // シーンの項目を選んでいるときは削除できない
    await userEvent.click(screen.getByRole('button', { name: '機能' }));
    expect(remove).toBeDisabled();
  });

  it('オブジェクトの一覧の最後に、いまの種類を添えたパーティクルの行を常に出す（R25・決定 137〜138）', async () => {
    const snow: Ar360Config = {
      ...editConfig,
      features: {
        ...editConfig.features,
        ambient: { type: 'snow', colors: ['#FFFFFF'], amount: 'normal' },
      },
    };
    render(<Harness initial={snow} />);
    expect(objectNames()).toEqual(['1. A', '2. 円すい', '3. C', '4. D', 'パーティクル（雪）']);
    expect(AMBIENT_NAMES).toEqual({
      none: 'なし',
      snow: '雪',
      petals: '桜',
      confetti: '紙吹雪',
      sparkle: 'きらめき',
    });
    const row = () => screen.getByRole('button', { name: /^パーティクル/ });
    expect(row()).toHaveAttribute('aria-pressed', 'false');
    // 種類が読めるよう、一覧が狭くても省略せずに折り返す（オブジェクトの行は省略する）
    expect(row()).toHaveClass('item', 'wrap');
    expect(screen.getByRole('button', { name: '1. A' })).not.toHaveClass('wrap');
    expect(within(row()).getByText('（雪）')).toHaveClass('nowrap');
    await userEvent.click(row());
    expect(latestSelection).toEqual({ kind: 'ambient' });
    expect(row()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '1. A' })).toHaveAttribute('aria-pressed', 'false');
    const group = screen.getByRole('group', { name: 'パーティクル' });
    await userEvent.selectOptions(within(group).getByLabelText('種類'), 'sparkle');
    await userEvent.selectOptions(within(group).getByLabelText('量'), 'many');
    expect(latest.features.ambient).toEqual({
      type: 'sparkle',
      colors: ['#FFF4C2', '#9FE7FF'],
      amount: 'many',
    });
    expect(row()).toHaveTextContent('パーティクル（きらめき）');

    // 選んでいる間は削除できず、足すとオブジェクトが入って、パーティクルの行は最後のまま
    expect(screen.getByRole('button', { name: '選んだオブジェクトを削除' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'オブジェクトを足す' }));
    expect(latest.objects).toHaveLength(5);
    expect(latest.objects[4]).toMatchObject({ distance: 6 });
    expect(objectNames().at(-1)).toBe('パーティクル（きらめき）');
    expect(latestSelection).toEqual(object(4));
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
});
