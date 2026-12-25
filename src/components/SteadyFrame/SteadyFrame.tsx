import { type RefObject, useEffect, useState } from 'react';
import styles from './SteadyFrame.module.scss';

type Props = {
  title: string;
  /** ページの HTML。変わるたびに新しいページを開く */
  doc: string;
  /** 頭から流すページを開き直した回数。null でなければ、前のページで隠さずにすぐ見せる */
  replay?: number | null;
  /** いまの doc を開いた iframe（やりとりの相手） */
  frameRef: RefObject<HTMLIFrameElement | null>;
};

type Page = { id: number; doc: string; replay: number | null };

/** 描き終えた知らせ（runtime の type: 'drawn'）が来ないページを、そのまま出すまでの時間 */
const DRAW_LIMIT_MS = 5000;

/**
 * 直すたびに組み直すページを、黒い画面を挟まずに出す（docs/specs/editor-steady-view.md）。
 * 新しいページを下で開き、描き終えた知らせが届くまで、前のページを上に残す
 */
export function SteadyFrame({ title, doc, replay = null, frameRef }: Props) {
  const [page, setPage] = useState<Page>({ id: 0, doc, replay });
  const [drawn, setDrawn] = useState(false);
  const [stale, setStale] = useState<Page | null>(null);
  if (doc !== page.doc || replay !== page.replay) {
    if (drawn) setStale(page);
    setPage({ id: page.id + 1, doc, replay });
    setDrawn(false);
  }

  const { id } = page;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたページごとに待ち直す
  useEffect(() => {
    if (drawn) return;
    const settle = () => {
      setDrawn(true);
      setStale(null);
    };
    const onMessage = ({ source, origin, data }: MessageEvent) => {
      if (source === null || source !== frameRef.current?.contentWindow) return;
      if (origin !== window.location.origin || data?.type !== 'drawn') return;
      settle();
    };
    const timer = setTimeout(settle, DRAW_LIMIT_MS);
    window.addEventListener('message', onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [id, drawn, frameRef]);

  // 頭から流すページは、すぐに見せる。前のページは下に残し、描き終える前に直されたらまた上に出す
  const waiting = stale !== null && replay === null;
  return (
    // 待つ間に押した操作は、どちらのページにも届けない（EditorOverlay が data-waiting を見て後始末する）
    <div className={styles.view} data-waiting={waiting ? true : undefined}>
      {(stale ? [stale, page] : [page]).map((shown) => {
        const isNewest = shown === page;
        return (
          // 並べ替えると iframe は読み込み直すので、前のページを先に置いたまま、重なりは CSS で決める
          <iframe
            key={shown.id}
            ref={isNewest ? frameRef : undefined}
            className={[
              styles.frame,
              !isNewest && (waiting ? styles.stale : styles.behind),
              // 前のページは押せず、下のページに届く。見えていない物を選んだり動かしたりさせない
              isNewest && waiting && styles.waiting,
            ]
              .filter(Boolean)
              .join(' ')}
            title={isNewest ? title : undefined}
            inert={!isNewest}
            aria-hidden={isNewest ? undefined : true}
            srcDoc={shown.doc}
          />
        );
      })}
    </div>
  );
}
