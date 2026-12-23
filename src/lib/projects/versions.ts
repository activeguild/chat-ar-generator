import type { ProjectData, VersionSummary } from './types';

/** 残す版の数。保存のたびに全体を書くので、増やしすぎない */
export const MAX_VERSIONS = 20;
const MAX_LABEL = 60;

/**
 * 書き出した内容の記録。設定は、いまの決まりに合うとは限らない（決まりが変わる前に書き出したもの）ので、
 * 使うときに確かめる
 */
export type SavedVersion = VersionSummary & {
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

/** いまの書き出しの背景が、書き出した後に近い景色へ置き換わっているか */
export function sceneReplaced({
  publishedVersion,
  versions,
}: Pick<Recorded, 'publishedVersion' | 'versions'>): boolean {
  return versions.some((v) => v.version === publishedVersion && v.sceneReplaced === true);
}

/** いまの書き出しのページが、カメラの映像から始まる古い作りか */
export function startsOnCamera({
  publishedVersion,
  versions,
}: Pick<Recorded, 'publishedVersion' | 'versions'>): boolean {
  return versions.some((v) => v.version === publishedVersion && v.startsOnScene !== true);
}

/** 画面に渡す一覧（新しい順）。設定は大きいので渡さない */
export function versionSummaries(versions: SavedVersion[]): VersionSummary[] {
  return versions.map(({ version, savedAt, label }) => ({ version, savedAt, label })).reverse();
}
