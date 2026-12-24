import { Box, Columns2, type LucideIcon, PanelsTopLeft, Pencil } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import type { EditTarget } from '../../lib/chat/edit';
import { useWideScreen } from '../../lib/useWideScreen';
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
};

type View = 'lp' | 'experience' | 'both';

const VIEWS: { value: View; label: string; Icon: LucideIcon }[] = [
  { value: 'lp', label: 'LP', Icon: PanelsTopLeft },
  { value: 'experience', label: '体験画面', Icon: Box },
  { value: 'both', label: '両方', Icon: Columns2 },
];

const ALLOW = 'camera; gyroscope; accelerometer; magnetometer; autoplay';

/** 編集画面はプレビューの上に重なるだけなので、流れている環境音を止める（runtime/ambient-sound.js が受け取る） */
function quietPreviews() {
  for (const frame of document.querySelectorAll('iframe')) {
    frame.contentWindow?.postMessage({ type: 'ar-quiet' }, window.location.origin);
  }
}

export function PreviewPanel({ projectId, version, onEdit, editDisabled = false, actions }: Props) {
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
          quietPreviews();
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
            <fieldset className={styles.switch} aria-label="プレビューの切り替え">
              {VIEWS.filter((v) => wide || v.value !== 'both').map((v) => (
                <button
                  key={v.value}
                  type="button"
                  className={styles.switchButton}
                  aria-pressed={view === v.value}
                  onClick={() => setView(v.value)}
                >
                  <v.Icon size={18} aria-hidden="true" />
                  {v.label}
                </button>
              ))}
            </fieldset>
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
