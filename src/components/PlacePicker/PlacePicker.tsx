import { type ImagePlace, isAtPlace } from '../../lib/imageTracking/placement';
import styles from './PlacePicker.module.scss';

type Props = {
  /** 左上から順の 9 か所（imagePlaces） */
  places: ImagePlace[];
  at: { x: number; y: number };
  onPick: (at: { x: number; y: number }) => void;
};

const TITLE = 'かざす画像のどこに置くか';

/** 部品の置き場所を、かざす画像の 9 か所から選ぶ（docs/specs/part-place-picker.md） */
export function PlacePicker({ places, at, onPick }: Props) {
  return (
    <fieldset className={styles.picker} aria-label={TITLE}>
      <p className={styles.title} aria-hidden="true">
        {TITLE}
      </p>
      <div className={styles.grid}>
        {places.map((place) => {
          const { name, x, y } = place;
          const picked = isAtPlace(at, place);
          return (
            <button
              key={name}
              type="button"
              className={styles.place}
              aria-label={`${name}に置く`}
              title={name}
              aria-pressed={picked}
              onClick={() => {
                if (!picked) onPick({ x, y });
              }}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
