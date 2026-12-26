'use client';

import {
  ArrowLeft,
  ArrowUp,
  History,
  ImagePlus,
  Settings,
  Share2,
  Smartphone,
  Undo2,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  ApiError,
  addImage,
  addMedia,
  confirmEdit,
  fetchProject,
  fetchShare,
  notAnswered,
  restoreVersion,
  sendMessage,
  uploadImage,
} from '../../lib/api/projects';
import type { ArConfig } from '../../lib/ar/config';
import { sameConfig } from '../../lib/ar360/editing';
import { cardPurpose } from '../../lib/ar360/images';
import { ANSWER_MESSAGES, type Answer, MAX_ANSWER_TEXT, SKIP_IMAGE } from '../../lib/chat/a2ui';
import { type EditTarget, restoreBubble } from '../../lib/chat/edit';
import { canFinish } from '../../lib/chat/finish';
import { nextRequests } from '../../lib/chat/nextRequests';
import { objectRequests, pointsByOrder, STALE_OBJECT } from '../../lib/chat/objectRequests';
import { pasteProblem, sendProblem, sendTarget } from '../../lib/chat/sendTarget';
import { STALE_UNDO, undoTarget } from '../../lib/chat/undoTarget';
import type { MessageRequest, ShareInfo } from '../../lib/projects/requests';
import type {
  ImagePurpose,
  ProjectView,
  Question,
  TimelineItem,
  UploadedImage,
  UploadedMedia,
} from '../../lib/projects/types';
import { clientUploadError } from '../../lib/projects/uploadCheck';
import { posterStyle } from '../../lib/publish/printPoster';
import { ignoreHeldKey } from '../../lib/ui/heldKey';
import { useWideScreen } from '../../lib/useWideScreen';
import { Button } from '../Button/Button';
import { EditorOverlay } from '../EditorOverlay/EditorOverlay';
import { IconButton } from '../IconButton/IconButton';
import { Mascot } from '../Mascot/Mascot';
import { NextRequests } from '../NextRequests/NextRequests';
import { PastedImage } from '../PastedImage/PastedImage';
import { PhonePanel } from '../PhonePanel/PhonePanel';
import { PreviewPanel } from '../PreviewPanel/PreviewPanel';
import { PublishPanel } from '../PublishPanel/PublishPanel';
import { QuestionCard } from '../QuestionCard/QuestionCard';
import { SidePanel } from '../SidePanel/SidePanel';
import { useSidePanel } from '../SidePanel/useSidePanel';
import { SplitLayout } from '../SplitLayout/SplitLayout';
import { UploadCard } from '../UploadCard/UploadCard';
import { UsageSummary } from '../UsageSummary/UsageSummary';
import { VersionHistory } from '../VersionHistory/VersionHistory';
import { WaitNote } from '../WaitNote/WaitNote';
import styles from './ChatScreen.module.scss';
import { useFileDrop } from './useFileDrop';
import { useImagePaste } from './useImagePaste';
import { useRevealLatest } from './useRevealLatest';
import { useTabTitle } from './useTabTitle';

export const MAX_TEXT_LENGTH = MAX_ANSWER_TEXT;
export const TEXT_TOO_LONG = ANSWER_MESSAGES.tooLong;
export const RESTORE_FAILED = '戻せませんでした。もう一度お試しください';
export const UNDO_REFUSED =
  '前の返答を待っているため、戻しませんでした。終わってから、戻す版を選んでください';
export const RESTORE_REFUSED =
  '前の返答を待っているため、戻しませんでした。終わってから、もう一度押してください';
/** 返答を待っているプロジェクトを開いたとき、終わったかを確かめる間隔 */
export const POLL_INTERVAL_MS = 2000;

type Load =
  | { phase: 'loading' }
  | { phase: 'missing' }
  | { phase: 'unreadable' }
  | { phase: 'failed'; message: string }
  | { phase: 'ready'; project: ProjectView };

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : '通信に失敗しました。もう一度お試しください';

/** まだ一度も Claude に送っていない（作った直後の）、続けられるプロジェクト */
function shouldStart(project: ProjectView): boolean {
  return (
    project.awaitingStart &&
    !project.needsRetry &&
    !project.waiting &&
    project.blockedReason === null
  );
}

/** 送信の時点で画面に出ていたプロジェクトのうち、受け付けたかの判定に使うもの */
type Sent = Pick<ProjectView, 'updatedAt' | 'publishedVersion'> & {
  timeline: number;
  uploads: number;
};

