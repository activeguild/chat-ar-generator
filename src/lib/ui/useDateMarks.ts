import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDateMarks } from '../api/projects';
import type { DateMarksResponse } from '../projects/requests';
import type { DateMark } from '../publish/dateChecks';

const NONE: DateMark[] = [];

/**
 * 書き出した文の、おかしい日付の印（docs/specs/publish-date-check.md）。判定はサーバーがする。
 * open（印の見える欄を開いている）の間だけ、開いたとき・書き出し直したときに確かめる。画面を開いたままにすると
 * 時間が過ぎるので、開くたびに確かめ直す
 */
export function useDateMarks(projectId: string, version: number, open: boolean) {
  const [checked, setChecked] = useState<DateMarksResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const recheck = useCallback(() => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    fetchDateMarks(projectId, controller.signal).then(
      (result) => {
        if (controller.signal.aborted) return;
        setChecked(result);
        setFailed(false);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setFailed(true);
      },
    );
  }, [projectId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 書き出し直したら（version が変わったら）確かめ直す
  useEffect(() => {
    if (open) recheck();
    return () => abort.current?.abort();
  }, [recheck, version, open]);

  // 文が書き換わると番号がずれるので、見せている版の印だけを使う
  const current = checked?.version === version;
  return {
    marks: current ? checked.marks : NONE,
    failed,
    /** ほかの画面で書き出し直されて、この画面の文が古い */
    outdated: checked !== null && checked.version > version,
    recheck,
  };
}
