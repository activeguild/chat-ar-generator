import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { renderAr360Page } from '../ar360/page';
import { renderImageTrackingPage } from '../imageTracking/page';
import { renderArPage } from './page';

describe('renderArPage', () => {
  it('種類に合うページを組む', () => {
    const editor = { base: '/ar/x/', mode: 'lp', view: null, selected: 0, revision: 0 } as const;
    expect(renderArPage(itConfig, editor)).toBe(renderImageTrackingPage(itConfig, editor));
    expect(renderArPage(editConfig)).toBe(renderAr360Page(editConfig));
  });
});
