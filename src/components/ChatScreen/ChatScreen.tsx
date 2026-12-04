'use client';

import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  fetchProject,
  fetchShare,
  sendMessage,
  uploadPano,
} from '../../lib/api/projects';
import type { Answer } from '../../lib/chat/a2ui';
import type { MessageRequest, ShareInfo } from '../../lib/projects/requests';
import type { ProjectView, TimelineItem } from '../../lib/projects/types';
import { Button } from '../Button/Button';
import { PreviewPanel } from '../PreviewPanel/PreviewPanel';
import { QuestionCard } from '../QuestionCard/QuestionCard';
import styles from './ChatScreen.module.scss';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const BAD_IMAGE = 'JPEG か PNG の 10 MB 以下の画像を選んでください';
export const MAX_TEXT_LENGTH = 2000;
export const TEXT_TOO_LONG = '2000 文字以内で書いてください';

type Load =
  | { phase: 'loading' }
  | { phase: 'missing' }
  | { phase: 'failed'; message: string }
  | { phase: 'ready'; project: ProjectView };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : '通信に失敗しました。もう一度お試しください';

/** まだ一度も Claude に送っていない（作った直後の）プロジェクト */
function notStarted(project: ProjectView): boolean {
  return project.timeline.length === 0 && project.pendingQuestion === null && !project.needsRetry;
}

function TimelineEntry({ item }: { item: TimelineItem }) {
  switch (item.kind) {
    case 'user':
      return <p className={`${styles.bubble} ${styles.user}`}>{item.text}</p>;
    case 'assistant':
      return <p className={`${styles.bubble} ${styles.assistant}`}>{item.text}</p>;
    case 'question':
      return (
        <div className={`${styles.bubble} ${styles.assistant}`}>
          <p className={styles.questionText}>{item.question.text}</p>
          {item.answer === null && <p className={styles.meta}>（答えずに先へ進みました）</p>}
        </div>
      );
    case 'notice':
      return <p className={styles.notice}>{item.text}</p>;
    case 'error':
      return <p className={styles.timelineError}>{item.text}</p>;
  }
}

export function ChatScreen({ projectId }: { projectId: string }) {
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const setProject = useCallback(
    (project: ProjectView) => setLoad({ phase: 'ready', project }),
    [],
  );
  const [share, setShare] = useState<ShareInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      await work();
    } catch (cause) {
      console.error(cause);
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  const send = useCallback(
    (message: MessageRequest) =>
      run(async () => {
        setProject(await sendMessage(projectId, message));
      }),
    [projectId, run, setProject],
  );

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const loaded = await fetchProject(projectId, controller.signal);
        setProject(loaded);
        if (notStarted(loaded)) void send({ kind: 'start' });
      } catch (cause) {
        // 中断はアンマウント・再実行によるもので、表示を上書きしてはいけない
        if (controller.signal.aborted) return;
        console.error(cause);
        setLoad(
          cause instanceof ApiError && cause.status === 404
            ? { phase: 'missing' }
            : { phase: 'failed', message: messageOf(cause) },
        );
      }
    })();
    fetchShare(projectId, controller.signal).then(setShare, (cause: unknown) => {
      if (!controller.signal.aborted) console.error(cause);
    });
    return () => controller.abort();
  }, [projectId, send, setProject]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text.length === 0) return;
    void run(async () => {
      setProject(await sendMessage(projectId, { kind: 'text', text }));
      setDraft('');
    });
  };

  const onAnswer = (answer: Answer) => {
    // A2UI の記述欄には文字数の上限を付けられないので、送る前に確かめる（API も 2000 文字までしか受け付けない）
    if (answer.text.length > MAX_TEXT_LENGTH) {
      setError(TEXT_TOO_LONG);
      return;
    }
    void send({ kind: 'answer', ...answer });
  };

  const onFile = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
    input.value = '';
    if (file === undefined) return;
    if (file.size > MAX_UPLOAD_BYTES || !['image/jpeg', 'image/png'].includes(file.type)) {
      setError(BAD_IMAGE);
      return;
    }
    void run(async () => {
      const result = await uploadPano(projectId, file);
      setProject(result.project);
      setWarning(result.warning);
    });
  };

  if (load.phase === 'loading') return <p className={styles.status}>読み込み中…</p>;
  if (load.phase === 'missing') {
    return (
      <div className={styles.status}>
        <p>プロジェクトが見つかりません</p>
        <Link href="/">トップへ戻る</Link>
      </div>
    );
  }
  if (load.phase === 'failed') {
    return (
      <p className={styles.status} role="alert">
        {load.message}
      </p>
    );
  }

  const { project } = load;
  const pending = project.pendingQuestion;
  return (
    <div className={styles.screen}>
      <section className={styles.chat} aria-label="チャット">
        <header className={styles.header}>
          <Link href="/">← 一覧</Link>
          <h1 className={styles.title}>{project.title ?? '無題'}</h1>
        </header>
        <ol className={styles.timeline}>
          {project.timeline.map((item, index) => (
            // 会話は後ろに足すだけで並びは変わらない
            // biome-ignore lint/suspicious/noArrayIndexKey: 項目に ID が無く、順序が変わらないため
            <li key={index} className={styles.entry}>
              {item.kind === 'question' && pending?.id === item.question.id ? (
                <QuestionCard question={pending} disabled={busy} onAnswer={onAnswer} />
              ) : (
                <TimelineEntry item={item} />
              )}
            </li>
          ))}
        </ol>
        {busy && (
          <p className={styles.status} role="status">
            Claude が考えています…
          </p>
        )}
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {warning !== null && <p className={styles.warning}>{warning}</p>}
        {project.needsRetry && (
          <Button variant="secondary" disabled={busy} onClick={() => void send({ kind: 'retry' })}>
            再送
          </Button>
        )}
        <form className={styles.composer} onSubmit={onSubmit}>
          <label className={styles.label} htmlFor="composer">
            メッセージ
          </label>
          <textarea
            id="composer"
            className={styles.input}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={3}
            maxLength={MAX_TEXT_LENGTH}
          />
          <div className={styles.actions}>
            <input
              ref={fileRef}
              className={styles.file}
              type="file"
              accept="image/jpeg,image/png"
              aria-label="360 度画像"
              onChange={(event) => onFile(event.target)}
            />
            <Button variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
              360 度画像を添付
            </Button>
            <Button type="submit" disabled={busy || draft.trim().length === 0}>
              送信
            </Button>
          </div>
        </form>
      </section>
      <PreviewPanel projectId={project.id} version={project.publishedVersion} share={share} />
    </div>
  );
}
