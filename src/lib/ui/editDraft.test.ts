import { describe, expect, it, vi } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import {
  clearEditDraft,
  type EditDraftPlace,
  loadEditDraft,
  parseEditDraft,
  saveEditDraft,
} from './editDraft';

const place: EditDraftPlace = { projectId: 'p1', target: 'lp', version: 3 };
const edited = { ...editConfig, title: '直した題名' };
const savedAt = '2026-12-24T07:05:00.000Z';
const storage = () => window.localStorage;
const broken = () => {
  throw new Error('SecurityError');
};

describe('編集の途中の内容（editor-resume.md）', () => {
  it('保存した内容を、同じプロジェクト・編集画面・版で読める', () => {
    saveEditDraft(storage, place, { config: edited, savedAt });
    expect(loadEditDraft(storage, place, editConfig)).toEqual({ config: edited, savedAt });
  });

  it('別のプロジェクト・別の編集画面の内容は読まない', () => {
    saveEditDraft(storage, place, { config: edited, savedAt });
    expect(loadEditDraft(storage, { ...place, projectId: 'p2' }, editConfig)).toBeNull();
    expect(loadEditDraft(storage, { ...place, target: 'scene' }, editConfig)).toBeNull();
  });

  it.each([2, 4])('元にした版（3）と違う版 %i では読まない', (version) => {
    saveEditDraft(storage, place, { config: edited, savedAt });
    expect(loadEditDraft(storage, { ...place, version }, editConfig)).toBeNull();
  });

  it('消すと読めない。ほかの編集画面の分は残る', () => {
    const scene: EditDraftPlace = { ...place, target: 'scene' };
    saveEditDraft(storage, place, { config: edited, savedAt });
    saveEditDraft(storage, scene, { config: edited, savedAt });
    clearEditDraft(storage, place);
    expect(loadEditDraft(storage, place, editConfig)).toBeNull();
    expect(loadEditDraft(storage, scene, editConfig)?.config).toEqual(edited);
  });

  it('空にした数の欄（NaN）は、読んでも空のまま', () => {
    const [first, ...rest] = editConfig.objects;
    const config = { ...editConfig, objects: [{ ...first, scale: Number.NaN }, ...rest] };
    saveEditDraft(storage, place, { config: config as typeof editConfig, savedAt });
    expect(loadEditDraft(storage, place, editConfig)?.config).toEqual(config);
  });

  it('古い版を出したままのタブは、新しい版の途中の内容を消さず、上書きもしない', () => {
    saveEditDraft(storage, place, { config: edited, savedAt });
    const old = { ...place, version: 2 };
    clearEditDraft(storage, old);
    saveEditDraft(storage, old, { config: { ...editConfig, title: '古いタブ' }, savedAt });
    expect(loadEditDraft(storage, place, editConfig)?.config).toEqual(edited);
  });

  it('古い版を元にした内容は、新しい版の画面で上書きできる・消せる', () => {
    const next = { ...place, version: 4 };
    saveEditDraft(storage, place, { config: editConfig, savedAt });
    saveEditDraft(storage, next, { config: edited, savedAt });
    expect(loadEditDraft(storage, next, editConfig)?.config).toEqual(edited);
    clearEditDraft(storage, { ...place, version: 5 });
    expect(window.localStorage).toHaveLength(0);
  });

  it.each([
    ['保存が無い', null],
    ['null', 'null'],
    ['JSON でない', '{'],
    ['オブジェクトでない', '3'],
    ['設定が無い', JSON.stringify({ version: 3, savedAt })],
    ['設定が null', JSON.stringify({ version: 3, savedAt, config: null })],
    ['時刻が無い', JSON.stringify({ version: 3, config: edited })],
    ['時刻が読めない', JSON.stringify({ version: 3, config: edited, savedAt: 'きのう' })],
    ['いまの設定と同じ', JSON.stringify({ version: 3, config: editConfig, savedAt })],
    ['AR の種類が違う', JSON.stringify({ version: 3, config: itConfig, savedAt })],
  ])('%s なら無いとみなす', (_, raw) => {
    expect(parseEditDraft(raw, 3, editConfig)).toBeNull();
  });

  it('保存できない・読めないブラウザでも止まらず、理由を残す', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveEditDraft(broken, place, { config: edited, savedAt });
    clearEditDraft(broken, place);
    expect(loadEditDraft(broken, place, editConfig)).toBeNull();
    expect(log.mock.calls).toEqual([
      ['編集の途中の内容を保存できませんでした', new Error('SecurityError')],
      ['編集の途中の内容を消せませんでした', new Error('SecurityError')],
      ['編集の途中の内容を読めませんでした', new Error('SecurityError')],
    ]);
  });
});
