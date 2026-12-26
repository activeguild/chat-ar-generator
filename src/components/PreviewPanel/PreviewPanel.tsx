import { Box, Columns2, type LucideIcon, PanelsTopLeft, Pencil } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import type { EditTarget } from '../../lib/chat/edit';
import { quietPreviews } from '../../lib/ui/quietPreviews';
import { stopSoundSample } from '../../lib/ui/soundSample';
import { useWideScreen } from '../../lib/useWideScreen';
import { SwitchGroup } from '../SwitchGroup/SwitchGroup';
import styles from './PreviewPanel.module.scss';

type Props = {
  projectId: string;
  /** 書き出した回数。0 ならまだページが無い。変わるとプレビューを読み直す */
  version: number;
  /** 鉛筆のボタンで編集画面を開く。渡さなければ鉛筆を出さない */
  onEdit?: (target: EditTarget) => void;
  /** 鉛筆を押せない（返答待ち・続けられないプロジェクト） */
  editDisabled?: boolean;
  /** 切り替えと同じ行の右に、書き出した後だけ出すボタン */
  actions?: ReactNode;
  /** 体験中に物を押した。detail はページから届いた、確かめていない値 */
  onTouchObject?: (detail: unknown) => void;
};

type View = 'lp' | 'experience' | 'both';

const VIEWS: { value: View; label: string; Icon: LucideIcon }[] = [
  { value: 'lp', label: 'LP', Icon: PanelsTopLeft },
  { value: 'experience', label: '体験画面', Icon: Box },
  { value: 'both', label: '両方', Icon: Columns2 },
];

const ALLOW = 'camera; gyroscope; accelerometer; magnetometer; autoplay';

/**
 * プレビューに触れると、その環境音が戻るので、チャットの試し聞きを止める。指でなぞるだけではこの画面の blur にならない。
 * 体験中に押した物の知らせ（docs/specs/chat-point-object.md）も受け取る。
 * 中のページが入れ替わると受け口も消えるので、開いたときと読み込むたびに付ける（同じページに何度付けても 1 つ）
 */
function listenToFrame(frame: HTMLIFrameElement | null, onTouch: (event: Event) => void) {
  try {
    // 中のページは、面をこする操作などをほかへ渡さずに止めるので、先に受ける
    frame?.contentWindow?.addEventListener('pointerdown', stopSoundSample, true);
    frame?.contentWindow?.addEventListener('ar-touch-object', onTouch);
  } catch (err) {
    // 読み込みに失敗したページ（ブラウザのエラー画面）には触れられない
    console.error(err);
  }
}

export function PreviewPanel({
  projectId,
  version,
  onEdit,
  editDisabled = false,
  actions,
  onTouchObject,
}: Props) {
  const touch = useRef(onTouchObject);
  useEffect(() => {
    touch.current = onTouchObject;
  }, [onTouchObject]);
  // 中のページに何度付けても 1 つになるよう、描き直しても同じ関数にする
  const onTouch = useCallback((event: Event) => touch.current?.((event as CustomEvent).detail), []);
  const watchFrame = useCallback(
    (frame: HTMLIFrameElement | null) => listenToFrame(frame, onTouch),
    [onTouch],
  );
  const [chosen, setView] = useState<View>('both');
  const wide = useWideScreen();
  // 狭い画面に 2 つ並べると、どちらも読めない大きさになる
  const view = !wide && chosen === 'both' ? 'lp' : chosen;
  // 幅 768px 未満（スマホ）では編集しない
  const pencil = (target: EditTarget, label: string) =>
    onEdit !== undefined &&
    wide && (
      <button
        type="button"
        className={styles.pencil}
        aria-label={label}
        title={label}
        disabled={editDisabled}
        onClick={() => {
          // 編集画面はプレビューとチャットの上に重なるだけなので、流れている環境音と試し聞きを止める
          quietPreviews();
          stopSoundSample();
          onEdit(target);
        }}
      >
        <Pencil size={18} aria-hidden="true" />
      </button>
    );
  const src = `/ar/${projectId}/?v=${version}`;
  return (
    <section className={styles.panel} aria-label="プレビュー">
      {version === 0 ? (
        <p className={styles.placeholder}>設定が決まると、ここにプレビューが出ます</p>
      ) : (
        <>
          <div className={styles.bar}>
            <SwitchGroup
              label="プレビューの切り替え"
              options={VIEWS.filter((v) => wide || v.value !== 'both')}
              value={view}
              onChange={setView}
            />
            {actions !== undefined && <div className={styles.actions}>{actions}</div>}
          </div>
          <div className={styles.frames}>
            {view !== 'experience' && (
              <div className={styles.frameBox}>
                <iframe
                  key={`lp-${version}`}
                  className={styles.frame}
                  title="LP のプレビュー"
                  src={src}
                  allow={ALLOW}
                  ref={watchFrame}
                  onLoad={(e) => watchFrame(e.currentTarget)}
                />
                {pencil('lp', 'LP を編集')}
              </div>
            )}
            {view !== 'lp' && (
              <div className={styles.frameBox}>
                <iframe
                  key={`experience-${version}`}
                  className={styles.frame}
                  title="体験画面のプレビュー"
                  src={`${src}&mode=experience`}
                  allow={ALLOW}
                  ref={watchFrame}
                  onLoad={(e) => watchFrame(e.currentTarget)}
                />
                {pencil('scene', '3D を編集')}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
