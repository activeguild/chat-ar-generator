import { type ReactNode, useEffect } from 'react';
import { FoldProvider } from '../src/components/FoldGroup/FoldGroup';

/** 開閉する欄をすべて開いて見せる。欄の開け閉めではなく、中の項目を確かめるテストで包む */
export function OpenFolds({ children }: { children: ReactNode }) {
  useEffect(() => {
    for (const head of document.querySelectorAll<HTMLElement>(
      'fieldset > [aria-expanded="false"]',
    )) {
      head.click();
    }
  });
  return <FoldProvider>{children}</FoldProvider>;
}
