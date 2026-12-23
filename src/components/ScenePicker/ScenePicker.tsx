import { useId } from 'react';
import { SCENES, type SceneId } from '../../lib/ar360/scenes';
import styles from './ScenePicker.module.scss';

type Props = {
  value: SceneId;
  /** LP の背景に、この背景をぼかして敷いているか */
  blursIntoLp: boolean;
  onChange: (scene: SceneId) => void;
};

/** 用意した 360 度画像から、背景の景色を見本で選ぶ（docs/specs/scene-background.md の R11） */
export function ScenePicker({ value, blursIntoLp, onChange }: Props) {
  const titleId = useId();
  return (
    <>
      <p id={titleId} className={styles.title}>
        景色
      </p>
      <ul className={styles.list} aria-labelledby={titleId}>
        {SCENES.map(({ id, name }) => (
          <li key={id}>
            <button
              type="button"
              className={styles.scene}
              aria-pressed={id === value}
              onClick={() => onChange(id)}
            >
              <img className={styles.sample} src={`/scenes/${id}.jpg`} alt="" loading="lazy" />
              <span>{name}</span>
            </button>
          </li>
        ))}
      </ul>
      {blursIntoLp && (
        <p className={styles.note}>
          LP の背景が「360 度背景をぼかす」なので、LP
          の背景も変わります。文字が読めるかを確かめてください
        </p>
      )}
    </>
  );
}
