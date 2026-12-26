import { describe, expect, it } from 'vitest';
import type { Info } from '../ar360/config';
import { keepInfoPhotos } from './infoPhoto';

const PHOTO = 'image-1.jpg';
const OTHER = 'image-2.png';
type Item = { label: string; info?: Info | null };
const item = (heading: string, photo?: string, text = ''): Item => ({
  label: heading,
  info: photo === undefined ? { heading, text } : { heading, text, photo },
});

describe('keepInfoPhotos（説明の写真。info-photo.md の R7）', () => {
  it('同じ見出しの説明で photo を省くと、前の写真を残して知らせる。ほかの項目は変えない', () => {
    const before = [item('工場', PHOTO), item('海外')];
    const after = [item('工場', undefined, '1965 年に建てました'), item('海外')];
    expect(keepInfoPhotos(before, after)).toEqual({
      items: [item('工場', PHOTO, '1965 年に建てました'), item('海外')],
      notice:
        '説明の photo は書かれていなかったので、前の写真を残しました（工場）。やめるときは photo に "" を書いてください。',
    });
  });

  it('空の文字なら項目ごと消し、知らせない', () => {
    const { items, notice } = keepInfoPhotos([item('工場', PHOTO)], [item('工場', '')]);
    expect(items).toEqual([item('工場')]);
    expect(items[0]?.info).not.toHaveProperty('photo');
    expect(notice).toBe('');
  });

  it('別の写真を書けば、そのまま使う', () => {
    const after = [item('工場', OTHER)];
    expect(keepInfoPhotos([item('工場', PHOTO)], after)).toEqual({ items: after, notice: '' });
  });

  it('見出しを変えて省いたら、付けずに、外れた写真の見出しを知らせる', () => {
    const after = [item('本社工場')];
    expect(keepInfoPhotos([item('工場', PHOTO)], after)).toEqual({
      items: after,
      notice:
        '前の説明の写真（工場）は、どの説明のものか決められないので外れました。残すときは、その説明の photo に画像の名前を書いて、もう一度書き出してください。',
    });
  });

  it('見出しの同じ説明が前か後に 2 つあるときは、付けずに知らせる', () => {
    const lost = '前の説明の写真（工場・工場）は、どの説明のものか決められないので外れました。';
    const twins = [item('工場', PHOTO), item('工場', OTHER)];
    const two = keepInfoPhotos(twins, [item('工場'), item('工場')]);
    expect(two.items).toEqual([item('工場'), item('工場')]);
    expect(two.notice).toContain(lost);
    expect(keepInfoPhotos(twins, [item('工場')]).notice).toContain(lost);
    const split = keepInfoPhotos([item('工場', PHOTO)], [item('工場'), item('工場')]);
    expect(split.items).toEqual([item('工場'), item('工場')]);
    expect(split.notice).toContain('前の説明の写真（工場）は');
  });

  it('同じ写真がほかの説明に書かれていれば、外れたとは知らせない', () => {
    const after = [item('本社工場', PHOTO), item('海外')];
    expect(keepInfoPhotos([item('工場', PHOTO)], after)).toEqual({ items: after, notice: '' });
  });

  it('やめた・替えた写真は、新しい説明を足した書き出しでも、外れたとは知らせない', () => {
    const before = [item('工場', PHOTO), item('海外', OTHER)];
    const after = [item('工場', ''), item('海外', 'image-3.jpg'), item('本社')];
    const { items, notice } = keepInfoPhotos(before, after);
    expect(items).toEqual([item('工場'), item('海外', 'image-3.jpg'), item('本社')]);
    expect(notice).toBe('');
  });

  it('行き先になりうる説明が無ければ知らせない（説明ごと無くなった分は、ほかの知らせが伝える）', () => {
    const before = [item('工場', PHOTO), item('海外')];
    const gone: Item[] = [item('海外'), { label: '工場' }, { label: '工場', info: null }];
    expect(keepInfoPhotos(before, gone)).toEqual({ items: gone, notice: '' });
  });

  it('写真を使っていなければ、何も変えない', () => {
    const after: Item[] = [item('工場'), { label: 'a' }];
    expect(keepInfoPhotos([item('工場'), {}], after)).toEqual({
      items: after,
      notice: '',
    });
  });
});
