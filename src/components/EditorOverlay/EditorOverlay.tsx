'use client';

import { useCallback, useMemo, useState } from 'react';
import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { draftErrors, sameConfig } from '../../lib/ar360/editing';
import type { EditTarget } from '../../lib/chat/edit';
import type { ImagePurpose, UploadedImage } from '../../lib/projects/types';
import { useWideScreen } from '../../lib/useWideScreen';
import { Button } from '../Button/Button';
import { LpCanvas } from '../LpCanvas/LpCanvas';
import { LpInspector } from '../LpInspector/LpInspector';
import { LpLayers } from '../LpLayers/LpLayers';
import { SceneHierarchy, type SceneSelection } from '../SceneHierarchy/SceneHierarchy';
import { SceneInspector } from '../SceneInspector/SceneInspector';
import { SceneView } from '../SceneView/SceneView';
import styles from './EditorOverlay.module.scss';

export const NARROW_MESSAGE = '編集は幅 768px 以上の画面で使えます';

type Props = {
  projectId: string;
  target: EditTarget;
  /** 編集を始めたときの設定 */
  config: ArConfig;
  uploads: UploadedImage[];
  /** 確定を送っている間は隠す（編集中の内容は残す） */
  hidden: boolean;
  /** 確定に失敗したときの文言 */
  error: string | null;
  onClose: () => void;
  onConfirm: (config: ArConfig) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

const TITLES: Record<EditTarget, string> = { lp: 'LP の編集', scene: '3D の編集' };

/** 編集画面。左に一覧・中央にキャンバス（LP）か 3D ビュー・右に選んだものの設定 */
export function EditorOverlay({
  projectId,
  target,
  config,
  uploads,
  hidden,
  error,
  onClose,
  onConfirm,
  onUpload,
}: Props) {
  const wide = useWideScreen();
  const [original] = useState(config);
  const [draft, setDraft] = useState(config);
  const [block, setBlock] = useState<number | null>(null);
  const [scene, setScene] = useState<SceneSelection | null>(null);
  const [asking, setAsking] = useState(false);
  // アップロードを待つ間は編集させない（終わったときに、押した欄へ確実に入れるため。決定 91）
  const [uploading, setUploading] = useState(false);
  const upload = useCallback(
    async (file: File, purpose: ImagePurpose) => {
      setUploading(true);
      try {
        return await onUpload(file, purpose);
      } finally {
        setUploading(false);
      }
    },
    [onUpload],
  );

  const errors = useMemo(() => draftErrors(draft, uploads), [draft, uploads]);
  const changed = !sameConfig(draft, original);
  // キャンバス・3D ビューは、渡した関数が変わるたびにメッセージの受け口を付け直すので、同じ関数を渡す
  const change = useCallback((next: ArConfig) => setDraft(next), []);

  // 3D の編集は 360 度だけ（画像トラッキングの 3D の手の編集は次の段階。R13）。種類は編集の中で変わらない
  const scene360 =
    target === 'scene' && !isImageTracking(draft) && !isImageTracking(original)
      ? { draft, original }
      : null;

  const close = () => {
    if (changed) setAsking(true);
    else onClose();
  };

  return (
    <div className={styles.overlay} hidden={hidden} role="dialog" aria-label={TITLES[target]}>
      <header className={styles.header}>
        <h2 className={styles.title}>{TITLES[target]}</h2>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={uploading} onClick={close}>
            閉じる
          </Button>
          {wide && (
            <Button
              disabled={uploading || !changed || errors.length > 0}
              onClick={() => onConfirm(draft)}
            >
              確定
            </Button>
          )}
        </div>
      </header>
      {asking && (
        <div className={styles.confirm} role="alertdialog" aria-label="編集した内容を捨てますか？">
          <p className={styles.confirmText}>編集した内容を捨てますか？</p>
          <Button onClick={onClose}>捨てる</Button>
          <Button variant="secondary" onClick={() => setAsking(false)}>
            編集を続ける
          </Button>
        </div>
      )}
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {wide ? (
        <div className={styles.body}>
          {uploading && (
            <p className={styles.uploading} role="status">
              画像をアップロードしています…
            </p>
          )}
          <div className={styles.columns} inert={uploading}>
            <div className={styles.side}>
              {scene360 === null ? (
                <LpLayers
                  config={draft}
                  uploads={uploads}
                  errors={errors}
                  selected={block}
                  onSelect={setBlock}
                  onChange={change}
                  onUpload={upload}
                />
              ) : (
                <SceneHierarchy
                  config={scene360.draft}
                  selection={scene}
                  onSelect={setScene}
                  onChange={change}
                />
              )}
            </div>
            {scene360 === null ? (
              <LpCanvas
                projectId={projectId}
                config={draft}
                selected={block}
                onSelect={setBlock}
                onChange={change}
              />
            ) : (
              <SceneView
                projectId={projectId}
                config={scene360.draft}
                selection={scene}
                onSelect={setScene}
                onChange={change}
              />
            )}
            <div className={styles.side}>
              {scene360 === null ? (
                <LpInspector
                  config={draft}
                  uploads={uploads}
                  errors={errors}
                  selected={block}
                  onChange={change}
                  onUpload={upload}
                />
              ) : (
                <SceneInspector
                  config={scene360.draft}
                  uploads={uploads}
                  errors={errors}
                  originalBackground={scene360.original.background}
                  selection={scene}
                  onChange={change}
                  onUpload={upload}
                />
              )}
              {errors.length > 0 && (
                <div className={styles.errors}>
                  <p className={styles.errorsTitle}>確定する前に直してください</p>
                  <ul className={styles.errorList}>
                    {errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <p className={styles.narrow}>{NARROW_MESSAGE}</p>
      )}
    </div>
  );
}
