import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDateMarks } from '../api/projects';
import type { DateMarksResponse } from '../projects/requests';
import type { DateMark } from '../publish/dateChecks';

const NONE: DateMark[] = [];

/**
 * 書き出した文の、おかしい日付の印（docs/specs/publish-date-check.md）。判定はサーバーがする。
 * 開いたとき・書き出し直したときに確かめ、recheck でもう一度確かめる
 */
export function useDateMarks(projectId: string, version: number) {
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
    recheck();
    return () => abort.current?.abort();
  }, [recheck, version]);

  // 文が書き換わると番号がずれるので、見せている版の印だけを使う
  return { marks: checked?.version === version ? checked.marks : NONE, failed, recheck };
}
