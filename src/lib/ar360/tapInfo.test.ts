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
const LOT = { heading: '大吉', text: 'よい年になります', others: [{ heading: '中吉', text: '' }] };

describe('360 度の押すと出る説明の設定（ar360-tap-info.md の R1）', () => {
  it.each([
    ['上限の長さ', make({ heading: 'あ'.repeat(30), text: 'い'.repeat(200) })],
    ['文が空', make({ heading: 'あ', text: '' })],
    ['見つけるゲームが ON', make(LAMP, true)],
    ['やめる（null）', make(null)],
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
  ])('%s は断る', (_, info, error) => {
    expect(parseAr360Config(make(info))).toEqual({
      ok: false,
      errors: [`objects.0.info.${error}`],
    });
  });
});

describe('360 度のくじの設定（ar360-tap-lot.md の R1）', () => {
  const results = (count: number) => Array.from({ length: count }, () => ({ ...LAMP }));

  it.each([
    ['1 個', results(1)],
    ['9 個', results(9)],
    ['上限の長さ', [{ heading: 'あ'.repeat(30), text: 'い'.repeat(200) }]],
    ['やめる（null）', null],
  ])('ほかの結果が%sなら通る', (_, others) => {
    const config = make({ ...LAMP, others });
    expect(parseAr360Config(config)).toEqual({ ok: true, config });
  });

  it.each([
    ['0 個', [], 'others: 1 個以上にしてください'],
    ['10 個', results(10), 'others: 9 個以下にしてください'],
    ['見出しが空', [{ heading: '', text: '' }], 'others.0.heading: 1 文字以上にしてください'],
    [
      '見出しが 31 文字',
      [{ heading: 'あ'.repeat(31), text: '' }],
      'others.0.heading: 30 文字以下にしてください',
    ],
    [
      '文が 201 文字',
      [LAMP, { heading: 'あ', text: 'い'.repeat(201) }],
      'others.1.text: 200 文字以下にしてください',
    ],
  ])('ほかの結果が%sなら断る', (_, others, error) => {
    expect(parseAr360Config(make({ ...LAMP, others }))).toEqual({
      ok: false,
      errors: [`objects.0.info.${error}`],
    });
  });
});

describe('360 度の押すと出る説明のページ（ar360-tap-info.md の R7）', () => {
  it('操作説明に、「＋」の付いた物を押すことを書く。効かないときは書かない', () => {
    const text = (config: Ar360Config) =>
      new DOMParser()
        .parseFromString(renderAr360Page(config), 'text/html')
        .querySelector('#start .small')?.textContent;
    const sentence = '「＋」の付いた物を押すと、説明が出ます。';
    expect(text(make(LAMP))).toContain(sentence);
    for (const off of [make(), make(null), make(LAMP, true)]) {
      expect(text(off)).not.toContain(sentence);
    }
  });

  it('くじ（ほかの結果のある説明）だけ・混ざっているときは、操作説明の文を変える（ar360-tap-lot.md の R4）', () => {
    const text = (...infos: Info[]) => {
      const config = make();
      const [first] = config.objects as [Ar360Config['objects'][number]];
      const objects = infos.map((info) => ({ ...first, info }));
      return new DOMParser()
        .parseFromString(renderAr360Page({ ...config, objects }), 'text/html')
        .querySelector('#start .small')?.textContent;
    };
    const press = '「＋」の付いた物を押すと、';
    expect(text(LOT, undefined)).toContain(`${press}くじが引けます。`);
    expect(text(LOT, LAMP)).toContain(`${press}説明やくじの結果が出ます。`);
    expect(text(LAMP, LAMP)).toContain(`${press}説明が出ます。`);
  });

  it('手に取って見ると一緒なら、手に取れる物だけを案内する', () => {
    const text = (objects: Ar360Config['objects']) => {
      const config = make();
      return new DOMParser()
        .parseFromString(
          renderAr360Page({ ...config, features: { ...config.features, pickUp: true }, objects }),
          'text/html',
        )
        .querySelector('#start .small')?.textContent;
    };
    const { objects } = make();
    const explained = objects.map((o) => ({ ...o, info: LAMP }));
    const plain = '物をタップすると、手に取って、なぞって回しながら見られます。';
    expect(text(objects)).toContain(`。${plain}`);
    expect(text([...explained, ...objects])).toContain(`「＋」の無い${plain}`);
    expect(text(explained)).not.toContain('手に取って');
  });
});
