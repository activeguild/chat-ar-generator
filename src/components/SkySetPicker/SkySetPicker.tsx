import { useId } from 'react';
import type { Ar360Config } from '../../lib/ar360/config';
import { applySkySet, SKY_SETS, type SkySet, usesSkySet } from '../../lib/ar360/skySets';
import styles from './SkySetPicker.module.scss';

type Procedural = Extract<Ar360Config['background'], { type: 'procedural' }>;

type Props = {
  background: Procedural;
  /** LP の背景に、この背景をぼかして敷いているか */
  blursIntoLp: boolean;
  onChange: (background: Procedural) => void;
};

/** 空から地平線までのグラデーションの下に、地面の色を敷く */
const scenery = ({ sky, ground }: SkySet) =>
  `linear-gradient(${sky.top}, ${sky.middle} 40%, ${sky.horizon} 72%, ${ground} 72%)`;

/** 空のセットを選んで、自動生成の背景の時間帯や天気をまとめて変える（docs/specs/editor-sky-set.md） */
export function SkySetPicker({ background, blursIntoLp, onChange }: Props) {
  const titleId = useId();
  return (
    <>
      <p id={titleId} className={styles.title}>
        空のセット
      </p>
      <ul className={styles.list} aria-labelledby={titleId}>
        {SKY_SETS.map((set) => (
          <li key={set.name}>
            <button
              type="button"
              className={styles.set}
              aria-pressed={usesSkySet(background, set)}
              onClick={() => onChange(applySkySet(background, set))}
            >
              <span
                className={styles.sample}
                style={{ background: scenery(set) }}
                aria-hidden="true"
              />
              <span>{set.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        空・山・地面の色と、星の数、太陽・月・虹がまとめて変わります。雲・海・街並みは、置いてあれば色だけ合わせます。物と周囲の演出の色は変わりません
      </p>
      {blursIntoLp && (
        <p className={styles.note}>
          LP の背景が「360 度背景をぼかす」なので、LP
          の背景も変わります。文字が読めるかを確かめてください
        </p>
      )}
    </>
  );
}
