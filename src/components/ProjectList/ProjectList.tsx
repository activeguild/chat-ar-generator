'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createProject, fetchProjects } from '../../lib/api/projects';
import type { ProjectSummary } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import styles from './ProjectList.module.scss';

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : '通信に失敗しました。もう一度お試しください';

// 設定がまだ無い（書き出していない）ものは種類が決まっていない（決定 207）
const AR_TYPE_LABELS: Record<NonNullable<ProjectSummary['arType']> | 'none', string> = {
  ar360: '360 度',
  imageTracking: '画像トラッキング',
  none: 'ヒアリング中',
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

export function ProjectList() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 取得の失敗を「0 件」と見分ける（失敗したのに「まだプロジェクトはありません」と出さない）
  const [listFailed, setListFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetchProjects(controller.signal).then(setProjects, (cause: unknown) => {
      // 中断はアンマウントによるもので、表示を上書きしてはいけない
      if (controller.signal.aborted) return;
      console.error(cause);
      setError(messageOf(cause));
      setListFailed(true);
    });
    return () => controller.abort();
  }, []);

  // 画面の再描画（ボタンの disabled）より先に 2 回目の押下が来ても、作るのは 1 件にする
  const inFlight = useRef(false);
  const create = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setCreating(true);
    setError(null);
    try {
      const project = await createProject();
      router.push(`/projects/${project.id}`);
    } catch (cause) {
      console.error(cause);
      setError(messageOf(cause));
      inFlight.current = false;
      setCreating(false);
    }
  };

  return (
    <div className={styles.list}>
      <Button onClick={() => void create()} disabled={creating}>
        {creating ? '作成中…' : '新しい AR を作る'}
      </Button>
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {projects === null && !listFailed && <p className={styles.message}>読み込み中…</p>}
      {projects?.length === 0 && <p className={styles.message}>まだプロジェクトはありません</p>}
      {projects !== null && projects.length > 0 && (
        <ul className={styles.items}>
          {projects.map((project) => (
            <li key={project.id} className={styles.item}>
              <span className={styles.name}>
                <Link href={`/projects/${project.id}`}>{project.title ?? '無題'}</Link>
                <span className={styles.badge}>{AR_TYPE_LABELS[project.arType ?? 'none']}</span>
              </span>
              <time className={styles.date} dateTime={project.updatedAt}>
                {formatDate(project.updatedAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
