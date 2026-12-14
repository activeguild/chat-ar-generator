import type { Ar360Config } from '../../lib/ar360/config';
import { addObject, MAX_OBJECTS, removeObject } from '../../lib/ar360/editing';
import styles from './SceneHierarchy.module.scss';

type ObjectSpec = Ar360Config['objects'][number];

/** 一覧で選べる、オブジェクト以外の設定のまとまり */
export type SceneSection = 'layout' | 'background' | 'features' | 'ui';

/** 3D の編集画面で選んでいるもの */
export type SceneSelection =
  | { kind: 'object'; index: number }
  | { kind: 'section'; section: SceneSection }
  /** 周囲の演出（パーティクル。R25） */
  | { kind: 'ambient' };

type AmbientKind = NonNullable<Ar360Config['features']['ambient']>['type'];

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
};

export const SECTION_NAMES: Record<SceneSection, string> = {
  layout: '並べ方',
  background: '背景',
  features: '機能',
  ui: '体験中の UI',
};

export const AMBIENT_NAMES: Record<AmbientKind, string> = {
  none: 'なし',
  snow: '雪',
  petals: '桜',
  confetti: '紙吹雪',
  sparkle: 'きらめき',
};

export const objectName = (o: ObjectSpec, i: number) =>
  `${i + 1}. ${o.label === '' ? SHAPE_NAMES[o.shape] : o.label}`;

type Props = {
  config: Ar360Config;
  selection: SceneSelection | null;
  onSelect: (selection: SceneSelection) => void;
  onChange: (config: Ar360Config) => void;
};

/** 3D の編集画面の左の一覧（ヒエラルキー）。オブジェクトとパーティクル、シーンの設定のまとまり */
export function SceneHierarchy({ config, selection, onSelect, onChange }: Props) {
  const { objects } = config;
  const ambientType = config.features.ambient?.type ?? 'none';
  const selectedObject = selection?.kind === 'object' ? selection.index : null;
  const add = () => {
    onChange(addObject(config, selectedObject));
    onSelect({ kind: 'object', index: objects.length });
  };
  const remove = (index: number) => {
    onChange(removeObject(config, index));
    onSelect({ kind: 'object', index: Math.min(index, objects.length - 2) });
  };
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
          ＋
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label="選んだオブジェクトを削除"
          title="選んだオブジェクトを削除"
          disabled={selectedObject === null || objects.length <= 1}
          onClick={() => remove(selectedObject as number)}
        >
          −
        </button>
      </div>
      <ul className={styles.list}>
        {objects.map((o, i) => (
          // オブジェクトに ID は無く、選択も番号で持つ
          // biome-ignore lint/suspicious/noArrayIndexKey: オブジェクトに ID が無いため
          <li key={i}>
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
        {/* 見つけやすいように、無いときも出す（決定 138） */}
        <li>
          <button
            type="button"
            className={`${styles.item} ${styles.wrap}`}
            aria-pressed={selection?.kind === 'ambient'}
            onClick={() => onSelect({ kind: 'ambient' })}
          >
            パーティクル
            <span className={styles.nowrap}>{`（${AMBIENT_NAMES[ambientType]}）`}</span>
          </button>
        </li>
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
