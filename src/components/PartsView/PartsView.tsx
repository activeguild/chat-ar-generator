import { type LucideIcon, Move, Play, Rotate3d, Scaling } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { GizmoMode } from '../../lib/ar360/sceneEditorPage';
import type { ImageTrackingConfig } from '../../lib/imageTracking/config';
import { applyTransform, previewImageTracking } from '../../lib/imageTracking/editing';
import { type PartsEditor, renderImageTrackingPage } from '../../lib/imageTracking/page';
import type { PartsSelection } from '../PartsHierarchy/PartsHierarchy';
import { SteadyFrame } from '../SteadyFrame/SteadyFrame';
import { SwitchGroup } from '../SwitchGroup/SwitchGroup';
import styles from './PartsView.module.scss';

type Props = {
  projectId: string;
  config: ImageTrackingConfig;
  /** 元に戻す・やり直すをした回数 */
  revision: number;
  selection: PartsSelection | null;
  onSelect: (selection: PartsSelection | null) => void;
  onChange: (config: ImageTrackingConfig) => void;
};

type Orbit = NonNullable<PartsEditor['orbit']>;

const MODES: { value: GizmoMode; label: string; title: string; Icon: LucideIcon }[] = [
  { value: 'translate', label: '移動', title: '移動（W）', Icon: Move },
  { value: 'rotate', label: '傾き', title: '傾き（E）', Icon: Rotate3d },
  { value: 'scale', label: '大きさ', title: '大きさ（R）', Icon: Scaling },
];

// runtime/image-tracking-editor.js の KEYS と同じ
const KEYS: Partial<Record<string, GizmoMode>> = { w: 'translate', e: 'rotate', r: 'scale' };

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const numbers = <K extends string>(data: Record<string, unknown>, keys: readonly K[]) =>
  keys.every((k) => isNumber(data[k])) ? (data as Record<K, number>) : null;

/**
 * 画像トラッキングの 3D の編集画面の中央（R15・R19）。プレビューと同じ「机に置いたかざす画像」のページを、
 * 部品を選んで動かせる指定つきで出す。設定が変わったら組み直し、選択と操作の種類はページに送る
 */
export function PartsView({ projectId, config, revision, selection, onSelect, onChange }: Props) {
  const [mode, setMode] = useState<GizmoMode>('translate');
  // 「再生」を押したときの設定。設定が変わったら、止めて出すページに戻る
  const [replay, setReplay] = useState<{ shown: string; count: number } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const selected = selection?.kind === 'part' ? selection.index : null;
  // 組み直すページは、組み直す時点の選択・操作・視点から始める（選択・操作だけでは組み直さない）
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const orbitRef = useRef<Orbit | null>(null);

  // 打つたびに組み直さないよう、見せる設定の中身が変わったときだけ組み直す
  const shownJson = JSON.stringify(previewImageTracking(config));
  // 直したら再生を終える（残すと、元に戻して同じ設定になったときにひとりでに流れる）
  const shownKey = `${revision}:${shownJson}`;
  if (replay !== null && replay.shown !== shownKey) setReplay(null);
  const playing = replay !== null;
  const doc = useMemo(
    () =>
      renderImageTrackingPage(JSON.parse(shownJson) as ImageTrackingConfig, {
        base: `/ar/${projectId}/`,
        mode: 'parts',
        selected: selectedRef.current,
        gizmo: modeRef.current,
        orbit: orbitRef.current,
        still: !playing,
        revision,
      }),
    [shownJson, revision, playing, projectId],
  );

  const postState = useCallback(() => {
    frame.current?.contentWindow?.postMessage(
      {
        source: 'image-tracking-editor-host',
        type: 'state',
        selected: selectedRef.current,
        mode: modeRef.current,
      },
      window.location.origin,
    );
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 選択・操作が変わったときにページへ送る（値は ref から読む）
  useEffect(postState, [postState, selected, mode]);

  // 組み直したページがキーを受けるのは、準備ができて（ready）から。前の見た目が残っていて操作できるように見えるので、
  // それまでに押した W・E・R をここで受け、準備ができたら種類を送る
  const loading = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: ページを組み直すたびに待ち直す
  useLayoutEffect(() => {
    loading.current = true;
  }, [doc]);
  const onEarlyKey = useCallback((event: KeyboardEvent) => {
    if (!loading.current || event.metaKey || event.ctrlKey || event.altKey) return;
    // 編集画面の外枠に預かっているフォーカス（EditorOverlay）か、ページの中のキーだけ。一覧や設定の欄のキーは受けない
    const view = frame.current;
    const at = event.target as Node;
    if (at.ownerDocument === view?.ownerDocument && !at.contains(view)) return;
    const next = KEYS[event.key.toLowerCase()];
    if (next !== undefined) setMode(next);
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onEarlyKey);
    return () => window.removeEventListener('keydown', onEarlyKey);
  }, [onEarlyKey]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (data?.type === 'opened') (event.source as Window).addEventListener('keydown', onEarlyKey);
      if (data?.source !== 'image-tracking-editor') return;
      const count = config.parts.length;
      if (data.type === 'ready') {
        loading.current = false;
        postState();
      } else if (data.type === 'select') {
        if (data.index === null) onSelect(null);
        else if (isIndex(data.index, count)) onSelect({ kind: 'part', index: data.index });
      } else if (data.type === 'mode') {
        if (MODES.some((m) => m.value === data.mode)) setMode(data.mode as GizmoMode);
      } else if (data.type === 'orbit') {
        const { distance } = data;
        const turn = numbers(data, ['azimuth', 'elevation'] as const);
        if (turn !== null && (distance === null || isNumber(distance))) {
          orbitRef.current = { azimuth: turn.azimuth, elevation: turn.elevation, distance };
        }
      } else if (data.type === 'transform') {
        const t = numbers(data, ['x', 'y', 'z', 'size', 'tilt'] as const);
        if (!isIndex(data.index, count) || t === null) return;
        const next = applyTransform(config, data.index, t);
        if (next !== config) onChange(next);
        onSelect({ kind: 'part', index: data.index });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [config, onChange, onSelect, postState, onEarlyKey]);

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <SwitchGroup label="操作" options={MODES} value={mode} onChange={setMode} iconOnly />
        <button
          type="button"
          className={styles.play}
          title="画像を見つけたときからの登場を流す"
          onClick={() => setReplay({ shown: shownKey, count: (replay?.count ?? 0) + 1 })}
        >
          <Play size={16} aria-hidden="true" />
          再生
        </button>
      </div>
      {/* 再生を押すたびに開き直して、同じ設定でも登場を頭から流す */}
      <SteadyFrame title="3D ビュー" doc={doc} replay={replay?.count ?? null} frameRef={frame} />
    </div>
  );
}
