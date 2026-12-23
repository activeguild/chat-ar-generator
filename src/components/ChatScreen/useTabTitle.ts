import { useEffect, useRef, useState } from 'react';
import { APP_NAME, type ChatTabState, tabTitle } from '../../lib/chat/tabTitle';

/** タブの題名に、プロジェクトのタイトルと、待っている・届いたことを出す。state は読み込めるまで null */
export function useTabTitle(state: ChatTabState | null) {
  const thinking = state?.thinking === true;
  // 隠れている間に終わり、まだ見ていない
  const [unseen, setUnseen] = useState(false);
  const wasThinking = useRef(false);

  useEffect(() => {
    if (thinking) setUnseen(false);
    else if (wasThinking.current && document.hidden) setUnseen(true);
    wasThinking.current = thinking;
  }, [thinking]);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) setUnseen(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const title = state === null ? APP_NAME : tabTitle(state, unseen);
  useEffect(() => {
    document.title = title;
  }, [title]);

  // 一覧へ移っても、Next.js は同じ題名（layout の metadata）を書き直さない
  useEffect(
    () => () => {
      document.title = APP_NAME;
    },
    [],
  );
}
