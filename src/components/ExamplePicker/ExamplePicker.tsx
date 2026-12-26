import Image from 'next/image';
import { useId, useState } from 'react';
import type { AnyExampleId } from '../../lib/ar/examples';
import { EXAMPLES } from '../../lib/ar360/examples';
import { IMAGE_EXAMPLES } from '../../lib/imageTracking/examples';
import styles from './ExamplePicker.module.scss';

/** 例の絵。名前が隣にあるので読み上げない飾りにする */
function Picture({ id }: { id: AnyExampleId }) {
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
  creating: AnyExampleId | null;
  onPick: (id: AnyExampleId) => void;
};

type Item = { id: AnyExampleId; use: string; config: { title: string } };

/** することの同じ例をまとめて並べる。AR の種類の名前は出さない（docs/specs/start-from-image-example.md の決定 2） */
function Group({
  heading,
  items,
  disabled,
  creating,
  onPick,
}: Props & { heading: string; items: Item[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.group}>
      <h3 id={headingId} className={styles.kind}>
        {heading}
      </h3>
      <div className={styles.grid}>
        {items.map(({ id, use, config }) => (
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

/** 用途別の例を選んで AR を作り始める欄（docs/specs/start-from-example.md・start-from-image-example.md） */
export function ExamplePicker(props: Props) {
  return (
    <section className={styles.examples} aria-label="例から始める">
      <h2 className={styles.heading}>例から始める</h2>
      <p className={styles.lead}>
        選ぶとすぐに動く AR ができます。言葉・色・置く物・かざす画像は、あとから変えられます。
      </p>
      <Group heading="まわりを見回す" items={EXAMPLES} {...props} />
      <Group heading="ポスターやカードにかざす" items={IMAGE_EXAMPLES} {...props} />
    </section>
  );
}
