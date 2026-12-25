import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import type { Ar360Config } from './config';
import { foundListView } from './foundList';
import { renderAr360Page } from './page';

const base = editConfig.objects[0] as Ar360Config['objects'][number];
const objects: Ar360Config['objects'] = [
  { ...base, label: '入口 <A>' },
  { ...base, label: '展示室' },
  { ...base, label: '', shape: 'heart' },
];

function game(
  features: Partial<Ar360Config['features']> = {},
  patch: Partial<Ar360Config> = {},
): Ar360Config {
  return {
    ...editConfig,
    objects,
    ui: { ...editConfig.ui, counter: 'top' },
    ...patch,
    features: { ...editConfig.features, findGame: true, ...features },
  };
}
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
/** 行ごとの [設定での番号, 始めに見せる名前, 見つけた後の名前, 見つけたか] */
const rows = (config: Ar360Config) =>
  Array.from(doc(foundListView(config)).querySelectorAll('li'), (li) => [
    li.dataset.item,
    li.querySelector('.found-name')?.textContent,
    li.dataset.name,
    li.querySelector('.found-state')?.textContent,
  ]);
const DECOYS = { objects: objects.map((o, i) => (i === 1 ? { ...o, decoy: true } : o)) };

describe('見つけた物の一覧（find-game-list.md）', () => {
  it('設定に書いた順に、探す物を並べる。名前の無い物は形の名前にする', () => {
    expect(rows(game())).toEqual([
      ['0', '入口 <A>', '入口 <A>', 'まだ'],
      ['1', '展示室', '展示室', 'まだ'],
      ['2', 'ハート', 'ハート', 'まだ'],
    ]);
  });

  it('名前を隠すゲームでは、見つけるまで「？」にする', () => {
    expect(rows(game({ hideNames: true }))).toEqual([
      ['0', '？', '入口 <A>', 'まだ'],
      ['1', '？', '展示室', 'まだ'],
      ['2', '？', 'ハート', 'まだ'],
    ]);
  });

  it('決めた順番で見つけるゲームでは、番号を付ける', () => {
    expect(rows(game({ findOrder: true }))[2]).toEqual(['2', '3. ハート', '3. ハート', 'まだ']);
    expect(rows(game({ findOrder: true, hideNames: true }))[1]).toEqual([
      '1',
      '2. ？',
      '2. 展示室',
      'まだ',
    ]);
  });

  it('はずれのあるゲームでは、はずれを載せず、見つけるまで「？」にする（名前で答えが分かるため）', () => {
    expect(rows(game({}, DECOYS))).toEqual([
      ['0', '？', '入口 <A>', 'まだ'],
      ['2', '？', 'ハート', 'まだ'],
    ]);
  });

  it('見つけた数を押せるボタンにし、一覧を閉じた状態で置く', () => {
    const page = doc(renderAr360Page(game()));
    const count = page.querySelector('.hud-top .status > button#count');
    expect(count?.textContent).toBe('見つけた 0 / 3');
    expect(count?.querySelector('.icon-list')?.getAttribute('aria-hidden')).toBe('true');
    expect(count?.getAttribute('type')).toBe('button');
    expect(count?.getAttribute('aria-haspopup')).toBe('dialog');
    const list = page.querySelector('dialog#foundList');
    expect(list?.hasAttribute('open')).toBe(false);
    expect(list?.getAttribute('aria-labelledby')).toBe('foundHeading');
    const close = page.getElementById('foundClose');
    expect(close?.getAttribute('aria-label')).toBe('閉じる');
    expect(close?.className).toBe('btn-close');
    expect(close?.hasAttribute('autofocus')).toBe(true);
  });

  it('見つけるゲームが OFF・見つけた数を出さないときは置かない', () => {
    for (const config of [
      game({}, { ui: { ...editConfig.ui, counter: 'none' } }),
      game({ findGame: false }, { ui: { ...editConfig.ui, counter: 'none' } }),
      game({ findGame: false }),
    ]) {
      expect(foundListView(config)).toBe('');
      expect(renderAr360Page(config)).not.toContain('foundList');
    }
  });
});
