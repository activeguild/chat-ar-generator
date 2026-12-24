import Image from 'next/image';
import { useState } from 'react';
import { EXAMPLES, type ExampleId } from '../../lib/ar360/examples';
import styles from './ExamplePicker.module.scss';

/** 例の絵。名前が隣にあるので読み上げない飾りにする */
function Picture({ id }: { id: ExampleId }) {
  const [failed, setFailed] = useState(false);
  // Chrome は大きさを指定した img が読めないと、alt="" でも壊れた画像の印を描く。同じ大きさの空きに置き換える
  if (failed) return <span className={styles.picture} aria-hidden="true" />;
  return (
    <Image
      className={styles.picture}
      src={`/examples/${id}.jpg`}
      alt=""
      width={640}
      height={400}
      // 表示に近い大きさで置いてあるので、変換せずにそのまま配る
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}

type Props = {
  disabled: boolean;
  /** この例から作っている最中なら、その例 */
  creating: ExampleId | null;
  onPick: (id: ExampleId) => void;
};

/** 用途別の例を選んで AR を作り始める欄（docs/specs/start-from-example.md） */
export function ExamplePicker({ disabled, creating, onPick }: Props) {
  return (
    <section className={styles.examples} aria-label="例から始める">
      <h2 className={styles.heading}>例から始める</h2>
      <p className={styles.lead}>
        選ぶとすぐに動く AR
        ができます。言葉・色・置く物は、あとからチャットや編集画面で変えられます。
      </p>
      <div className={styles.grid}>
        {EXAMPLES.map(({ id, use, config }) => (
          <button
            key={id}
            type="button"
            className={creating === id ? `${styles.example} ${styles.creating}` : styles.example}
            disabled={disabled}
            onClick={() => onPick(id)}
          >
            <Picture id={id} />
            <span className={styles.name}>{config.title}</span>
            <span className={styles.use}>{creating === id ? '作成中…' : use}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
