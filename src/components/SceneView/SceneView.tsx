import { Eye, Grid3x3, type LucideIcon, Move, Rotate3d, Scaling } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ar360Config } from '../../lib/ar360/config';
import {
  moveObject,
  normalizeAngle,
  objectPosition,
  placeObjectAt,
  previewConfig,
  transformObject,
} from '../../lib/ar360/editing';
import { renderAr360Page } from '../../lib/ar360/page';
import {
  type GizmoMode,
  renderSceneEditorPage,
  sceneEditorState,
} from '../../lib/ar360/sceneEditorPage';
import type { SceneSelection } from '../SceneHierarchy/SceneHierarchy';
import { SteadyFrame } from '../SteadyFrame/SteadyFrame';
import { SwitchGroup } from '../SwitchGroup/SwitchGroup';
import styles from './SceneView.module.scss';

type Props = {
  projectId: string;
  config: Ar360Config;
  /** 元に戻す・やり直すをした回数 */
  revision: number;
  selection: SceneSelection | null;
  onSelect: (selection: SceneSelection | null) => void;
  onChange: (config: Ar360Config) => void;
};

type View = 'grid' | 'experience';

const MODES: { value: GizmoMode; label: string; title: string; Icon: LucideIcon }[] = [
  {
    value: 'translate',
    label: '移動',
    title: '移動（W）。矢印キーで少しずつ動かせます（Shift＋↑↓ で高さ）',
    Icon: Move,
  },
  { value: 'rotate', label: '向き', title: '向き（E）', Icon: Rotate3d },
  { value: 'scale', label: '大きさ', title: '大きさ（R）', Icon: Scaling },
];

const VIEWS: { value: View; label: string; Icon: LucideIcon }[] = [
  { value: 'grid', label: 'グリッド', Icon: Grid3x3 },
  { value: 'experience', label: '体験の視点', Icon: Eye },
];

