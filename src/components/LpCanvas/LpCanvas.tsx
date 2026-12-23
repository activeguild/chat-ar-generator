import { useEffect, useMemo, useRef, useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
import { renderArPage } from '../../lib/ar/page';
import { moveBlock, sameConfig, setBlockItems, setBlockText } from '../../lib/ar360/editing';
import styles from './LpCanvas.module.scss';

type Props = {
  projectId: string;
  config: ArConfig;
  /** 元に戻す・やり直すをした回数 */
  revision: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onChange: (config: ArConfig) => void;
};

/** 組んだページの元。組み直しても中身が前と同じ文字列になるときに読み直させるため、page を増やす */
type Shown = {
  config: ArConfig;
  revision: number;
  selected: number | null;
  focus: boolean;
  page: number;
};

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/**
 * LP の編集画面の中央。生成ページの LP をそのまま出し、押して選ぶ・文字をその場で書き換える・
 * つまみで並べ替える。キャンバスで書き換えている間はページを組み直さない（入力位置を保つ）
 */
export function LpCanvas({ projectId, config, revision, selected, onSelect, onChange }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  // キャンバスで書き換えて作った設定（いまキャンバスに出ている文字。これに変わったときはページを組み直さない）
  const [typed, setTyped] = useState<ArConfig | null>(null);
  // キャンバスで押して選んだ（組み直したページで、その部品の文字にすぐ入力できるようにする）
  const focusNext = useRef(false);
  const [shown, setShown] = useState<Shown>({ config, revision, selected, focus: false, page: 0 });
  if (
    config !== (typed ?? shown.config) ||
    selected !== shown.selected ||
    revision !== shown.revision
  ) {
    // 書き換えた文字を右の欄で元の文字に直すと、組んだページは書き換える前と同じ文字列で、srcDoc だけでは読み直されない
    const reverted = typed !== null && sameConfig(config, shown.config);
    setShown({
      config,
      revision,
      selected,
      focus: focusNext.current,
      page: reverted ? shown.page + 1 : shown.page,
    });
    setTyped(null);
    focusNext.current = false;
  }

  const srcDoc = useMemo(
    () =>
      renderArPage(shown.config, {
        base: `/ar/${projectId}/`,
        mode: 'lp',
        view: null,
        selected: shown.selected,
        focus: shown.focus,
        revision: shown.revision,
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
        const next = setBlockText(config, data.index, data.text);
        setTyped(next);
        onChange(next);
      } else if (data.type === 'items') {
        if (!isIndex(data.index, count) || !isTextList(data.items)) return;
        const next = setBlockItems(config, data.index, data.items);
        setTyped(next);
        onChange(next);
      } else if (data.type === 'reorder') {
        if (!isIndex(data.from, count) || !isIndex(data.to, count)) return;
        onChange(moveBlock(config, data.from, data.to));
        onSelect(data.to);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [config, selected, onChange, onSelect]);

  return (
    <iframe
      key={shown.page}
      ref={frame}
      className={styles.canvas}
      title="LP のキャンバス"
      srcDoc={srcDoc}
    />
  );
}