/** 前の内容に戻す操作。baseVersion は「この変更を元に戻す」を出したときの版（一覧で版を選んだときは無い） */
type Restoring = { version: number; baseVersion?: number };

/** 戻す操作を受け付けて、戻し終えているか */
function wasRestored({ version, baseVersion }: Restoring): Accepted {
  const bubble = restoreBubble(version);
  if (baseVersion === undefined) return said(bubble);
  // 別のタブが同じ版に戻した後に別の変更をしていると、同じ吹き出しがあっても、いまは戻った内容ではない。
  // 戻した返答の中で Claude が書き出し直したときは、版が進んでいても、最後の発言が吹き出しのまま
  return ({ versions, timeline, publishedVersion }) =>
    versions.some((v) => v.version === baseVersion + 1 && v.label === bubble) &&
    (publishedVersion === baseVersion + 1 ||
      timeline.findLast((item) => item.kind === 'user' || item.kind === 'notice')?.text === bubble);
}

/**
 * 「この変更を元に戻す」（baseVersion のある操作）で戻せなかったとき、押し直しを勧めてはいけない理由。無ければ null。
 * 版が進むと、ボタンは別の変更を戻すものに替わる
 */
function undoProblem({ baseVersion }: Restoring, latest: ProjectView): string | null {
  if (baseVersion === undefined) return null;
  if (latest.publishedVersion !== baseVersion) return STALE_UNDO;
  return latest.waiting ? UNDO_REFUSED : null;
}

/** 戻せなかった理由。latest は取り直した内容（取り直せなければ null） */
function restoreProblem(cause: unknown, restored: Restoring, latest: ProjectView | null): string {
  const status = cause instanceof ApiError ? cause.status : null;
  // 400 は戻す版そのものの問題なので、ほかの依頼の状態に関わらず、その理由を出す
  if (latest === null || status === 400) return messageOf(cause);
  const busy = latest.waiting && status === 409 ? RESTORE_REFUSED : messageOf(cause);
  return undoProblem(restored, latest) ?? busy;
}

type Place = 'chat' | 'history';

type Accepted = (latest: ProjectView, sent: Sent) => boolean;

/**
 * 応答が届かなかった送信を、サーバーが受け付けていたか。サーバーは Claude を呼ぶ前に受け付けた送信を途中保存するので、
 * その送信でしか変わらない印を取り直した内容で見る（会話の長さは、別のタブの会話でも増えるので使わない）
 */
function acceptedFor(message: MessageRequest): Accepted {
  switch (message.kind) {
    case 'start':
      return (latest) => !shouldStart(latest);
    case 'text':
      return said(message.text);
    case 'answer':
      return answered(message.questionId);
    case 'retry':
      return (latest, sent) => latest.updatedAt !== sent.updatedAt;
  }
}

/** この発言（の吹き出し）を受け付けていたか */
function said(text: string): Accepted {
  return (latest, sent) =>
    latest.timeline.slice(sent.timeline).some((item) => item.kind === 'user' && item.text === text);
}

/** 質問への答え（画像のカードからの画像も）を受け付けていたか。受け付けた時点で、その質問は回答待ちでなくなる */
function answered(questionId: string): Accepted {
  return (latest) => latest.pendingQuestion?.id !== questionId;
}

/** AI の発言の行。左にマスコット、右に発言。AR ページを書き出した回の発言はウィンクにする */
function Speaker({ published, children }: { published?: true; children: ReactNode }) {
  return (
    <div className={styles.speaker}>
      <Mascot expression={published ? 'wink' : 'normal'} />
      {children}
    </div>
  );
}

/** 書き出し直した発言の下に出す、前の内容から変わった所（docs/specs/chat-change-summary.md） */
function Changes({ changes }: { changes: string[] }) {
  return (
    <p className={styles.changes}>
      {changes.length === 0
        ? '設定は前の内容と同じです（ページは書き出し直しました）'
        : `変わった所: ${changes.join('、')}`}
    </p>
  );
}

function TimelineEntry({ item }: { item: TimelineItem }) {
  switch (item.kind) {
    case 'user':
      return <p className={`${styles.bubble} ${styles.user}`}>{item.text}</p>;
    case 'assistant':
      return (
        <Speaker published={item.published}>
          <p className={`${styles.bubble} ${styles.assistant}`}>{item.text}</p>
        </Speaker>
      );
    case 'question':
      return (
        <Speaker published={item.published}>
          <div className={`${styles.bubble} ${styles.assistant}`}>
            <p className={styles.questionText}>{item.question.text}</p>
            {item.question.parts !== undefined && (
              <p className={styles.meta}>{item.question.parts.map((p) => p.label).join(' / ')}</p>
            )}
            {item.answer === null && <p className={styles.meta}>（答えずに先へ進みました）</p>}
          </div>
        </Speaker>
      );
    case 'notice':
      return <p className={styles.notice}>{item.text}</p>;
    case 'error':
      return <p className={styles.timelineError}>{item.text}</p>;
  }
}

