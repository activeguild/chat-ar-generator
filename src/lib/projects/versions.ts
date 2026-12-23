import { ArConfigSchema, isImageTracking } from '../ar/config.ts';
import { sceneName } from '../ar360/scenes.ts';
import type { ProjectData, VersionSummary } from './types';

/** 残す版の数。保存のたびに全体を書くので、増やしすぎない */
export const MAX_VERSIONS = 20;
const MAX_LABEL = 60;

/**
 * 書き出した内容の記録。設定は、いまの決まりに合うとは限らない（決まりが変わる前に書き出したもの）ので、
 * 使うときに確かめる
 */
export type SavedVersion = Omit<VersionSummary, 'note'> & {
  config: unknown;
  /** 書き出したときは色で描く背景で、読み込むときに近い景色へ置き換えた版（書き出したページとは背景が違う） */
  sceneReplaced?: true | undefined;
  /** 体験を 360 度背景から始めるページとして書き出した版。無いものは、カメラの映像から始まっていた */
  startsOnScene?: true | undefined;
};

type Recorded = Pick<ProjectData, 'config' | 'publishedVersion' | 'timeline'> & {
  versions: SavedVersion[];
};

function oneLine(text: string): string {
  const chars = [...text.replace(/\s+/g, ' ').trim()];
  return chars.length <= MAX_LABEL ? chars.join('') : `${chars.slice(0, MAX_LABEL).join('')}…`;
}

/** いまの書き出しの版をまだ残していなければ足した一覧（古い順）を返す。mark は、その版のページの作りの印 */
export function recordVersion(
  { config, publishedVersion, timeline, versions }: Recorded,
  savedAt: string,
  mark: Pick<SavedVersion, 'startsOnScene'> = { startsOnScene: true },
): SavedVersion[] {
  if (config === null || versions.some((v) => v.version === publishedVersion)) return versions;
  const cause = timeline.findLast((item) => item.kind === 'user' || item.kind === 'notice');
  const label = oneLine(cause?.text ?? config.title);
  return [...versions, { version: publishedVersion, savedAt, label, config, ...mark }].slice(
    -MAX_VERSIONS,
  );
}

/** 前の作りで書き出した版を、書き出し直すと変わること（scene-background.md の R5・R13）。変わらなければ空文字 */
function upgradeNote({ config, sceneReplaced, startsOnScene }: SavedVersion): string {
  const parsed = ArConfigSchema.safeParse(config);
  if (!parsed.success || isImageTracking(parsed.data)) return '';
  const { background, ui } = parsed.data;
  const scene =
    sceneReplaced === true && background.type === 'scene'
      ? `色で描く背景は使えなくなったので、背景が近い景色の「${sceneName(background.scene)}」に替わります。`
      : '';
  if (startsOnScene === true) return scene;
  const camera =
    ui.viewToggle === 'none'
      ? 'カメラの映像（実際の景色）に重ねたいときは、「背景の切り替え」を出すように頼んでください。'
      : 'カメラの映像（実際の景色）には、体験中の「カメラ」を押すと替わります。';
  return `${scene}体験は、カメラの映像ではなく 360 度の背景から始まります。${camera}`;
}

/** 画面に渡す一覧（新しい順）。設定は大きいので渡さない */
export function versionSummaries(versions: SavedVersion[]): VersionSummary[] {
  return versions
    .map((saved) => {
      const { version, savedAt, label } = saved;
      const note = upgradeNote(saved);
      return note === '' ? { version, savedAt, label } : { version, savedAt, label, note };
    })
    .reverse();
}
