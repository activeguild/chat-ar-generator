'use client';

import { CopyPlus, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createProject, fetchProjects } from '../../lib/api/projects';
import type { CreateRequest } from '../../lib/projects/requests';
import type { ProjectSummary } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import { ExamplePicker } from '../ExamplePicker/ExamplePicker';
import { IdeaForm } from '../IdeaForm/IdeaForm';
import { ProjectThumbnail } from '../ProjectThumbnail/ProjectThumbnail';
import styles from './ProjectList.module.scss';

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : '通信に失敗しました。もう一度お試しください';

const AR_TYPE_LABELS = { ar360: '360 度', imageTracking: '画像トラッキング' } as const;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

// 下のほうの例を押したときも理由に気づけるよう、見えるところまで動かす
const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'nearest' });

export function ProjectList() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [from, setFrom] = useState<'idea' | 'other' | null>(null);
  const creating = from !== null;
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
  const create = async (request?: CreateRequest) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setFrom(request !== undefined && 'idea' in request ? 'idea' : 'other');
    setError(null);
    try {
      const project = await createProject(request);
      router.push(`/projects/${project.id}`);
    } catch (cause) {
      console.error(cause);
      setError(messageOf(cause));
      inFlight.current = false;
      setFrom(null);
    }
  };

  return (
    <div className={styles.list}>
      <IdeaForm
        disabled={creating}
        creating={from === 'idea'}
        onSubmit={(idea) => void create({ idea })}
      />
      <Button variant="outline" onClick={() => void create()} disabled={creating}>
        {from === 'other' ? '作成中…' : '新しい AR を作る'}
      </Button>
      {error !== null && (
        <p ref={reveal} className={styles.error} role="alert">
          {error}
        </p>
      )}
      <ExamplePicker disabled={creating} onPick={(example) => void create({ example })} />
      {projects === null && !listFailed && <p className={styles.message}>読み込み中…</p>}
      {projects?.length === 0 && <p className={styles.message}>まだプロジェクトはありません</p>}
      {projects !== null && projects.length > 0 && (
        <ul className={styles.items}>
          {projects.map((project) => (
            <li key={project.id} className={styles.item}>
              {/* 行き先は名前のリンクと同じなので、読み上げと Tab では飛ばす */}
              <Link
                href={`/projects/${project.id}`}
                className={styles.preview}
                aria-hidden="true"
                tabIndex={-1}
              >
                <ProjectThumbnail src={project.thumbnail} arType={project.arType} />
              </Link>
              <div className={styles.main}>
                <Link href={`/projects/${project.id}`} className={styles.title}>
                  {project.title ?? '無題'}
                </Link>
                <div className={styles.meta}>
                  {project.arType !== null && (
                    <span className={styles.tag}>{AR_TYPE_LABELS[project.arType]}</span>
                  )}
                  <span
                    className={project.published ? `${styles.tag} ${styles.published}` : styles.tag}
                  >
                    {project.published ? '書き出し済み' : '書き出し前'}
                  </span>
                  {project.published && (
                    <>
                      {/* 一覧を残したまま見せられるよう、別のタブで開く */}
                      <a
                        href={`/ar/${project.id}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${project.title ?? '無題'}の AR ページを開く`}
                        title="AR ページを開く"
                        className={styles.action}
                      >
                        <ExternalLink size={16} aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        title="これを元に作る"
                        className={styles.action}
                        disabled={creating}
                        onClick={() => void create({ copyFrom: project.id })}
                        aria-label={`${project.title ?? '無題'}を元に新しい AR を作る`}
                      >
                        <CopyPlus size={16} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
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
