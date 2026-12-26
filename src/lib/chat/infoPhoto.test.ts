import { describe, expect, it } from 'vitest';
import type { Info } from '../ar360/config';
import { keepInfoPhotos } from './infoPhoto';

type Item = { label: string; info?: Info | null };
const PHOTO = 'image-1.jpg';
const OTHER = 'image-2.png';
const LOST = (list: string) =>
  `前の説明の写真（${list}）は、外れました。ユーザーがやめた写真なら、このままにしてください。残すときは、付ける説明の photo にその名前を書いて、もう一度書き出してください。`;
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
      notice: LOST('工場の image-1.jpg'),
    });
  });

  it('見出しの同じ説明が前か後に 2 つあるときは、付けずに知らせる', () => {
    const lost = LOST('工場の image-1.jpg・工場の image-2.png');
    const twins = [item('工場', PHOTO), item('工場', OTHER)];
    const two = keepInfoPhotos(twins, [item('工場'), item('工場')]);
    expect(two.items).toEqual([item('工場'), item('工場')]);
    expect(two.notice).toBe(lost);
    expect(keepInfoPhotos(twins, [item('工場')]).notice).toBe(lost);
    const split = keepInfoPhotos([item('工場', PHOTO)], [item('工場'), item('工場')]);
    expect(split.items).toEqual([item('工場'), item('工場')]);
    expect(split.notice).toBe(LOST('工場の image-1.jpg'));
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

  it('説明ごと無くなった写真は、画像の名前を添えて知らせる（次の書き出しでは前の値が無く、戻せない）', () => {
    const before = [item('工場', PHOTO), item('海外')];
    const gone: Item[] = [item('海外'), { label: '工場' }];
    expect(keepInfoPhotos(before, gone)).toEqual({
      items: gone,
      notice: LOST('工場の image-1.jpg'),
    });
  });

  it('写真を使っていなければ、何も変えない', () => {
    const after: Item[] = [item('工場'), { label: 'a' }];
    expect(keepInfoPhotos([item('工場'), {}], after)).toEqual({
      items: after,
      notice: '',
    });
  });

  it('前の説明が写真ごと戻った物と見出しが同じでも、ほかの物の説明に写真を付けず、外れたとも知らせない', () => {
    const apple = { label: 'りんご', info: { heading: 'はずれ', text: 'a', photo: PHOTO } };
    const banana = { label: 'バナナ', info: { heading: 'はずれ', text: 'b' } };
    const after = [apple, banana, item('本社')];
    expect(keepInfoPhotos([apple], after)).toEqual({ items: after, notice: '' });
  });

  it('同じ写真を 2 つの説明で使っていて、片方が外れたら知らせる', () => {
    const before = [item('工場', PHOTO), item('海外', PHOTO)];
    const { notice } = keepInfoPhotos(before, [item('本社工場'), item('海外', PHOTO)]);
    expect(notice).toBe(LOST('工場の image-1.jpg'));
  });

  it('見出しの同じ説明の片方だけが無くなったら、もう片方に写真があっても知らせる', () => {
    const before = [item('はずれ', PHOTO), item('はずれ', OTHER)];
    const { notice } = keepInfoPhotos(before, [item('はずれ', PHOTO), { label: 'C' }]);
    expect(notice).toBe(LOST('はずれの image-2.png'));
  });

  it('写真の無かった説明に空の文字を書いても、ほかの説明の外れた写真を知らせる', () => {
    const before = [item('工場', PHOTO), item('海外')];
    const { notice } = keepInfoPhotos(before, [item('本社工場'), item('海外', '')]);
    expect(notice).toBe(LOST('工場の image-1.jpg'));
  });

  it('外れた写真をほかの説明の差し替えに使っても、外れたほうを知らせる', () => {
    const before = [item('工場', PHOTO), item('海外', OTHER)];
    const { notice } = keepInfoPhotos(before, [item('本社工場'), item('海外', PHOTO)]);
    expect(notice).toBe(LOST('工場の image-1.jpg'));
  });

  it('見出しの同じ説明の片方だけ photo を省いたら、残っていない写真をすべて挙げる', () => {
    const before = [item('はずれ', PHOTO, 'a'), item('はずれ', OTHER, 'b')];
    const lost = LOST('はずれの image-1.jpg・はずれの image-2.png');
    for (const photo of ['', 'image-3.jpg']) {
      const after = [item('はずれ', undefined, 'a'), item('はずれ', photo, 'b')];
      expect(keepInfoPhotos(before, after).notice).toBe(lost);
    }
    const both = [item('はずれ', 'image-3.jpg', 'a'), item('はずれ', '', 'b')];
    expect(keepInfoPhotos(before, both).notice).toBe('');
  });
});
