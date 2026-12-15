import type { PageEditor } from '../ar360/page';
import { renderAr360Page } from '../ar360/page';
import { renderImageTrackingPage } from '../imageTracking/page';
import { type ArConfig, isImageTracking } from './config';

/** 設定の種類に合う生成ページ（index.html） */
export function renderArPage(config: ArConfig, editor?: PageEditor): string {
  return isImageTracking(config)
    ? renderImageTrackingPage(config, editor)
    : renderAr360Page(config, editor);
}
