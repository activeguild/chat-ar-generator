import { useId } from 'react';
import { SCENES, type SceneId } from '../../lib/ar360/scenes';
import styles from './ScenePicker.module.scss';

type Props = {
  value: SceneId;
  /** この背景を LP にも映しているときの、LP の背景の名前。映していなければ null */
  lpBackgroundName: string | null;
  onChange: (scene: SceneId) => void;
};

/** 用意した 360 度画像から、背景の景色を見本で選ぶ（docs/specs/scene-background.md の R11） */
export function ScenePicker({ value, lpBackgroundName, onChange }: Props) {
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
      {lpBackgroundName !== null && (
        <p className={styles.note}>
          LP の背景が「{lpBackgroundName}」なので、LP
          の背景も変わります。文字が読めるかを確かめてください
        </p>
      )}
    </>
  );
}