const isIndex = (value: unknown, length: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < length;
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isVector = (value: unknown): value is { x: number; y: number; z: number } => {
  const v = value as Record<string, unknown> | null;
  return typeof v === 'object' && v !== null && isNumber(v.x) && isNumber(v.y) && isNumber(v.z);
};

/**
 * 3D の編集画面の中央。床のグリッドを外から見る 3D ビュー（既定）と、
 * 体験する人の視点（中心から見回す、生成ページと同じ見た目）を切り替える
 */
export function SceneView({ projectId, config, revision, selection, onSelect, onChange }: Props) {
  const [view, setView] = useState<View>('grid');
  const [mode, setMode] = useState<GizmoMode>('translate');
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const selected = selection?.kind === 'object' ? selection.index : null;
  // 周囲の演出の色を打っている途中（#FF など）は、その色を外して見せる（three.js が色の警告を出すため）
  const preview = previewConfig(config);
  const state = sceneEditorState(preview, selected, mode, revision);
  // グリッドのページは開いたときに 1 度だけ組み、以後は状態を送って描き直させる（視点を保つ）
  const [gridDoc] = useState(() => renderSceneEditorPage(state));
  // 体験の視点は、切り替えたとき・設定が変わったときに組み直す。
  // 選択だけが変わったときは組み直さない（そのページで押して選んだ直後にドラッグが途切れるため）
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  // 体験の視点で見回していた向き（組み直したページでも同じ向きから見る）
  const lookRef = useRef<{ yaw: number; pitch: number } | null>(null);
  // 打つたびに組み直さないよう、見せる設定の中身が変わったときだけ組み直す
  const shownJson = JSON.stringify(preview);
  const shown = useMemo(() => JSON.parse(shownJson) as Ar360Config, [shownJson]);
  const experienceDoc = useMemo(
    () =>
      view === 'experience'
        ? renderAr360Page(shown, {
            base: `/ar/${projectId}/`,
            mode: 'scene',
            view: lookRef.current,
            selected: selectedRef.current,
            revision,
          })
        : '',
    [view, shown, revision, projectId],
  );

  const stateJson = JSON.stringify(state);
  useEffect(() => {
    if (view !== 'grid' || !ready) return;
    // postMessage で並べると、描画が重い端末では後回しになり、矢印キーを押し続けている間、物が止まって見える
    frame.current?.contentWindow?.dispatchEvent(
      new MessageEvent('message', {
        data: { source: 'ar360-editor-host', type: 'state', state: JSON.parse(stateJson) },
        origin: window.location.origin,
        source: window,
      }),
    );
  }, [view, ready, stateJson]);

  // 3D を押して選んだもの
  const pickedRef = useRef<SceneSelection | null>(null);
  // 体験の視点のページに、選んだ物を知らせる（光らせて、画面の外ならそちらを向く。editor-look-at-selected.md）
  const postSelected = useCallback((selection: SceneSelection | null) => {
    // 3D を押して選んだ物は、画面の端に見えていても、そちらへ向けない（指の下から逃げるため）。
    // 光らせ方は揃え直す（その前に一覧で選んだ知らせが、押した後に届くことがある）
    const turn = selection !== pickedRef.current;
    const index = selection?.kind === 'object' ? selection.index : null;
    frame.current?.contentWindow?.postMessage(
      { source: 'ar360-editor-host', type: 'select', index, turn },
      window.location.origin,
    );
  }, []);
  // 前に描画したときのページと選択
  const before = useRef({ doc: experienceDoc, selection });
  useEffect(() => {
    const { doc, selection: last } = before.current;
    before.current = { doc: experienceDoc, selection };
    // 組み直したページには、選択を入れてある。入れ替わる前のページに送ると、番号のずれた別の物を向く
    if (view !== 'experience' || doc !== experienceDoc) return;
    // selection は選ぶ操作のたびに新しい値になるので、同じ物を選び直したときも送る（見回した後に、もう一度そちらを向けるように）
    if (last?.kind !== 'object' && selection?.kind !== 'object') return;
    postSelected(selection);
  }, [view, experienceDoc, selection, postSelected]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (data?.source !== 'ar360-editor') return;
      const count = config.objects.length;
      if (data.type === 'ready') {
        setReady(true);
        // 読み込んでいる間に選び直した分は、ページに届いていない
        if (view === 'experience') postSelected(selection);
      } else if (data.type === 'select') {
        if (data.index === null) onSelect(null);
        else if (isIndex(data.index, count)) {
          pickedRef.current = { kind: 'object', index: data.index };
          onSelect(pickedRef.current);
        }
      } else if (data.type === 'mode') {
        if (MODES.some((m) => m.value === data.mode)) setMode(data.mode as GizmoMode);
      } else if (data.type === 'transform') {
        const { index, position, rotation, scale } = data;
        if (!isIndex(index, count) || !isVector(position) || !isVector(rotation)) return;
        if (!isNumber(scale)) return;
        // 押しただけ・向きや大きさだけを変えたときに、並べ方を「個別に指定」にしたり値を足したりしない
        let next = config;
        const now = objectPosition(config, index);
        if (
          Math.max(...(['x', 'y', 'z'] as const).map((a) => Math.abs(now[a] - position[a]))) >= 0.05
        ) {
          next = placeObjectAt(next, index, position);
        }
        const object = config.objects[index] as Ar360Config['objects'][number];
        const turned = object.rotation ?? { x: 0, y: 0, z: 0 };
        if (
          (['x', 'y', 'z'] as const).some(
            (a) => normalizeAngle(rotation[a]) !== normalizeAngle(turned[a]),
          )
        ) {
          next = transformObject(next, index, { rotation });
        }
        if (Math.abs(scale - (object.scale ?? 1)) >= 0.005) {
          next = transformObject(next, index, { scale });
        }
        if (next !== config) onChange(next);
        onSelect({ kind: 'object', index });
      } else if (data.type === 'view') {
        if (isNumber(data.yaw) && isNumber(data.pitch)) {
          lookRef.current = { yaw: data.yaw, pitch: data.pitch };
        }
      } else if (data.type === 'move') {
        // 体験の視点でドラッグした（方角と高さ）
        const { index, azimuth, height } = data;
        if (!isIndex(index, count) || !isNumber(azimuth) || !isNumber(height)) return;
        onChange(moveObject(config, index, azimuth, height));
        pickedRef.current = { kind: 'object', index };
        onSelect(pickedRef.current);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [config, view, selection, postSelected, onChange, onSelect]);

  const switchView = (next: View) => {
    setReady(false);
    setView(next);
  };

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <SwitchGroup
          label="操作"
          options={MODES}
          value={mode}
          onChange={setMode}
          iconOnly
          disabled={view !== 'grid'}
        />
        <SwitchGroup label="視点" options={VIEWS} value={view} onChange={switchView} />
      </div>
      {view === 'grid' ? (
        // key で別の要素にする。使い回すと、閉じる前のページから届いた知らせを、いまのページのものと見分けられない
        <iframe
          key="grid"
          ref={frame}
          className={styles.frame}
          title="3D ビュー"
          srcDoc={gridDoc}
        />
      ) : (
        <SteadyFrame key="experience" title="体験の視点" doc={experienceDoc} frameRef={frame} />
      )}
    </div>
  );
}
