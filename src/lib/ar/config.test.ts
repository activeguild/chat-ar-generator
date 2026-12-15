import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { isImageTracking, parseArConfig } from './config';

describe('parseArConfig', () => {
  it('arType が imageTracking なら画像トラッキングとして確かめる', () => {
    expect(parseArConfig(itConfig)).toEqual({ ok: true, config: itConfig });
    const broken = { ...itConfig, parts: [] };
    const result = parseArConfig(broken);
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors.join('\n')).toContain('parts');
  });

  it('arType が無い・ar360 なら 360 度として確かめる', () => {
    expect(parseArConfig(editConfig)).toEqual({ ok: true, config: editConfig });
    const marked = { ...editConfig, arType: 'ar360' };
    expect(parseArConfig(marked)).toEqual({ ok: true, config: marked });
  });

  it('360 度の項目しか無いのに imageTracking と書いたものは画像トラッキングとして断る', () => {
    const result = parseArConfig({ ...editConfig, arType: 'imageTracking' });
    expect(result.ok).toBe(false);
  });

  it('オブジェクトでないものは 360 度として断る', () => {
    expect(parseArConfig(null).ok).toBe(false);
    expect(parseArConfig('x').ok).toBe(false);
  });
});

describe('isImageTracking', () => {
  it('arType で見分ける', () => {
    expect(isImageTracking(itConfig)).toBe(true);
    expect(isImageTracking(editConfig)).toBe(false);
    expect(isImageTracking({ ...editConfig, arType: 'ar360' })).toBe(false);
  });
});
