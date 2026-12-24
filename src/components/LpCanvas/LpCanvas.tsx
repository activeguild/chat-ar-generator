import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ArConfig } from '../../lib/ar/config';
import type { LpBlock } from '../../lib/ar360/config';
import { renderArPage } from '../../lib/ar/page';
import { moveBlock, sameConfig, setBlockItems, setBlockText } from '../../lib/ar360/editing';
import styles from './LpCanvas.module.scss';

type Props = {
  projectId: string;
  config: ArConfig;
  /** 元に戻す・やり直すをした回数 */
  revision: number;
  selected: number | null;
  /** typing は、この後に組み直したページで、押した部品の文字にカーソルが出る */
  onSelect: (index: number | null, typing?: boolean) => void;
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

type Screen = 'phone' | 'pc';

// スマホは、iPhone の Safari でアドレスバーなどを除いた見える範囲の大きさ
const SCREENS: { value: Screen; label: string; width: number; height: number }[] = [
  { value: 'phone', label: 'スマホ', width: 390, height: 664 },
  { value: 'pc', label: 'PC', width: 1280, height: 720 },
];

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
/** キャンバスで文字を書き換えられる部品（runtime/lp-editor.js と同じ） */
const TEXT_BLOCKS = ['heading', 'text', 'note', 'button', 'list', 'share'];
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === 'string');

/**
 * LP の編集画面の中央。生成ページの LP をそのまま出し、押して選ぶ・文字をその場で書き換える・
 * つまみで並べ替える。キャンバスで書き換えている間はページを組み直さない（入力位置を保つ）。
 * ページはスマホか PC の画面の大きさで開き、置く場所に収まらなければ縮めて見せる
 */
export function LpCanvas({ projectId, config, revision, selected, onSelect, onChange }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [selectedScreen, setSelectedScreen] = useState<Screen>('phone');
  const [area, setArea] = useState({ width: Infinity, height: Infinity });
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
          const { type } = config.lp.blocks[data.index] as LpBlock;
          onSelect(data.index, focusNext.current && TEXT_BLOCKS.includes(type));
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

  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = stage.current as HTMLDivElement;
      // 確定を送っている間は編集画面が隠れて 0 になる。戻ったときに一瞬小さく出ないよう、前の大きさを残す
      if (width > 0 && height > 0) setArea({ width, height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage.current as HTMLDivElement);
    return () => observer.disconnect();
  }, []);

  const { width, height } = SCREENS.find((s) => s.value === selectedScreen) as (typeof SCREENS)[0];
  const scale = Math.min(1, area.width / width, area.height / height);

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <fieldset className={styles.group} aria-label="画面の大きさ">
          {SCREENS.map((s) => (
            <button
              key={s.value}
              type="button"
              className={styles.tool}
              aria-pressed={s.value === selectedScreen}
              onClick={() => setSelectedScreen(s.value)}
            >
              {s.label}
            </button>
          ))}
        </fieldset>
        {/* 等倍のときも場所は空けておく。文が折り返す窓で、文の有無や
            桁数（100% と 99%）で置く場所の高さ（＝縮め方）が変わると、縮め方が行き来し続ける */}
        <p className={styles.note} style={{ visibility: scale < 1 ? 'visible' : 'hidden' }}>
          {`実際の ${Math.min(99, Math.floor(scale * 100))}% の大きさで表示しています`}
        </p>
      </div>
      <div ref={stage} className={styles.stage}>
        <div className={styles.screen} style={{ width: width * scale, height: height * scale }}>
          <iframe
            key={shown.page}
            ref={frame}
            className={styles.canvas}
            style={{ width, height, transform: `scale(${scale})` }}
            title="LP のキャンバス"
            srcDoc={srcDoc}
          />
        </div>
      </div>
    </div>
  );
}
