import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ar360Config } from '../../lib/ar360/config';
import { moveBlock, setBlockItems, setBlockText } from '../../lib/ar360/editing';
import { renderAr360Page } from '../../lib/ar360/page';
import styles from './LpCanvas.module.scss';

type Props = {
  projectId: string;
  config: Ar360Config;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onChange: (config: Ar360Config) => void;
};

type Shown = { config: Ar360Config; selected: number | null; focus: boolean };

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/**
 * LP の編集画面の中央。生成ページの LP をそのまま出し、押して選ぶ・文字をその場で書き換える・
 * つまみで並べ替える。キャンバスで書き換えている間はページを組み直さない（入力位置を保つ）
 */
export function LpCanvas({ projectId, config, selected, onSelect, onChange }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  // キャンバスで書き換えて作った設定（これに変わったときはページを組み直さない）
  const typed = useRef<Ar360Config | null>(null);
  // キャンバスで押して選んだ（組み直したページで、その部品の文字にすぐ入力できるようにする）
  const focusNext = useRef(false);
  const [shown, setShown] = useState<Shown>({ config, selected, focus: false });
  if ((config !== shown.config && config !== typed.current) || selected !== shown.selected) {
    setShown({ config, selected, focus: focusNext.current });
    focusNext.current = false;
  }

  const srcDoc = useMemo(
    () =>
      renderAr360Page(shown.config, {
        base: `/ar/${projectId}/`,
        mode: 'lp',
        view: null,
        selected: shown.selected,
        focus: shown.focus,
      }),
    [shown, projectId],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (data?.source !== 'ar360-editor') return;
      const count = config.lp.blocks.length;
      if (data.type === 'select') {
        if (data.index === null) {
          onSelect(null);
        } else if (isIndex(data.index, count)) {
          // 選んでいるものをもう一度押したときは組み直さないので、次の組み直しまで残さない
          focusNext.current = data.index !== selected;
          onSelect(data.index);
        }
      } else if (data.type === 'text') {
        if (!isIndex(data.index, count) || typeof data.text !== 'string') return;
        typed.current = setBlockText(config, data.index, data.text);
        onChange(typed.current);
      } else if (data.type === 'items') {
        if (!isIndex(data.index, count) || !isTextList(data.items)) return;
        typed.current = setBlockItems(config, data.index, data.items);
        onChange(typed.current);
      } else if (data.type === 'reorder') {
        if (!isIndex(data.from, count) || !isIndex(data.to, count)) return;
        onChange(moveBlock(config, data.from, data.to));
        onSelect(data.to);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [config, selected, onChange, onSelect]);

  return <iframe ref={frame} className={styles.canvas} title="LP のキャンバス" srcDoc={srcDoc} />;
}
