import type { Ar360Config } from './config';
import { placeObjects } from './layout';

/** 3D の編集画面で、選んだオブジェクトを動かす操作の種類 */
export type GizmoMode = 'translate' | 'rotate' | 'scale';

/** チャット画面から 3D ビューへ送る状態（読み込み時はページに埋め込み、以後は postMessage で送る） */
export type SceneEditorState = {
  objects: Ar360Config['objects'];
  placements: ReturnType<typeof placeObjects>;
  selected: number | null;
  mode: GizmoMode;
  /** パーティクルを選んでいるか（3D ビューの空いた所のクリックで外せるように） */
  ambientSelected: boolean;
  /** 周囲の演出（R25）。3D ビューでも粒を動かす */
  ambient: NonNullable<Ar360Config['features']['ambient']>;
};

export function sceneEditorState(
  config: Ar360Config,
  selected: number | null,
  mode: GizmoMode,
  ambientSelected = false,
): SceneEditorState {
  return {
    objects: config.objects,
    placements: placeObjects(config.objects, config.layout),
    selected,
    mode,
    ambientSelected,
    ambient: config.features.ambient ?? { type: 'none' },
  };
}

/**
 * 3D の編集画面の中央（床のグリッドを外から見る 3D ビュー）のページ。
 * three.js と操作の部品は /editor/ から読む（生成ページには入れない）
 */
export function renderSceneEditorPage(state: SceneEditorState): string {
  const imports = { three: '/editor/three.module.js', 'three/addons/': '/editor/' };
  // <script> の中に置く JSON。`</script>` で抜け出せないよう < を < にする
  const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>3D の編集</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#20232a}canvas{display:block;touch-action:none}</style>
<script type="importmap">${json({ imports })}</script>
</head>
<body>
<script type="application/json" id="editor-state">${json(state)}</script>
<script type="module" src="/editor/scene-editor.js"></script>
</body>
</html>
`;
}
