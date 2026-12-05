'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ar360Config } from '../../lib/ar360/config';
import { draftErrors, moveObject } from '../../lib/ar360/editing';
import { renderAr360Page } from '../../lib/ar360/page';
import type { EditTarget } from '../../lib/chat/edit';
import type { UploadedImage } from '../../lib/projects/types';
import { useWideScreen } from '../../lib/useWideScreen';
import { Button } from '../Button/Button';
import type { ImagePurpose } from '../ImagePicker/ImagePicker';
import { LpEditPanel } from '../LpEditPanel/LpEditPanel';
import { SceneEditPanel } from '../SceneEditPanel/SceneEditPanel';
import styles from './EditorOverlay.module.scss';

export const NARROW_MESSAGE = '編集は幅 768px 以上の画面で使えます';

type Props = {
  projectId: string;
  target: EditTarget;
  /** 編集を始めたときの設定 */
  config: Ar360Config;
  uploads: UploadedImage[];
  /** 確定を送っている間は隠す（編集中の内容は残す） */
  hidden: boolean;
  /** 確定に失敗したときの文言 */
  error: string | null;
  onClose: () => void;
  onConfirm: (config: Ar360Config) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
};

type View = { yaw: number; pitch: number };

const TITLES: Record<EditTarget, string> = { lp: 'LP の編集', scene: '3D の編集' };

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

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
  const [selected, setSelected] = useState<number | null>(null);
  // プレビューに出す選択。3D のプレビューで選んだときは、プレビューを読み直さない（ドラッグを途切れさせない）
  const [shownSelected, setShownSelected] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const view = useRef<View | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  const errors = useMemo(() => draftErrors(draft, uploads), [draft, uploads]);
  const changed = JSON.stringify(draft) !== JSON.stringify(original);

  const change = (next: Ar360Config) => {
    setDraft(next);
    setShownSelected(selected);
  };
  const select = (index: number) => {
    setSelected(index);
    setShownSelected(index);
  };

  const srcDoc = useMemo(
    () =>
      renderAr360Page(draft, {
        base: `/ar/${projectId}/`,
        mode: target,
        view: view.current,
        selected: shownSelected,
      }),
    [draft, projectId, target, shownSelected],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (data?.source !== 'ar360-editor') return;
      if (data.type === 'select') {
        const length = target === 'lp' ? draft.lp.blocks.length : draft.objects.length;
        if (!isIndex(data.index, length)) return;
        setSelected(data.index);
        if (target === 'lp') setShownSelected(data.index);
      } else if (data.type === 'move' && target === 'scene') {
        const { index, azimuth, height } = data;
        if (!isIndex(index, draft.objects.length) || !isNumber(azimuth) || !isNumber(height)) {
          return;
        }
        setDraft(moveObject(draft, index, azimuth, height));
        setSelected(index);
        setShownSelected(index);
      } else if (data.type === 'view' && isNumber(data.yaw) && isNumber(data.pitch)) {
        view.current = { yaw: data.yaw, pitch: data.pitch };
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [draft, target]);

  const close = () => {
    if (changed) setAsking(true);
    else onClose();
  };

  return (
    <div className={styles.overlay} hidden={hidden} role="dialog" aria-label={TITLES[target]}>
      <header className={styles.header}>
        <h2 className={styles.title}>{TITLES[target]}</h2>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={close}>
            閉じる
          </Button>
          {wide && (
            <Button disabled={!changed || errors.length > 0} onClick={() => onConfirm(draft)}>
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
          <iframe
            ref={frame}
            className={styles.preview}
            title={`${TITLES[target]}のプレビュー`}
            srcDoc={srcDoc}
          />
          <div className={styles.panel}>
            {target === 'lp' ? (
              <LpEditPanel
                config={draft}
                uploads={uploads}
                errors={errors}
                selected={selected}
                onSelect={select}
                onChange={change}
                onUpload={onUpload}
              />
            ) : (
              <SceneEditPanel
                config={draft}
                uploads={uploads}
                errors={errors}
                originalBackground={original.background}
                selected={selected}
                onSelect={select}
                onChange={change}
                onUpload={onUpload}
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
      ) : (
        <p className={styles.narrow}>{NARROW_MESSAGE}</p>
      )}
    </div>
  );
}
