import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { frontText, MAX_TURN, stripShift } from '../../lib/ar360/front';
import styles from './FrontPicker.module.scss';

type Props = {
  /** 背景の 360 度画像の URL */
  image: string;
  /** 正面にする向き（画像の中央から右へ何度。左は負） */
  turn: number;
  onChange: (turn: number) => void;
};

/** 360 度の背景の、どの向きを正面にするかを選ぶ（docs/specs/background-front.md） */
export function FrontPicker({ image, turn, onChange }: Props) {
  const id = useId();
  const slider = useRef<HTMLInputElement>(null);
  // つまみを動かしている間の向き。離すまで知らせない（1 度ごとに体験の視点を組み直すと、画像の読み込みが追い付かない）
  const [dragged, setDragged] = useState<number | null>(null);
  // 元の値に戻して離す・取り消すと、ブラウザは離した合図を出さない。残った値で、外から変わった向きや画像を隠さない
  const [draggedFrom, setDraggedFrom] = useState({ image, turn });
  if (draggedFrom.image !== image || draggedFrom.turn !== turn) {
    setDraggedFrom({ image, turn });
    setDragged(null);
  }
  const shown = dragged ?? turn;
  const text = frontText(shown);

  const commit = useEffectEvent((value: number) => {
    setDragged(null);
    onChange(value);
  });
  useEffect(() => {
    const input = slider.current as HTMLInputElement;
    // React の onChange は動かすたびに呼ばれる。離したときと、矢印キーを押したときだけ届くのは、ブラウザの change
    const onCommit = () => commit(Number(input.value));
    input.addEventListener('change', onCommit);
    return () => input.removeEventListener('change', onCommit);
  }, []);

  return (
    <div className={styles.picker}>
      <div className={styles.view} aria-hidden="true">
        <div
          className={styles.strip}
          style={{
            backgroundImage: `url("${image}")`,
            transform: `translateX(${-50 * stripShift(shown)}%)`,
          }}
        />
        <span className={styles.line} />
        <span className={styles.mark}>正面</span>
      </div>
      <div className={styles.names}>
        <label htmlFor={id} className={styles.label}>
          正面にする向き
        </label>
        <span>{text}</span>
      </div>
      <input
        ref={slider}
        id={id}
        className={styles.slider}
        type="range"
        min={-MAX_TURN}
        max={MAX_TURN}
        step={1}
        value={shown}
        aria-valuetext={text}
        onChange={(e) => setDragged(Number(e.target.value))}
      />
    </div>
  );
}
