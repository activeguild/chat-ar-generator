'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { type ArConfig, isImageTracking } from '../../lib/ar/config';
import { draftErrors, sameConfig } from '../../lib/ar360/editing';
import type { EditTarget } from '../../lib/chat/edit';
import type { ImagePurpose, UploadedImage, UploadedMedia } from '../../lib/projects/types';
import { clearEditDraft, loadEditDraft, saveEditDraft } from '../../lib/ui/editDraft';
import {
  canRedo,
  canUndo,
  type EditAction,
  type EditHistory,
  editHistory,
  historyKey,
  startHistory,
} from '../../lib/ui/editHistory';
import { useWideScreen } from '../../lib/useWideScreen';
import { Button } from '../Button/Button';
import { LpCanvas } from '../LpCanvas/LpCanvas';
import { LpInspector } from '../LpInspector/LpInspector';
import { LpLayers } from '../LpLayers/LpLayers';
import { PartsHierarchy, type PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { PartsInspector } from '../PartsInspector/PartsInspector';
import { PartsView } from '../PartsView/PartsView';
import { SceneHierarchy, type SceneSelection } from '../SceneHierarchy/SceneHierarchy';
import { SceneInspector } from '../SceneInspector/SceneInspector';
import { SceneView } from '../SceneView/SceneView';
import { draftProblems, nextProblem, type ProblemSelection } from './draftProblems';
import styles from './EditorOverlay.module.scss';

export const NARROW_MESSAGE = '編集は幅 768px 以上の画面で使えます';

type Props = {
  projectId: string;
  target: EditTarget;
  /** 編集を始めたときの設定と、その版 */
  config: ArConfig;
  version: number;
  uploads: UploadedImage[];
  /** アップロードした動画・声（画像トラッキングの 3D の編集で使う） */
  media: UploadedMedia[];
  /** 確定を送っている間は隠す（編集中の内容は残す） */
  hidden: boolean;
  /** 確定に失敗したときの文言 */
  error: string | null;
  onClose: () => void;
  onConfirm: (config: ArConfig) => void;
  onUpload: (file: File, purpose: ImagePurpose) => Promise<UploadedImage>;
  onUploadMedia: (file: File, kind: UploadedMedia['kind']) => Promise<UploadedMedia>;
};

/** 選んでいるもの。編集画面ごとに 1 つだけを使う */
type Selection = {
  block: number | null;
  scene: SceneSelection | null;
  part: PartsSelection | null;
};
const NOTHING: Selection = { block: null, scene: null, part: null };

const TITLES: Record<EditTarget, string> = { lp: 'LP の編集', scene: '3D の編集' };

/** 中央のページ（キャンバス・3D ビュー）のいまの中身と、そこにフォーカスがあるか */
function middlePage(columns: HTMLElement | null) {
  const frame = columns?.querySelector('iframe');
  if (!frame) return null;
  return { frame, srcdoc: frame.srcdoc, focused: document.activeElement === frame };
}

/** 中央のページから届く、設定を直す知らせ */
const EDITS = ['text', 'items', 'reorder', 'transform', 'move'];

/** いま押しているキーの続き（キーリピート）を、次に押し直すまで働かせない */
function ignoreHeldKey() {
  const onKey = (event: KeyboardEvent) => {
    if (event.repeat) event.preventDefault();
    else window.removeEventListener('keydown', onKey, true);
  };
  window.addEventListener('keydown', onKey, true);
}

const storage = () => window.localStorage;

const formatSavedAt = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

/** 編集画面。左に一覧・中央にキャンバス（LP）か 3D ビュー・右に選んだものの設定 */
export function EditorOverlay({
  projectId,
  target,
  config,
  version,
  uploads,
  media,
  hidden,
  error,
  onClose,
  onConfirm,
  onUpload,
  onUploadMedia,
}: Props) {
  const wide = useWideScreen();
  const [original] = useState(config);
  const [history, dispatch] = useReducer(
    editHistory as (h: EditHistory<Selection>, a: EditAction<Selection>) => EditHistory<Selection>,
    null,
    () => startHistory(config, NOTHING),
  );
  const draft = history.present.config;
  const { revision } = history;
  const { block, scene, part } = history.present.selection;
  const [asking, setAsking] = useState(false);
  // 前に確定しないまま離れた編集（docs/specs/editor-resume.md）。続きから始めるか捨てるかを選ぶまで持つ
  const [unfinished, setUnfinished] = useState(() =>
    loadEditDraft(storage, { projectId, target, version }, config),
  );
  // アップロードを待つ間は編集させない（終わったときに、押した欄へ確実に入れるため。決定 91）
  // 待っている間に出す文（画像か、動画・声か）。待っていなければ null
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const uploading = waitingFor !== null;
  const upload = useCallback(
    async (file: File, purpose: ImagePurpose) => {
      setWaitingFor('画像をアップロードしています…');
      try {
        return await onUpload(file, purpose);
      } finally {
        setWaitingFor(null);
      }
    },
    [onUpload],
  );
  const uploadMedia = useCallback(
    async (file: File, kind: UploadedMedia['kind']) => {
      setWaitingFor(
        kind === 'video' ? '動画をアップロードしています…' : '声をアップロードしています…',
      );
      try {
        return await onUploadMedia(file, kind);
      } finally {
        setWaitingFor(null);
      }
    },
    [onUploadMedia],
  );

  const errors = useMemo(() => draftErrors(draft, uploads, media), [draft, uploads, media]);
  const problems = useMemo(() => draftProblems(target, draft, errors), [target, draft, errors]);
  const changed = !sameConfig(draft, original);
  // 途中でページを離れても続きから編集できるよう、直すたびに残す。選ぶ前に書くと、残っていた分を消してしまう
  useEffect(() => {
    if (unfinished !== null) return;
    const place = { projectId, target, version };
    if (changed)
      saveEditDraft(storage, place, { config: draft, savedAt: new Date().toISOString() });
    else clearEditDraft(storage, place);
  }, [unfinished, changed, draft, projectId, target, version]);
  // 確かめている間に元に戻して、捨てるものが無くなった
  if (asking && !changed) setAsking(false);
  const overlay = useRef<HTMLDivElement>(null);
  const columns = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLDivElement>(null);
  const problemList = useRef<HTMLDivElement>(null);
  /** 直す前の中央のページ。直して組み直したか・そこにフォーカスがあったかを見る */
  const pageBefore = useRef<ReturnType<typeof middlePage>>(null);
  const keepsFocus = useRef(false);
  /** 組み直す前から出ていて、これから消えるページ */
  const leaving = useRef<Document | null>(null);
  // キャンバス・3D ビューは、渡した関数が変わるたびにメッセージの受け口を付け直すので、同じ関数を渡す
  const change = useCallback((next: ArConfig, separate = false) => {
    pageBefore.current = middlePage(columns.current);
    dispatch({ type: 'change', config: next, at: performance.now(), separate });
  }, []);
  const select = useCallback(
    (selected: Partial<Selection>) =>
      dispatch({ type: 'select', selection: { ...NOTHING, ...selected } }),
    [],
  );
  const setBlock = useCallback((next: number | null) => select({ block: next }), [select]);
  const setScene = useCallback((next: SceneSelection | null) => select({ scene: next }), [select]);
  const setPart = useCallback((next: PartsSelection | null) => select({ part: next }), [select]);

  /** 直す所を開き、誤りのあるいちばん上の欄（無ければ理由の一覧）に移る */
  const openProblem = (selection: ProblemSelection | null) => {
    // 開いた設定の欄にすぐ移れるよう、先に描き直す
    if (selection !== null) flushSync(() => select(selection));
    // ボタンを押した Enter の続きが、移った先の欄に改行を入れないようにする
    ignoreHeldKey();
    const field = settings.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (selection === null ? problemList.current : (field ?? problemList.current))?.focus();
  };

  const answerUnfinished = (resumed: ArConfig | null) => {
    // 1 回分として積み、「元に戻す」で確定済みの設定に戻せるようにする
    if (resumed !== null) change(resumed, true);
    setUnfinished(null);
    // 押したボタンは消えるので、フォーカスを編集画面に預かる
    (overlay.current as HTMLDivElement).focus();
  };

  const editable = wide && !uploading && !hidden && unfinished === null;
  const step = (type: 'undo' | 'redo') => {
    // 続けて押したキーが、描き直す前の画面に届かないようにする
    if (!editable) return;
    pageBefore.current = middlePage(columns.current);
    flushSync(() => dispatch({ type }));
  };
  const onKey = (event: KeyboardEvent, inFrame: boolean) => {
    const type = historyKey(event);
    if (type === null || !editable) return;
    // 戻せる分が無くても、入力欄ごとのブラウザの取り消しは働かせない
    event.preventDefault();
    // 空にしたが設定には入っていない数の欄は、まず欄の数を元に戻す（外して入り直すと戻る）
    const field = event.target;
    if (field instanceof HTMLInputElement && field.dataset.discarded !== undefined) {
      field.blur();
      field.focus();
      if (type === 'undo') return;
    }
    if (!inFrame) {
      step(type);
      return;
    }
    // 中央のページで離した・打った直後のキーは、その知らせ（message）を追い越すことがある。先に送られた知らせの後ろに並べる。
    window.postMessage({ source: 'editor-overlay', type }, window.location.origin);
  };
  // 中央のページを組み直すと、開くまでの間に押したキーがどこにも届かないので、フォーカスを編集画面に預かる
  // biome-ignore lint/correctness/useExhaustiveDependencies: 直した内容が変わったときにだけ確かめる（値は ref から読む）
  useLayoutEffect(() => {
    const last = pageBefore.current;
    const frame = columns.current?.querySelector('iframe');
    if (!last || !frame || (frame === last.frame && frame.srcdoc === last.srcdoc)) return;
    leaving.current = frame.contentDocument;
    if (!last.focused) return;
    keepsFocus.current = true;
    (overlay.current as HTMLDivElement).focus();
  }, [draft, revision]);
  // 受け口は付け直さず、いつも最新の処理を呼ぶ
  const latest = useRef({ onKey, step, revision });
  latest.current = { onKey, step, revision };
  useEffect(() => {
    const onWindowKey = (event: KeyboardEvent) => latest.current.onKey(event, false);
    const onFrameKey = (event: KeyboardEvent) => latest.current.onKey(event, true);
    // 中央のページ（iframe）の中で押したキーは、この画面には届かない。ページは開いたときと直したときに知らせてくるので、
    // そのたびに受け口を付ける（同じページに何度付けても 1 つ）。load は画像の読み込みまで待つので使わない
    const onMessage = ({ source, origin, data }: MessageEvent) => {
      if (source === null || origin !== window.location.origin) return;
      const frame = columns.current?.querySelector('iframe');
      if (source === window && data?.source === 'editor-overlay') {
        latest.current.step(data.type);
        return;
      }
      if (source !== frame?.contentWindow) return;
      (source as Window).addEventListener('keydown', onFrameKey, true);
      // 預かったフォーカスを、開いたページに返す（W・E・R や見回しのキーを続けて使えるように）
      if (data?.type !== 'opened' || !keepsFocus.current) return;
      // 続けて組み直したとき、消えるページの知らせが後から届くことがある。まだ次のページが開いていないので返さない
      if (frame.contentDocument === leaving.current) return;
      keepsFocus.current = false;
      if (document.activeElement === overlay.current) frame.focus();
    };
    window.addEventListener('keydown', onWindowKey, true);
    // 戻す前のページで打った文字・離した物の知らせが後から届いても、戻した内容を上書きさせない。
    // 中央の部品（LpCanvas など）の受け口より先に届くよう、capture で聞く
    const onEarlyMessage = (event: MessageEvent) => {
      const { type, revision: seen } = event.data ?? {};
      if (seen < latest.current.revision && EDITS.includes(type)) event.stopImmediatePropagation();
    };
    window.addEventListener('message', onEarlyMessage, true);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onWindowKey, true);
      window.removeEventListener('message', onEarlyMessage, true);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  // 3D の編集は種類ごとに画面が違う（画像トラッキングは机の上の部品。R15）。種類は編集の中で変わらない
  const scene360 =
    target === 'scene' && !isImageTracking(draft) && !isImageTracking(original)
      ? { draft, original }
      : null;
  const sceneIt = target === 'scene' && isImageTracking(draft) ? draft : null;

  const current: ProblemSelection =
    target === 'lp' ? { block } : sceneIt === null ? { scene } : { part };

  const close = () => {
    if (changed) setAsking(true);
    else onClose();
  };

  const discard = () => {
    clearEditDraft(storage, { projectId, target, version });
    onClose();
  };

  return (
    <div
      ref={overlay}
      className={styles.overlay}
      hidden={hidden}
      role="dialog"
      aria-label={TITLES[target]}
      tabIndex={-1}
    >
      <header className={styles.header}>
        <h2 className={styles.title}>{TITLES[target]}</h2>
        <div className={styles.actions}>
          {wide && (
            <>
              {problems.length > 0 && (
                <Button
                  variant="outline"
                  className={styles.openProblem}
                  disabled={!editable}
                  onClick={() => openProblem(nextProblem(problems, current))}
                >
                  直す所を開く（{problems.length}）
                </Button>
              )}
              <Button
                variant="secondary"
                title="元に戻す（Ctrl+Z / ⌘Z）"
                disabled={!editable || !canUndo(history)}
                onClick={() => step('undo')}
              >
                元に戻す
              </Button>
              <Button
                variant="secondary"
                title="やり直す（Ctrl+Shift+Z / ⌘⇧Z）"
                disabled={!editable || !canRedo(history)}
                onClick={() => step('redo')}
              >
                やり直す
              </Button>
            </>
          )}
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
          <Button onClick={discard}>捨てる</Button>
          <Button variant="secondary" onClick={() => setAsking(false)}>
            編集を続ける
          </Button>
        </div>
      )}
      {wide && unfinished !== null && (
        <div className={styles.confirm} role="alertdialog" aria-label="確定していない編集">
          <p className={styles.confirmText}>
            確定していない編集が残っています（{formatSavedAt(unfinished.savedAt)}
            ）。続きから編集しますか？
          </p>
          <Button onClick={() => answerUnfinished(unfinished.config)}>続きから編集</Button>
          <Button variant="secondary" onClick={() => answerUnfinished(null)}>
            捨てる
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
              {waitingFor}
            </p>
          )}
          <div ref={columns} className={styles.columns} inert={uploading || unfinished !== null}>
            <div className={styles.side}>
              {sceneIt !== null ? (
                <PartsHierarchy
                  config={sceneIt}
                  uploads={uploads}
                  media={media}
                  selection={part}
                  onSelect={setPart}
                  onChange={change}
                />
              ) : scene360 === null ? (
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
            {sceneIt !== null ? (
              <PartsView
                projectId={projectId}
                config={sceneIt}
                revision={revision}
                selection={part}
                onSelect={setPart}
                onChange={change}
              />
            ) : scene360 === null ? (
              <LpCanvas
                projectId={projectId}
                config={draft}
                revision={revision}
                selected={block}
                onSelect={setBlock}
                onChange={change}
              />
            ) : (
              <SceneView
                projectId={projectId}
                config={scene360.draft}
                revision={revision}
                selection={scene}
                onSelect={setScene}
                onChange={change}
              />
            )}
            <div ref={settings} className={styles.side}>
              {sceneIt !== null ? (
                <PartsInspector
                  config={sceneIt}
                  uploads={uploads}
                  media={media}
                  errors={errors}
                  selection={part}
                  onChange={change}
                  onUpload={upload}
                  onUploadMedia={uploadMedia}
                />
              ) : scene360 === null ? (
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
              {problems.length > 0 && (
                <div ref={problemList} className={styles.errors} tabIndex={-1}>
                  <p className={styles.errorsTitle}>確定する前に直してください</p>
                  <ul className={styles.errorList}>
                    {problems.map(({ name, reasons, selection }) => (
                      <li key={`${name}: ${reasons[0]}`}>
                        {selection !== null && (
                          <button
                            type="button"
                            className={styles.errorPlace}
                            // 左の一覧の同じ名前のボタンと、読み上げで区別できるようにする
                            aria-label={`${name} を開く`}
                            onClick={() => openProblem(selection)}
                          >
                            {name}
                          </button>
                        )}
                        {reasons.join(' / ')}
                      </li>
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
