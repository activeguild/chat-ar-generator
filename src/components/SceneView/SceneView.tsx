import { useEffect, useMemo, useRef, useState } from 'react';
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
import styles from './SceneView.module.scss';

type Props = {
  projectId: string;
  config: Ar360Config;
  selection: SceneSelection | null;
  onSelect: (selection: SceneSelection | null) => void;
  onChange: (config: Ar360Config) => void;
};

type View = 'grid' | 'experience';

const MODES: { value: GizmoMode; label: string; key: string }[] = [
  { value: 'translate', label: '移動', key: 'W' },
  { value: 'rotate', label: '向き', key: 'E' },
  { value: 'scale', label: '大きさ', key: 'R' },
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
export function SceneView({ projectId, config, selection, onSelect, onChange }: Props) {
  const [view, setView] = useState<View>('grid');
  const [mode, setMode] = useState<GizmoMode>('translate');
  const [ready, setReady] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const selected = selection?.kind === 'object' ? selection.index : null;
  // 周囲の演出の色を打っている途中（#FF など）は、その色を外して見せる（three.js が色の警告を出すため）
  const preview = previewConfig(config);
  const state = sceneEditorState(preview, selected, mode);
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
          })
        : '',
    [view, shown, projectId],
  );

  const configJson = JSON.stringify(config);
  // ドラッグの途中で設定が変わるのは元に戻す・やり直すときだけなので、掴んでいる物を離させる
  // biome-ignore lint/correctness/useExhaustiveDependencies: 設定の中身が変わったときに送る（中身は送らない）
  useEffect(() => {
    if (view !== 'grid' || !ready) return;
    frame.current?.contentWindow?.postMessage(
      { source: 'ar360-editor-host', type: 'release' },
      window.location.origin,
    );
  }, [view, ready, configJson]);

  const stateJson = JSON.stringify(state);
  useEffect(() => {
    if (view !== 'grid' || !ready) return;
    frame.current?.contentWindow?.postMessage(
      { source: 'ar360-editor-host', type: 'state', state: JSON.parse(stateJson) },
      window.location.origin,
    );
  }, [view, ready, stateJson]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === null || event.source !== frame.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (data?.source !== 'ar360-editor') return;
      const count = config.objects.length;
      if (data.type === 'ready') {
        setReady(true);
      } else if (data.type === 'select') {
        if (data.index === null) onSelect(null);
        else if (isIndex(data.index, count)) onSelect({ kind: 'object', index: data.index });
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
        onSelect({ kind: 'object', index });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [config, onChange, onSelect]);

  const switchView = (next: View) => {
    setReady(false);
    setView(next);
  };

  return (
    <div className={styles.view}>
      <div className={styles.toolbar}>
        <fieldset className={styles.group} aria-label="操作">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className={styles.tool}
              aria-pressed={mode === m.value}
              title={`${m.label}（${m.key}）`}
              disabled={view !== 'grid'}
              onClick={() => setMode(m.value)}
            >
              {m.label}
            </button>
          ))}
        </fieldset>
        <fieldset className={styles.group} aria-label="視点">
          <button
            type="button"
            className={styles.tool}
            aria-pressed={view === 'grid'}
            onClick={() => switchView('grid')}
          >
            グリッド
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-pressed={view === 'experience'}
            onClick={() => switchView('experience')}
          >
            体験の視点
          </button>
        </fieldset>
      </div>
      {view === 'grid' ? (
        <iframe ref={frame} className={styles.frame} title="3D ビュー" srcDoc={gridDoc} />
      ) : (
        <iframe ref={frame} className={styles.frame} title="体験の視点" srcDoc={experienceDoc} />
      )}
    </div>
  );
}
