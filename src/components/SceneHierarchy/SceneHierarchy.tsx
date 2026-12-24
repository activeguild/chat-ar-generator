import { ArrowDown, ArrowUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { Ar360Config } from '../../lib/ar360/config';
import {
  addObject,
  duplicateObject,
  MAX_OBJECTS,
  removeObject,
  reorderObject,
} from '../../lib/ar360/editing';
import { useDragOrder } from '../../lib/ui/useDragOrder';
import styles from './SceneHierarchy.module.scss';

type ObjectSpec = Ar360Config['objects'][number];

/** 一覧で選べる、オブジェクト以外の設定のまとまり */
export type SceneSection = 'layout' | 'background' | 'colors' | 'features' | 'ui';

/** 3D の編集画面で選んでいるもの */
export type SceneSelection =
  { kind: 'object'; index: number } | { kind: 'section'; section: SceneSection };

export const SHAPE_NAMES: Record<ObjectSpec['shape'], string> = {
  torusKnot: '結び目',
  icosahedron: '二十面体',
  octahedron: '八面体',
  torus: 'ドーナツ',
  dodecahedron: '十二面体',
  cone: '円すい',
  box: '立方体',
  sphere: '球',
  tetrahedron: '四面体',
  heart: 'ハート',
  star: '星',
  crescent: '三日月',
  gem: '宝石',
  coin: 'コイン',
  flower: '花',
  arrow: '矢印',
  fish: '魚',
  bird: '鳥',
  balloon: '風船',
  gift: 'プレゼント箱',
  christmasTree: 'クリスマスツリー',
  daruma: 'だるま',
  cake: 'ケーキ',
  treasureChest: '宝箱',
  snowman: '雪だるま',
  trophy: '優勝カップ',
  house: '家',
};

export const SECTION_NAMES: Record<SceneSection, string> = {
  layout: '並べ方',
  background: '背景',
  colors: '配色',
  features: '機能',
  ui: '体験中の UI',
};

export const objectName = (o: ObjectSpec, i: number) =>
  `${i + 1}. ${o.label === '' ? SHAPE_NAMES[o.shape] : o.label}`;

type Props = {
  config: Ar360Config;
  selection: SceneSelection | null;
  onSelect: (selection: SceneSelection) => void;
  onChange: (config: Ar360Config) => void;
};

/** 3D の編集画面の左の一覧（ヒエラルキー）。オブジェクトと、シーンの設定のまとまり */
export function SceneHierarchy({ config, selection, onSelect, onChange }: Props) {
  const { objects } = config;
  const selectedObject = selection?.kind === 'object' ? selection.index : null;
  const add = () => {
    onChange(addObject(config, selectedObject));
    onSelect({ kind: 'object', index: objects.length });
  };
  const duplicate = (index: number) => {
    onChange(duplicateObject(config, index));
    onSelect({ kind: 'object', index: objects.length });
  };
  const remove = (index: number) => {
    onChange(removeObject(config, index));
    onSelect({ kind: 'object', index: Math.min(index, objects.length - 2) });
  };
  const move = (from: number, to: number) => {
    onChange(reorderObject(config, from, to));
    onSelect({ kind: 'object', index: to });
  };
  const drag = useDragOrder(objects.length, move);
  return (
    <nav className={styles.hierarchy} aria-label="一覧">
      <div className={styles.heading}>
        <h3 className={styles.title}>オブジェクト</h3>
        <button
          type="button"
          className={styles.icon}
          aria-label="オブジェクトを足す"
          title="オブジェクトを足す"
          disabled={objects.length >= MAX_OBJECTS}
          onClick={add}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだオブジェクトを複製"
          title="選んだオブジェクトを複製（Ctrl+D / ⌘D）"
          disabled={selectedObject === null || objects.length >= MAX_OBJECTS}
          onClick={() => duplicate(selectedObject as number)}
        >
          <Copy size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだオブジェクトを削除"
          title="選んだオブジェクトを削除（Delete）"
          disabled={selectedObject === null || objects.length <= 1}
          onClick={() => remove(selectedObject as number)}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
      <div className={styles.order}>
        <span className={styles.orderLabel}>順番</span>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだオブジェクトの順番を前へ"
          title="選んだオブジェクトの順番を前へ"
          disabled={selectedObject === null || selectedObject === 0}
          onClick={() => move(selectedObject as number, (selectedObject as number) - 1)}
        >
          <ArrowUp size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだオブジェクトの順番を後ろへ"
          title="選んだオブジェクトの順番を後ろへ"
          disabled={selectedObject === null || selectedObject === objects.length - 1}
          onClick={() => move(selectedObject as number, (selectedObject as number) + 1)}
        >
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      </div>
      <p className={styles.hint}>
        {config.layout.type === 'manual'
          ? '置いた場所は変わりません'
          : '並べ方に沿って、置く場所も変わります'}
      </p>
      <ul className={styles.list} {...drag.list}>
        {objects.map((o, i) => (
          <li
            // オブジェクトに ID は無く、選択も番号で持つ
            // biome-ignore lint/suspicious/noArrayIndexKey: オブジェクトに ID が無いため
            key={i}
            className={styles.object}
            {...drag.row(i)}
          >
            <span className={styles.grip} title="ドラッグして並べ替え" aria-hidden="true">
              <GripVertical size={16} aria-hidden="true" />
            </span>
            <button
              type="button"
              className={styles.item}
              aria-pressed={selectedObject === i}
              onClick={() => onSelect({ kind: 'object', index: i })}
            >
              {objectName(o, i)}
            </button>
          </li>
        ))}
      </ul>
      <h3 className={styles.title}>シーン</h3>
      <ul className={styles.list}>
        {(Object.keys(SECTION_NAMES) as SceneSection[]).map((section) => (
          <li key={section}>
            <button
              type="button"
              className={styles.item}
              aria-pressed={selection?.kind === 'section' && selection.section === section}
              onClick={() => onSelect({ kind: 'section', section })}
            >
              {SECTION_NAMES[section]}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