function dropText(canSend: boolean, editorShown: boolean): string {
  if (editorShown) return '編集画面では送れません';
  return canSend ? 'ここに落とすと送れます' : 'いまは送れません';
}

export function ChatScreen({ projectId }: { projectId: string }) {
  const [load, setLoad] = useState<Load>({ phase: 'loading' });
  const timeline = useRevealLatest<HTMLOListElement>(
    load.phase === 'ready' ? load.project.timeline.map((item) => item.kind === 'user') : null,
  );
  // 送信の時点の画面の内容。送信の関数の依存に load を入れると、開いたときの読み込みの effect がやり直しになるので ref で持つ
  const shown = useRef<Sent>({ updatedAt: '', publishedVersion: 0, timeline: 0, uploads: 0 });
  const setProject = useCallback((project: ProjectView) => {
    shown.current = {
      updatedAt: project.updatedAt,
      publishedVersion: project.publishedVersion,
      timeline: project.timeline.length,
      uploads: project.uploads.length,
    };
    setLoad({ phase: 'ready', project });
  }, []);
  const [share, setShare] = useState<ShareInfo | null>(null);
  const [busy, setBusy] = useState(false);
  // 最後の送信を始めた場所。エラーの文を、押した所の近くに出す
  const [place, setPlace] = useState<Place>('chat');
  const [error, setError] = useState<string | null>(null);
  // 押してから、終わるのを待っている戻す操作（応答が切れて取り直しで待つ間も）
  const [awaited, setAwaited] = useState<(Restoring & { sent: Sent }) | null>(null);
  const [draft, setDraft] = useState('');
  // 「次に頼めること」で最後に入れた文。入力欄がこのままなら、自分で書いた文ではない
  const [picked, setPicked] = useState('');
  // 入れた文が、プレビューで押した物を指すときの版
  const [pickedAt, setPickedAt] = useState<number | null>(null);
  // プレビューで最後に押した物。書き出し直すと別の物になりうるので、押したときの版も持つ
  const [touched, setTouched] = useState<{ index: number; version: number } | null>(null);
  const [pasted, setPasted] = useState<File | null>(null);
  const [sendingPasted, setSendingPasted] = useState<File | null>(null);
  // 落とす・貼り付けるはチャットをたたんでいてもできるので、結果が見えるようにチャットを開く
  const [reveal, setReveal] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // 開いている編集画面。確定を送っている間は隠し（hidden）、断られたら編集中の内容のまま出し直す
  // version は開いたときの書き出しの版（確定のときに、その間に設定が変わっていないかをサーバーが確かめる）
  const [editing, setEditing] = useState<{
    target: EditTarget;
    version: number;
    config: ArConfig;
  } | null>(null);
  const [editHidden, setEditHidden] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  // 画面の再描画（ボタンの disabled）より先に 2 回目の送信が来ても、送るのは 1 回にする
  const inFlight = useRef(false);
  // 画面を離れたら、応答が届かなかった送信の取り直しをやめる（開いている間の印）
  const mounted = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    mounted.current = controller;
    return () => controller.abort();
  }, []);

  /**
   * 送信を 1 つだけ走らせる。送れた（応答が届かなくても、取り直してサーバーが受け付けていたと分かった）なら true。
   * restored は、前の内容に戻す操作のときだけ渡す（待ち状態とエラーの出し方が変わる）。
   * accepted は、応答が届かなかったときに、取り直した内容と送信の時点の画面からこの送信を受け付けていたかを判定する
   */
  const run = useCallback(
    async (
      work: () => Promise<void>,
      accepted: Accepted,
      restored: Restoring | null = null,
    ): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      setBusy(true);
      setPlace(restored === null ? 'chat' : 'history');
      setError(null);
      setTouched(null);
      const sent = shown.current;
      const { signal } = mounted.current;
      try {
        await work();
        return true;
      } catch (cause) {
        console.error(cause);
        const refetch = () =>
          fetchProject(projectId, signal).catch((failed: unknown) => {
            console.error(failed);
            return null;
          });
        if (signal.aborted) return false;
        let latest: ProjectView | null = null;
        if (notAnswered(cause)) {
          // サーバーは処理を続けて保存していることがある。送り直すと二重になりかねないので、取り直して確かめる。
          // 切れたのが送った直後だと、サーバーがまだ受け取り終えていないことがあるので、届いていなければ 1 回だけ待って確かめ直す
          latest = await refetch();
          if (latest !== null && !accepted(latest, sent)) {
            setProject(latest);
            await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
            if (signal.aborted) return false;
            // 取り直せなくても、画面に出した 1 回目の内容で理由を決める
            latest = (await refetch()) ?? latest;
          }
          if (latest !== null) {
            setProject(latest);
            // 受け付けていれば、取り直した会話（処理中なら待ち状態）が結果なので文言は出さない
            if (accepted(latest, sent)) return true;
          }
        } else if (cause instanceof ApiError && (cause.status === 409 || cause.status === 400)) {
          // 画面がサーバーの状態とずれている（前の依頼がまだ処理中・別のタブで質問に答えた）ので取り直す。
          // まだ処理中なら待ち状態に戻し、そうでなければ最新の会話の上に文言を出す
          latest = await refetch();
          if (latest !== null) {
            setProject(latest);
            // 応答が切れた後に押し直した「この変更を元に戻す」は、前に押した分で版が進んで断られる
            if (restored?.baseVersion !== undefined && accepted(latest, sent)) return true;
            if (latest.waiting) {
              // 戻す操作では、待っているのが前に押した同じ操作なら、そのまま待つ。別の依頼なら、戻していないことを伝える
              // （待ち終わった後も残るので、その時に読んでも正しい文にする）
              if (restored !== null && latest.restoring !== restored.version) {
                setError(restoreProblem(cause, restored, latest));
              }
              return false;
            }
          }
        }
        setError(restored === null ? messageOf(cause) : restoreProblem(cause, restored, latest));
        return false;
      } finally {
        inFlight.current = false;
        setBusy(false);
      }
    },
    [projectId, setProject],
  );

  const send = useCallback(
    (message: MessageRequest) =>
      run(async () => {
        setProject(await sendMessage(projectId, message));
      }, acceptedFor(message)),
    [projectId, run, setProject],
  );

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const loaded = await fetchProject(projectId, controller.signal);
        setProject(loaded);
        if (shouldStart(loaded)) void send({ kind: 'start' });
      } catch (cause) {
        // 中断はアンマウント・再実行によるもので、表示を上書きしてはいけない
        if (controller.signal.aborted) return;
        console.error(cause);
        const status = cause instanceof ApiError ? cause.status : null;
        if (status === 404) setLoad({ phase: 'missing' });
        else if (status === 422) setLoad({ phase: 'unreadable' });
        else setLoad({ phase: 'failed', message: messageOf(cause) });
      }
    })();
    fetchShare(projectId, controller.signal).then(setShare, (cause: unknown) => {
      if (!controller.signal.aborted) console.error(cause);
    });
    return () => controller.abort();
  }, [projectId, send, setProject]);

  // 別のタブや開き直す前に送った依頼を、サーバーが処理している
  const waiting = load.phase === 'ready' && load.project.waiting;
  const thinking = busy || waiting;
  // 待ち始めた時点の会話の長さ。再送は会話に何も足さずに成功することがあり、最後に残る前の回のエラーと見分ける
  const [waitedFrom, setWaitedFrom] = useState(0);
  const [wasThinking, setWasThinking] = useState(false);
  if (thinking !== wasThinking) {
    setWasThinking(thinking);
    if (thinking && load.phase === 'ready') setWaitedFrom(load.project.timeline.length);
  }
  // 書き出し直すと、文に書いた「3 番目の物」が別の物になりうる。書き足した文は、失わせないよう残し、
  // 送ったときに断れるよう、選んだときの版を持ち続ける。欄が空なら、次に書く文は新しい画面を見て書くので捨てる
  // （版が変わったと分かる前に空にしても捨てない。「元に戻す」・貼り付けで戻った文を確かめるため）
  const stale =
    pickedAt !== null && load.phase === 'ready' && load.project.publishedVersion !== pickedAt;
  if (stale && (draft === '' || draft === picked)) {
    setPickedAt(null);
    setDraft('');
  }
  useTabTitle(
    load.phase === 'ready'
      ? {
          title: load.project.title,
          thinking,
          // 編集画面を閉じた後も editError は残る。Claude が依頼を断った回は、会話のエラーの項目だけで分かる
          failed:
            error !== null ||
            (editing !== null && editError !== null) ||
            load.project.needsRetry ||
            load.project.timeline.slice(waitedFrom).at(-1)?.kind === 'error',
          asked: load.project.pendingQuestion !== null,
        }
      : null,
  );

  // サーバーが処理している間は、終わるまで取り直す
  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(async () => {
        try {
          const latest = await fetchProject(projectId, controller.signal);
          // 次も取り直す。終われば waiting が変わり、この effect の片付けがタイマーを止める
          poll();
          setProject(latest);
        } catch (cause) {
          if (controller.signal.aborted) return;
          console.error(cause);
          // 一時的な失敗で画面を止めないよう、待ち状態のまま取り直す
          poll();
        }
      }, POLL_INTERVAL_MS);
    };
    poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [waiting, projectId, setProject]);

  // 応答が切れた後にサーバーが失敗すると、待ち状態が消えるだけになるので、戻っていなければそのことを出す
  useEffect(() => {
    if (awaited === null || busy || load.phase !== 'ready' || load.project.restoring !== null)
      return;
    setAwaited(null);
    if (error !== null || wasRestored(awaited)(load.project, awaited.sent)) return;
    setPlace('history');
    setError(undoProblem(awaited, load.project) ?? RESTORE_FAILED);
  }, [awaited, busy, load, error]);

  // LAN に公開するサーバーが起動中なら、公開できるまで（または失敗が分かるまで）取り直す
  const sharing = share?.status === 'starting';
  useEffect(() => {
    if (!sharing) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = () => {
      timer = setTimeout(async () => {
        try {
          const latest = await fetchShare(projectId, controller.signal);
          poll();
          setShare(latest);
        } catch (cause) {
          if (controller.signal.aborted) return;
          console.error(cause);
          poll();
        }
      }, POLL_INTERVAL_MS);
    };
    poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sharing, projectId]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text.length === 0) return;
    const pointed = pickedAt !== null && pointsByOrder(text);
    void (async () => {
      // 受け付けられていたら欄を空にする（残すと同じ文を二重に送りやすい）
      if (await send({ kind: 'text', text, ...(pointed && { baseVersion: pickedAt }) })) {
        setDraft('');
        setPickedAt(null);
      }
      // 別の返答を待っていて断られたときは理由が出ないので、版が変わって文が消えたことを伝える
      else if (pointed && shown.current.publishedVersion !== pickedAt) showProblem(STALE_OBJECT);
    })();
  };

  /** 送る前に画面で断った理由を、チャットに出す */
  const showProblem = (message: string) => {
    setPlace('chat');
    setError(message);
  };

  const onAnswer = (answer: Answer) => {
    // A2UI の記述欄には文字数の上限を付けられないので、送る前に確かめる（API も 2000 文字までしか受け付けない）
    const texts = [answer.text, ...(answer.parts ?? []).map((p) => p.text)];
    if (texts.some((t) => t.length > MAX_TEXT_LENGTH)) {
      showProblem(TEXT_TOO_LONG);
      return;
    }
    void send({ kind: 'answer', ...answer });
  };

  /** ファイルを送る。送れたら true。card は画像・動画・声のカードから送るときの質問（カードの用途で確かめる）。チャット欄からなら null */
  const upload = async (file: File, card: Question | null): Promise<boolean> => {
    const purpose = card === null ? 'background' : cardPurpose(card);
    const rejected = clientUploadError(file, purpose);
    if (rejected !== null) {
      showProblem(rejected);
      return false;
    }
    return run(
      async () => {
        setProject(await uploadImage(projectId, file, card?.id ?? null, purpose));
      },
      card ? answered(card.id) : (latest, sent) => latest.uploads.length > sent.uploads,
    );
  };

  /** 「次に頼めること」の文を入力欄に入れる。続きを打てるよう、カーソルを文の終わりに置く */
  const pickRequest = (text: string, version: number | null) => {
    const composer = composerRef.current as HTMLTextAreaElement;
    flushSync(() => {
      setDraft(text);
      setPicked(text);
      setPickedAt(version);
    });
    composer.focus();
    composer.setSelectionRange(text.length, text.length);
  };

  const restore = (restoring: Restoring) => {
    const { version, baseVersion } = restoring;
    setAwaited({ ...restoring, sent: shown.current });
    void run(
      async () => {
        setProject(await restoreVersion(projectId, version, baseVersion));
      },
      // 書き出している間は、まだ会話に吹き出しが無い
      (latest, sent) => latest.restoring === version || wasRestored(restoring)(latest, sent),
      restoring,
    );
  };

  const openEditor = (target: EditTarget, version: number, config: ArConfig) => {
    setEditing({ target, version, config });
    setEditHidden(false);
    setEditError(null);
  };

  /** 編集画面の「確定」。保存・書き出しと Claude の返答が終わるまで編集画面を隠し、チャットで待つ */
  const confirmEditor = async (target: EditTarget, config: ArConfig, baseVersion: number) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setPlace('chat');
    setError(null);
    setEditError(null);
    setEditHidden(true);
    try {
      setProject(await confirmEdit(projectId, { target, baseVersion, config }));
      setEditing(null);
    } catch (cause) {
      console.error(cause);
      const message = messageOf(cause);
      // 取り直して画面を最新にする（閉じて開き直すと新しい設定から始まる）。
      // 通信が途切れただけで自分の編集がそのまま保存されていたら、閉じてチャットに文言を出す
      const latest = await fetchProject(projectId).catch((refetch: unknown) => {
        console.error(refetch);
        return null;
      });
      if (latest !== null) {
        setProject(latest);
        if (latest.publishedVersion === baseVersion + 1 && sameConfig(latest.config, config)) {
          setEditing(null);
          setError(message);
          return;
        }
      }
      setEditError(message);
      setEditHidden(false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  /** 編集画面から動画・声を足す（Claude には送らない） */
  const addEditorMedia = async (
    file: File,
    kind: UploadedMedia['kind'],
  ): Promise<UploadedMedia> => {
    const added = await addMedia(projectId, file, kind);
    setProject(added.project);
    return added.media;
  };

  /** 編集画面から画像を足す（Claude には送らない） */
  const addEditorImage = async (
    file: File,
    purpose: ImagePurpose,
    light?: boolean,
  ): Promise<UploadedImage> => {
    const added = await addImage(projectId, file, purpose, light);
    setProject(added.project);
    return added.image;
  };

  const onFile = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    // 同じファイルを選び直しても change が起きるよう、選択を空に戻す
    input.value = '';
    if (file !== undefined) void upload(file, null);
  };

  const awaitedQuestion = load.phase === 'ready' ? load.project.pendingQuestion : null;
  const blocked = load.phase !== 'ready' || load.project.blockedReason !== null;
  const canSend = !blocked && !thinking;
  // 編集画面を出している間は、後ろのチャットとプレビューを操作できなくする（Tab でも移らない）
  const editorShown = editing !== null && !editHidden;

  // 欄を閉じて待っていても、戻せなかったことが分かるように開く
  const historyError = place === 'history' ? error : null;
  const wide = useWideScreen();
  const side = useSidePanel<'publish' | 'phone' | 'history' | 'settings'>(!editorShown);
  const showSide = side.show;
  const restorable = load.phase === 'ready' && load.project.versions.length > 1;
  useEffect(() => {
    if (historyError !== null) showSide('history');
    else if (!restorable) showSide((name) => (name === 'history' ? null : name));
  }, [historyError, restorable, showSide]);

  /** 落とした・貼り付けたものの結果はチャットに出るので、たたんでいるチャットを開き、画面を覆う欄は閉じる */
  const revealChat = () => {
    setReveal((count) => count + 1);
    if (!wide) showSide(null);
  };

  const dragging = useFileDrop(canSend && !editorShown, (files, folder) => {
    revealChat();
    const problem = sendProblem(files, folder, awaitedQuestion);
    if (problem !== null) return showProblem(problem);
    const [file] = files as [File];
    void upload(file, sendTarget(file, awaitedQuestion));
  });

  useImagePaste(!blocked && !editorShown, composerRef, (files, folder) => {
    const problem = pasteProblem(files, folder, awaitedQuestion);
    // 待っている間に理由を出すと、待ち終わった後に「失敗した」と読める
    if (problem !== null && !canSend) return;
    revealChat();
    if (problem !== null) return showProblem(problem);
    setPasted(files[0] as File);
    // 前に貼り付けたものを断った理由が、送れる画像の横に残らないようにする
    if (canSend) setError(null);
  });

  const focusComposer = () => {
    ignoreHeldKey();
    composerRef.current?.focus();
  };

  /** 貼り付けた画像を送る。押したボタンは待つ間に押せなくなるので、カーソルはメッセージの欄に移す */
  const sendPasted = async (file: File) => {
    if (inFlight.current) return;
    focusComposer();
    setSendingPasted(file);
    // 送っている間に別の画像を貼り付けていたら、それは残す
    if (await upload(file, sendTarget(file, awaitedQuestion))) {
      setPasted((current) => (current === file ? null : current));
    }
    setSendingPasted(null);
  };

  const cancelPasted = () => {
    setPasted(null);
    focusComposer();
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
  if (load.phase === 'unreadable') {
    return (
      <div className={styles.status}>
        <p>このプロジェクトは読み込めません</p>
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
  // 応答が切れても・開き直しても分かるように、サーバーが何の依頼を処理しているかでも見る
  const restoring = (busy && place === 'history') || project.restoring !== null;
  const locked = thinking || project.blockedReason !== null;
  const { config, publishedVersion } = project;
  // 質問・再送があるときはそちらが先。自分で書いた文は、案を押して消えないよう、案を出さずに守る
  const requests =
    config === null || pending !== null || locked || project.needsRetry ? [] : nextRequests(config);
  const requestsShown = requests.length > 0 && (draft.trim() === '' || draft === picked);
  const undo = undoTarget(project);
  const asked =
    touched?.version === publishedVersion ? objectRequests(config, touched.index) : null;
  // 出せないときに押した物を覚えておくと、出せるようになったときに急に出る
  const touchObject = (detail: unknown) => {
    if (!requestsShown || objectRequests(config, detail) === null) return;
    setTouched({ index: detail as number, version: publishedVersion });
  };
  // 前の作りで書き出した AR は、書き出し直すまで、何が変わるかを出しておく
  const upgrade = project.versions.find((v) => v.version === publishedVersion)?.note;
  return (
    <>
      <div className={styles.page} inert={editorShown}>
        <SplitLayout
          reveal={reveal}
          covered={!wide && side.open !== null}
          panel={
            <SidePanel
              {...side.panel}
              contents={{
                publish: {
                  title: '公開する',
                  body: publishedVersion > 0 && (
                    <PublishPanel
                      projectId={project.id}
                      version={publishedVersion}
                      poster={config === null ? undefined : posterStyle(config)}
                      config={config}
                      updating={thinking}
                    />
                  ),
                },
                phone: {
                  title: 'スマホで開く',
                  body: share !== null && <PhonePanel share={share} />,
                },
                history: {
                  title: '前の内容に戻す',
                  body: (
                    <VersionHistory
                      versions={project.versions}
                      current={publishedVersion}
                      disabled={locked}
                      restoring={restoring && historyError === null}
                      error={historyError}
                      onRestore={(version) => restore({ version })}
                    />
                  ),
                },
                settings: {
                  title: '設定',
                  body: <UsageSummary usage={project.usage} backend={project.backend} />,
                },
              }}
            />
          }
          chat={(collapseButton) => (
            <section className={styles.chat} aria-label="チャット">
              <header className={styles.header}>
                <Link className={styles.back} href="/" aria-label="一覧へ戻る" title="一覧へ戻る">
                  <ArrowLeft size={20} aria-hidden="true" />
                </Link>
                <h1 className={styles.title}>{project.title ?? '無題'}</h1>
                {restorable && (
                  <IconButton
                    icon={History}
                    label="前の内容に戻す"
                    variant="ghost"
                    {...side.trigger('history')}
                  />
                )}
                <IconButton
                  icon={Settings}
                  label="設定"
                  variant="ghost"
                  {...side.trigger('settings')}
                />
                {collapseButton}
              </header>
              <ol ref={timeline} className={styles.timeline} aria-label="会話">
                {project.timeline.map((item, index) => (
                  // 会話は後ろに足すだけで並びは変わらない
                  // biome-ignore lint/suspicious/noArrayIndexKey: 項目に ID が無く、順序が変わらないため
                  <li key={index} className={styles.entry}>
                    {item.kind === 'question' && pending?.id === item.question.id ? (
                      <Speaker published={item.published}>
                        <div className={styles.card}>
                          {pending.image ? (
                            <UploadCard
                              question={pending}
                              disabled={locked}
                              onFile={(file) => void upload(file, pending)}
                              onSkip={() =>
                                void send({
                                  kind: 'answer',
                                  questionId: pending.id,
                                  choices: [SKIP_IMAGE.value],
                                  text: '',
                                })
                              }
                            />
                          ) : (
                            <QuestionCard
                              question={pending}
                              disabled={locked}
                              finishable={canFinish(pending, project.config)}
                              onAnswer={onAnswer}
                            />
                          )}
                        </div>
                      </Speaker>
                    ) : (
                      <TimelineEntry item={item} />
                    )}
                    {(item.kind === 'assistant' || item.kind === 'question') &&
                      item.changes !== undefined && <Changes changes={item.changes} />}
                    {undo?.index === index && (
                      <Button
                        variant="compact"
                        className={styles.undo}
                        disabled={locked}
                        onClick={() =>
                          restore({ version: undo.version, baseVersion: publishedVersion })
                        }
                      >
                        <Undo2 size={16} aria-hidden="true" />
                        この変更を元に戻す
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
              {project.blockedReason !== null && (
                <p className={styles.blocked}>{project.blockedReason}</p>
              )}
              {thinking && (
                <div className={`${styles.speaker} ${styles.thinking}`} role="status">
                  <Mascot expression="thinking" />
                  <div className={styles.waiting}>
                    考えています…
                    <WaitNote />
                  </div>
                </div>
              )}
              {error !== null && place === 'chat' && (
                <p className={styles.error} role="alert">
                  {error}
                </p>
              )}
              {project.needsRetry && (
                <Button
                  variant="outline"
                  className={styles.retry}
                  disabled={locked}
                  onClick={() => void send({ kind: 'retry' })}
                >
                  再送
                </Button>
              )}
              {upgrade !== undefined && (
                <p className={styles.upgrade}>
                  この AR は前の作りです。次に書き出すと、次のように変わります。{upgrade}
                </p>
              )}
              {requestsShown && (
                <NextRequests
                  key={asked === null ? 'next' : touched?.index}
                  requests={asked?.requests ?? requests}
                  onPick={(text) => pickRequest(text, asked === null ? null : publishedVersion)}
                  heading={
                    asked === null
                      ? undefined
                      : {
                          title: asked.title,
                          onClose: () => {
                            setTouched(null);
                            focusComposer();
                          },
                        }
                  }
                />
              )}
              {pasted !== null && (
                <PastedImage
                  file={pasted}
                  sending={pasted === sendingPasted}
                  disabled={locked}
                  onSend={() => void sendPasted(pasted)}
                  onCancel={cancelPasted}
                />
              )}
              <form className={styles.composer} onSubmit={onSubmit}>
                <label className={styles.label} htmlFor="composer">
                  メッセージ
                </label>
                <div className={styles.box}>
                  <textarea
                    ref={composerRef}
                    id="composer"
                    className={styles.input}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="変えたいところを書く"
                    rows={2}
                    maxLength={MAX_TEXT_LENGTH}
                  />
                  <div className={styles.actions}>
                    <input
                      ref={fileRef}
                      className={styles.file}
                      type="file"
                      accept="image/jpeg,image/png"
                      aria-label="添付する画像"
                      onChange={(event) => onFile(event.target)}
                    />
                    <IconButton
                      icon={ImagePlus}
                      label="画像を添付"
                      title="画像を添付（落とすか貼り付けても送れます）"
                      variant="ghost"
                      className={styles.attach}
                      disabled={locked}
                      onClick={() => fileRef.current?.click()}
                    />
                    <IconButton
                      icon={ArrowUp}
                      label="送信"
                      className={styles.send}
                      variant="primary"
                      type="submit"
                      disabled={locked || draft.trim().length === 0}
                    />
                  </div>
                </div>
              </form>
            </section>
          )}
          preview={
            <PreviewPanel
              projectId={project.id}
              version={project.publishedVersion}
              onEdit={
                config !== null
                  ? (target) => openEditor(target, publishedVersion, config)
                  : undefined
              }
              editDisabled={locked}
              onTouchObject={touchObject}
              actions={
                <>
                  {share !== null && (
                    <IconButton
                      icon={Smartphone}
                      label="スマホで開く"
                      className={styles.phone}
                      {...side.trigger('phone')}
                    />
                  )}
                  <Button className={styles.publish} {...side.trigger('publish')}>
                    <Share2 size={18} aria-hidden="true" />
                    公開する
                  </Button>
                </>
              }
            />
          }
        />
      </div>
      {dragging && (
        <div className={styles.drop}>
          <p className={styles.dropText}>{dropText(canSend, editorShown)}</p>
        </div>
      )}
      {editing !== null && (
        <EditorOverlay
          key={editing.target}
          projectId={project.id}
          target={editing.target}
          config={editing.config}
          uploads={project.uploads}
          media={project.media}
          hidden={editHidden}
          error={editError}
          onClose={() => setEditing(null)}
          onConfirm={(config) => void confirmEditor(editing.target, config, editing.version)}
          onUpload={addEditorImage}
          onUploadMedia={addEditorMedia}
        />
      )}
    </>
  );
}
