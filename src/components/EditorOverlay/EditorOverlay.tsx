'use client';

import { Check, Redo2, Undo2, X } from 'lucide-react';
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
import type { Ar360Config } from '../../lib/ar360/config';
import { draftErrors, sameConfig } from '../../lib/ar360/editing';
import { choosesUnusable, settleUi } from '../../lib/ar360/featureUi';
import type { EditTarget } from '../../lib/chat/edit';
import { cutOutImage } from '../../lib/images/cutOutImage';
import type { ImagePurpose, UploadedImage, UploadedMedia } from '../../lib/projects/types';
import {
  canRedo,
  canUndo,
  type EditAction,
  type EditHistory,
  editHistory,
  historyKey,
  type Snapshot,
  startHistory,
} from '../../lib/ui/editHistory';
import { ignoreHeldKey } from '../../lib/ui/heldKey';
import { stopSoundSample } from '../../lib/ui/soundSample';
import { useWideScreen } from '../../lib/useWideScreen';
import { Button } from '../Button/Button';
import { focusSelectedRow } from '../EditorRow/focusSelectedRow';
import { FoldProvider } from '../FoldGroup/FoldGroup';
import { IconButton } from '../IconButton/IconButton';
import { KeepHeight } from '../KeepHeight/KeepHeight';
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
import {
  editSelection,
  isTyping,
  NOTHING,
  type Nudge,
  nudgeKey,
  nudgeSelected,
  type Selection,
  type SelectionEdit,
  selectionKey,
} from './selectionKeys';

export const NARROW_MESSAGE = '編集は幅 768px 以上の画面で使えます';

type Props = {
  projectId: string;
  target: EditTarget;
  /** 編集を始めたときの設定 */
  config: ArConfig;
  uploads: UploadedImage[];
  /** アップロードした動画・声（画像トラッキングの 3D の編集で使う） */
  media: UploadedMedia[];
  /** 確定を送っている間は隠す（編集中の内容は残す） */
  hidden: boolean;
  /** 確定に失敗したときの文言 */
  error: string | null;
  onClose: () => void;
  onConfirm: (config: ArConfig) => void;
  /** light が false なら、LP の画像でも軽くしない */
  onUpload: (file: File, purpose: ImagePurpose, light?: boolean) => Promise<UploadedImage>;
  onUploadMedia: (file: File, kind: UploadedMedia['kind']) => Promise<UploadedMedia>;
};

const TITLES: Record<EditTarget, string> = { lp: 'LP の編集', scene: '3D の編集' };

/** 中央のページ（キャンバス・3D ビュー）。直した後の描き終わりを待つ間は前のページも残っている（SteadyFrame）ので、触れるほうを見る */
const findFrame = (columns: HTMLElement | null) =>
  columns?.querySelector<HTMLIFrameElement>('iframe:not([inert])');

/** 中央のページのいまの中身と、そこにフォーカスがあるか */
function middlePage(columns: HTMLElement | null) {
  const frame = findFrame(columns);
  if (!frame) return null;
  return { frame, srcdoc: frame.srcdoc, focused: document.activeElement === frame };
}

/** 直した後の入れ替えを待つ間のビュー（SteadyFrame）か */
const isWaiting = (target: EventTarget | null) =>
  Boolean((target as Partial<Element> | null)?.closest?.('[data-waiting]'));

/** キーでの操作。中央のページで押したキーは、message にして送り直す */
type Order =
  | { type: 'undo' | 'redo' | SelectionEdit }
  | { nudge: Nudge }
  /** 矢印キーで動かした結果が、3D ビューに届いた */
  | { settled: true };

/** 中央のページから届く、設定を直す知らせ */
const EDITS = ['text', 'items', 'reorder', 'transform', 'move'];

