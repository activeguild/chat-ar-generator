import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { type Ar360Config, parseAr360Config } from './config';
import { renderAr360Page } from './page';

type Info = Ar360Config['objects'][number]['info'];

/** 1 つ目の物に説明を付けた設定 */
function make(info?: Info, findGame = false): Ar360Config {
  return {
    ...editConfig,
    lp: { ...editConfig.lp, blocks: [{ type: 'howTo' }, { type: 'button', text: '始める' }] },
    features: { ...editConfig.features, findGame },
    objects: editConfig.objects.map((o, i) => (i === 0 && info !== undefined ? { ...o, info } : o)),
  };
}
const LAMP = { heading: '月のランプ', text: '1969 年の月面を写した明かりです' };

describe('360 度の押すと出る説明の設定（ar360-tap-info.md の R1）', () => {
  it.each([
    ['上限の長さ', make({ heading: 'あ'.repeat(30), text: 'い'.repeat(200) })],
    ['文が空', make({ heading: 'あ', text: '' })],
    ['見つけるゲームが ON', make(LAMP, true)],
    ['やめる（null）', make(null)],
    ['写真がある（info-photo.md の R1）', make({ ...LAMP, photo: 'image-1.jpg' })],
    ['写真をやめる（空の文字）', make({ ...LAMP, photo: '' })],
  ])('%s でも通る', (_, config) => {
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it.each([
    ['見出しが空', { heading: '', text: '' }, 'heading: 1 文字以上にしてください'],
    [
      '見出しが 31 文字',
      { heading: 'あ'.repeat(31), text: '' },
      'heading: 30 文字以下にしてください',
    ],
    [
      '文が 201 文字',
      { heading: 'あ', text: 'い'.repeat(201) },
      'text: 200 文字以下にしてください',
    ],
    ...['https://example.com/a.jpg', '../a.jpg', 'image-1.gif'].map((photo) => [
      `写真が ${photo}`,
      { ...LAMP, photo },
      'photo: アップロードした画像の名前（例 image-1.jpg）か、写真をやめるなら空の文字にしてください',
    ]),
  ] as [string, NonNullable<Info>, string][])('%s は断る', (_, info, error) => {
    expect(parseAr360Config(make(info))).toEqual({
      ok: false,
      errors: [`objects.0.info.${error}`],
    });
  });
});

describe('360 度の押すと出る説明のページ（ar360-tap-info.md の R7）', () => {
  it('操作説明に、「＋」の付いた物を押すことを書く。見つけるゲームなら、見つけると出ることを書く（find-game-info.md の R8）', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .lp-how')?.textContent;
    const sentence = '「＋」の付いた物を押す説明が出ます';
    expect(text(make(LAMP))).toContain(sentence);
    for (const off of [make(), make(null), make(LAMP, true)]) {
      expect(text(off)).not.toContain(sentence);
    }
    const found = '説明のある物は、見つけると説明が出ます。「＋」を押すと、もう一度読めます。';
    expect(text(make(LAMP, true))).toContain(found);
    for (const off of [make(LAMP), make(undefined, true)]) expect(text(off)).not.toContain(found);
  });

  it('手に取って見ると一緒なら、手に取れる物だけを案内する', () => {
    const text = (objects: Ar360Config['objects']) => {
      const config = make();
      return new DOMParser()
        .parseFromString(
          renderAr360Page({ ...config, features: { ...config.features, pickUp: true }, objects }),
          'text/html',
        )
        .querySelector('#start .lp-how')?.textContent;
    };
    const { objects } = make();
    const explained = objects.map((o) => ({ ...o, info: LAMP }));
    const plain = '物を押す手に取って、なぞって回しながら見られます';
    expect(text(objects)).toContain(`見回せます${plain}`);
    expect(text([...explained, ...objects])).toContain(`「＋」の無い${plain}`);
    expect(text(explained)).not.toContain('手に取って');
  });
});