/** 編集画面。左に一覧・中央にキャンバス（LP）か 3D ビュー・右に選んだものの設定 */
export function EditorOverlay({
  projectId,
  target,
  config,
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
  const { revision, renumbered } = history;
  const { block, scene, part } = history.present.selection;
  const [asking, setAsking] = useState(false);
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
  // 作り始めてから保存し終わるまでを、ひと続きに待つ（間で別の部品を選ぶと、入れる欄が変わってしまう）
  const cutOut = useCallback(
    async (file: string, all: boolean) => {
      setWaitingFor('画像の背景を透明にしています…');
      try {
        return await onUpload(await cutOutImage(`/ar/${projectId}/${file}`, all), 'lp', false);
      } finally {
        setWaitingFor(null);
      }
    },
    [onUpload, projectId],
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
  // 確かめている間に元に戻して、捨てるものが無くなった
  if (asking && !changed) setAsking(false);
  const overlay = useRef<HTMLDivElement>(null);
  const columns = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLDivElement>(null);
  const problemList = useRef<HTMLDivElement>(null);
  /**
   * 最後に触った場所。左の一覧か中央（キャンバス・3D ビュー）なら、選んだ物に働くキーを受ける。触ったボタンが消えると
   * フォーカスは body に移り、キャンバスの文字を戻すと外枠に移るので、フォーカスだけでは見分けられない
   */
  const touched = useRef<'list' | 'middle' | 'waiting' | null>(null);
  /** 3D ビュー（グリッド）が知らせてきた、見ている向き。物をドラッグしている間は null */
  const facing = useRef<{ page: Window; turn: number } | null>(null);
  /** 矢印キーの 1 回が、まだ済んでいない（message に並んでいる）か */
  const queued = useRef(false);
  /** 直す前の中央のページ。直して組み直したか・そこにフォーカスがあったかを見る */
  const pageBefore = useRef<ReturnType<typeof middlePage>>(null);
  const keepsFocus = useRef(false);
  /** 組み直す前から出ていて、これから消えるページ */
  const leaving = useRef<Document | null>(null);
  /** 開いて、キーの受け口を付け終えたページ */
  const opened = useRef<Document | null>(null);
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

  const editable = wide && !uploading && !hidden;
  const step = (type: 'undo' | 'redo' | SelectionEdit) => {
    // 続けて押したキーが、描き直す前の画面に届かないようにする
    if (!editable) return;
    pageBefore.current = middlePage(columns.current);
    const focused = list.current?.querySelector<HTMLElement>(
      // 同じ列の「足す部品」の見本も aria-pressed を持つので、行に限る
      '[data-action]:focus, [data-row][aria-pressed="true"]:focus',
    );
    flushSync(() =>
      dispatch(
        type === 'undo' || type === 'redo'
          ? { type }
          : { type: 'edit', edit: (present) => editSelection(type, present) },
      ),
    );
    // 選ぶ行が替わると、行の中のボタンや行そのものが消える。フォーカスを画面の先頭やほかの物に残さず、選んだ行に移す
    if (!focused) return;
    // ここで移したフォーカスは、一覧を触ったことに数えない（キャンバスを触った後の Backspace で部品を消さないため）
    const last = touched.current;
    focusSelectedRow(list.current as HTMLElement, focused.dataset.action ?? '');
    touched.current = last;
  };
  /** 選んだ物を矢印キーで動かす（docs/specs/editor-arrow-keys.md）。動かせる間だけ、中央のページが見ている向きを知らせてくる */
  const nudgePage = () => {
    const page = findFrame(columns.current)?.contentWindow;
    return facing.current?.page === page ? facing.current : null;
  };
  const nudge = (to: Nudge) => {
    queued.current = false;
    const view = nudgePage();
    if (!editable || view === null) return;
    pageBefore.current = middlePage(columns.current);
    // 直前のドラッグの終わり・選び直しがまだ描き直されていなくても、その続きから動かす
    const moved = ({ config, selection }: Snapshot<Selection>) =>
      selection.scene?.kind === 'object'
        ? nudgeSelected(config as Ar360Config, selection.scene.index, to, view.turn)
        : config;
    // 3D ビューへ送るのを、次のキーより先に済ませる
    flushSync(() => dispatch({ type: 'change', config: moved, at: performance.now() }));
  };
  // 中央のページで離した・打った直後のキーは、その知らせ（message）を追い越すことがある。先に送られた知らせの後ろに並べる
  const inOrder = (order: Order, inFrame: boolean) => {
    if (inFrame) line(order);
    else run(order);
  };
  const line = (order: Order) =>
    window.postMessage({ source: 'editor-overlay', ...order }, window.location.origin);
  const run = (order: Order) => {
    if ('settled' in order) queued.current = false;
    else if ('nudge' in order) nudge(order.nudge);
    else step(order.type);
  };
  const onSelectionKey = (event: KeyboardEvent, inFrame: boolean) => {
    const type = selectionKey(event);
    const view = scene?.kind === 'object' ? nudgePage() : null;
    const to = view === null ? null : nudgeKey(event);
    if ((type === null && to === null) || !wide || hidden) return;
    // アップロードを待つ間は、どこを触ってもほかの操作はできない
    if ((touched.current === null && !uploading) || isTyping(event.target)) return;
    // 消せない・複製できないときも、ブラウザのブックマークの画面を開かせない。矢印キーで一覧をスクロールさせない
    event.preventDefault();
    if (uploading || asking) return;
    // 押し続けた分は、前の 1 回が済むまで足さない。描画が重いと message が溜まり、キーを離した後にまとめて動く
    if (to !== null && !(event.repeat && queued.current)) {
      queued.current = true;
      inOrder({ nudge: to }, inFrame);
      // その場で動かしたときも、3D ビューへ送った分の後ろに並べ、届くのを待つ
      if (!inFrame) {
        queued.current = true;
        line({ settled: true });
      }
    }
    // 押し続けた分は、描画より先に message を受け取れるよう、3D ビューに描くのを待たせる
    if (to !== null) view?.page.dispatchEvent(new CustomEvent('nudge', { detail: event.repeat }));
    if (type === null || event.repeat) return;
    // 押した物は選ばれていないので、選んだままの別の物を消さない
    if (type === 'remove' && touched.current === 'waiting') return;
    const inMiddle = type === 'remove' && touched.current === 'middle';
    inOrder({ type: inMiddle ? 'removeInMiddle' : type }, inFrame);
  };
  const onKey = (event: KeyboardEvent, inFrame: boolean) => {
    const type = historyKey(event);
    if (type === null) {
      onSelectionKey(event, inFrame);
      return;
    }
    if (!editable) return;
    // 戻せる分が無くても、入力欄ごとのブラウザの取り消しは働かせない
    event.preventDefault();
    // 空にしたが設定には入っていない数の欄は、まず欄の数を元に戻す（外して入り直すと戻る）
    const field = event.target;
    if (field instanceof HTMLInputElement && field.dataset.discarded !== undefined) {
      field.blur();
      field.focus();
      if (type === 'undo') return;
    }
    inOrder({ type }, inFrame);
  };
  // 中央のページを組み直すと、開くまでの間に押したキーがどこにも届かないので、フォーカスを編集画面に預かる
  // biome-ignore lint/correctness/useExhaustiveDependencies: 直した内容が変わったときにだけ確かめる（値は ref から読む）
  useLayoutEffect(() => {
    const last = pageBefore.current;
    const frame = findFrame(columns.current);
    if (!last || !frame || (frame === last.frame && frame.srcdoc === last.srcdoc)) return;
    leaving.current = frame.contentDocument;
    if (!last.focused) return;
    keepsFocus.current = true;
    (overlay.current as HTMLDivElement).focus();
  }, [draft, revision]);
  // 確定を送っている間は隠れるだけで消えないので、止めるボタンが見えないまま試し聞きが鳴り続ける
  useEffect(() => {
    if (hidden) stopSoundSample();
  }, [hidden]);
  // 受け口は付け直さず、いつも最新の処理を呼ぶ
  const latest = useRef({ onKey, run, revision, renumbered });
  latest.current = { onKey, run, revision, renumbered };
  useEffect(() => {
    const onWindowKey = (event: KeyboardEvent) => latest.current.onKey(event, false);
    const onFrameKey = (event: KeyboardEvent) => latest.current.onKey(event, true);
    const onFrameTouch = () => {
      touched.current = 'middle';
      // 指でなぞるだけでは、この画面の blur にならず、環境音の試し聞きが止まらない
      stopSoundSample();
    };
    // 待つ間のビューを押したフォーカスは、どちらのページにも届かず外枠に移る。いつもの押したときと同じく、ページに移す
    const onMouseDown = (event: MouseEvent) => {
      if (!isWaiting(event.target)) return;
      event.preventDefault();
      const frame = findFrame(columns.current) as HTMLIFrameElement;
      if (frame.contentDocument === opened.current) {
        frame.focus();
        return;
      }
      // まだ開いていないページに移すと、続けて押したキーがどこにも届かない。外枠に預かり、開いたら返す
      keepsFocus.current = true;
      (overlay.current as HTMLDivElement).focus();
    };
    const onTouch = ({ target }: Event) => {
      // 組み直す間に外枠へ預かり、開いたページへ返すフォーカスでは、触った場所を変えない
      if (target === overlay.current || target instanceof HTMLIFrameElement) return;
      const at = target as Node;
      if (isWaiting(target)) {
        touched.current = 'waiting';
        stopSoundSample();
        return;
      }
      // 足す部品を選んでいるときの Backspace で、一覧で選んでいる部品を消さない
      const picking = (target as Partial<Element>).closest?.('[data-picker]');
      const column = columns.current?.contains(at) && !settings.current?.contains(at) && !picking;
      if (!column) touched.current = null;
      else touched.current = list.current?.contains(at) ? 'list' : 'middle';
    };
    // 中央のページ（iframe）の中で押したキーは、この画面には届かない。ページは開いたときと直したときに知らせてくるので、
    // そのたびに受け口を付ける（同じページに何度付けても 1 つ）。load は画像の読み込みまで待つので使わない
    const onMessage = ({ source, origin, data }: MessageEvent) => {
      if (source === null || origin !== window.location.origin) return;
      const frame = findFrame(columns.current);
      if (source === window && data?.source === 'editor-overlay') {
        latest.current.run(data);
        return;
      }
      if (source !== frame?.contentWindow) return;
      if (data?.type === 'facing') {
        facing.current = data.turn === null ? null : { page: source as Window, turn: data.turn };
      }
      (source as Window).addEventListener('keydown', onFrameKey, true);
      (source as Window).addEventListener('pointerdown', onFrameTouch, true);
      // 預かったフォーカスを、開いたページに返す（W・E・R や見回しのキーを続けて使えるように）
      if (data?.type !== 'opened') return;
      // 続けて組み直したとき、消えるページの知らせが後から届くことがある。まだ次のページが開いていないので返さない
      if (frame.contentDocument === leaving.current) return;
      opened.current = frame.contentDocument;
      if (!keepsFocus.current) return;
      keepsFocus.current = false;
      if (document.activeElement === overlay.current) frame.focus();
    };
    window.addEventListener('keydown', onWindowKey, true);
    window.addEventListener('pointerdown', onTouch, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('focusin', onTouch, true);
    // 戻す前のページで打った文字・離した物の知らせが後から届いても、戻した内容を上書きさせない。
    // 中央の部品（LpCanvas など）の受け口より先に届くよう、capture で聞く
    const onEarlyMessage = (event: MessageEvent) => {
      const { type, revision: seen } = event.data ?? {};
      const { revision, renumbered } = latest.current;
      if (seen < revision && EDITS.includes(type)) event.stopImmediatePropagation();
      // キーで消した後は番号がずれるので、前のページで押した番号は別の物を指すことがある。
      // いま選んでいる物も押した物ではないので、続けて押したキーが働かないよう選択を外す
      if (seen < renumbered && type === 'select') {
        event.stopImmediatePropagation();
        dispatch({ type: 'select', selection: NOTHING });
      }
    };
    window.addEventListener('message', onEarlyMessage, true);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onWindowKey, true);
      window.removeEventListener('pointerdown', onTouch, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('focusin', onTouch, true);
      window.removeEventListener('message', onEarlyMessage, true);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  // 3D の編集は種類ごとに画面が違う（画像トラッキングは机の上の部品。R15）。種類は編集の中で変わらない
  const scene360 =
    target === 'scene' && !isImageTracking(draft) && !isImageTracking(original)
      ? { draft, original }
      : null;
  const change360 = (next: Ar360Config, separate = false) => {
    const steps = [...history.past, history.present].map(({ config }) => config as Ar360Config);
    change(settleUi(steps, next), separate || choosesUnusable(draft as Ar360Config, next));
  };
  const sceneIt = target === 'scene' && isImageTracking(draft) ? draft : null;

  const current: ProblemSelection =
    target === 'lp' ? { block } : sceneIt === null ? { scene } : { part };

  const close = () => {
    if (changed) setAsking(true);
    else onClose();
  };

  return (
    <FoldProvider>
      <div
        ref={overlay}
        className={styles.overlay}
        hidden={hidden}
        role="dialog"
        aria-label={TITLES[target]}
        tabIndex={-1}
      >
        <header className={styles.header}>
          <IconButton
            icon={X}
            label="閉じる"
            variant="ghost"
            className={styles.tool}
            disabled={uploading}
            onClick={close}
          />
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
                <div className={styles.history}>
                  <IconButton
                    icon={Undo2}
                    label="元に戻す"
                    title="元に戻す（Ctrl+Z / ⌘Z）"
                    variant="ghost"
                    className={styles.tool}
                    disabled={!editable || !canUndo(history)}
                    onClick={() => step('undo')}
                  />
                  <IconButton
                    icon={Redo2}
                    label="やり直す"
                    title="やり直す（Ctrl+Shift+Z / ⌘⇧Z）"
                    variant="ghost"
                    className={styles.tool}
                    disabled={!editable || !canRedo(history)}
                    onClick={() => step('redo')}
                  />
                </div>
              </>
            )}
            {wide && (
              <Button
                className={styles.confirmButton}
                disabled={uploading || !changed || errors.length > 0}
                onClick={() => onConfirm(draft)}
              >
                <Check size={18} aria-hidden="true" />
                確定
              </Button>
            )}
          </div>
        </header>
        {asking && (
          <div
            className={styles.confirm}
            role="alertdialog"
            aria-label="編集した内容を捨てますか？"
          >
            <p className={styles.confirmText}>編集した内容を捨てますか？</p>
            <Button onClick={onClose}>捨てる</Button>
            <Button variant="soft" onClick={() => setAsking(false)}>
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
                {waitingFor}
              </p>
            )}
            <div ref={columns} className={styles.columns} inert={uploading}>
              <div ref={list} className={styles.side}>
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
              <div ref={settings} className={`${styles.side} ${styles.settings}`}>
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
                    onCutOut={cutOut}
                  />
                ) : scene360 === null ? (
                  <LpInspector
                    projectId={projectId}
                    config={draft}
                    uploads={uploads}
                    errors={errors}
                    selected={block}
                    onChange={change}
                    onUpload={upload}
                    onCutOut={cutOut}
                  />
                ) : (
                  <SceneInspector
                    projectId={projectId}
                    config={scene360.draft}
                    uploads={uploads}
                    errors={errors}
                    originalBackground={scene360.original.background}
                    selection={scene}
                    onChange={change360}
                    onUpload={upload}
                  />
                )}
                <KeepHeight resetKey={JSON.stringify(current)}>
                  {problems.length === 0 ? null : (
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
                </KeepHeight>
              </div>
            </div>
          </div>
        ) : (
          <p className={styles.narrow}>{NARROW_MESSAGE}</p>
        )}
      </div>
    </FoldProvider>
  );
}
