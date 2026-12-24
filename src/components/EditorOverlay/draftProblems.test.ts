import { describe, expect, it } from 'vitest';
import { editConfig } from '../../../test/editConfig';
import { itConfig } from '../../../test/imageTrackingConfig';
import { partName } from '../../lib/imageTracking/editing';
import { objectName } from '../SceneHierarchy/SceneHierarchy';
import { type DraftProblem, draftProblems, nextProblem } from './draftProblems';

describe('draftProblems', () => {
  it('LP: 部品は「N 番目: 種類」、それ以外は「ページ全体」にまとめる', () => {
    expect(
      draftProblems('lp', editConfig, [
        'lp.textColor: 色が違います',
        'lp.buttonColor: 色が違います',
        'lp.background.dim: 0.8 以下',
        'lp.blocks.0.text: 1 文字以上',
        'lp.blocks: ボタンは 1 つ',
      ]),
    ).toEqual([
      {
        name: 'ページ全体',
        reasons: ['色が違います', '0.8 以下', 'ボタンは 1 つ'],
        selection: { block: null },
      },
      { name: '1 番目: 見出し', reasons: ['1 文字以上'], selection: { block: 0 } },
    ]);
  });

  it('360 度: オブジェクトと、シーンの設定のまとまりにする', () => {
    const second = editConfig.objects[1] as (typeof editConfig.objects)[number];
    expect(
      draftProblems('scene', editConfig, [
        'objects.1.scale: 数にしてください',
        'objects.1: 書けません',
        'layout.distance: 2 以上',
        'ui: 照準は出せません',
      ]),
    ).toEqual([
      {
        name: objectName(second, 1),
        reasons: ['数にしてください', '書けません'],
        selection: { scene: { kind: 'object', index: 1 } },
      },
      {
        name: '並べ方',
        reasons: ['2 以上'],
        selection: { scene: { kind: 'section', section: 'layout' } },
      },
      {
        name: '体験中の UI',
        reasons: ['照準は出せません'],
        selection: { scene: { kind: 'section', section: 'ui' } },
      },
    ]);
  });

  it('画像トラッキング: 部品と、シーンの設定のまとまりにする', () => {
    const second = itConfig.parts[1] as (typeof itConfig.parts)[number];
    expect(
      draftProblems('scene', itConfig, [
        'parts.1.heading: 1 文字以上',
        'features.ambient.colors.0: 色が違います',
      ]),
    ).toEqual([
      {
        name: partName(second, 1),
        reasons: ['1 文字以上'],
        selection: { part: { kind: 'part', index: 1 } },
      },
      {
        name: '機能',
        reasons: ['色が違います'],
        selection: { part: { kind: 'section', section: 'features' } },
      },
    ]);
  });

  it('開く先が決まらない誤りは、項目名を外した理由だけを 1 件ずつにする', () => {
    const none = (reason: string) => ({ name: null, reasons: [reason], selection: null });
    expect(
      draftProblems('scene', editConfig, [
        'objects: 探す物が 1 つもありません',
        '背景の画像 a.jpg はアップロードされていません',
        'lp.textColor: 色が違います',
        'title: 1 文字以上',
        'objects.99.scale: 数にしてください',
        'constructor.a: 理由',
        'description: 理由',
      ]),
    ).toEqual([
      none('探す物が 1 つもありません'),
      none('背景の画像 a.jpg はアップロードされていません'),
      none('色が違います'),
      none('1 文字以上'),
      none('数にしてください'),
      none('理由'),
    ]);
    // LP の編集画面では、3D の誤りも、無い部品の誤りも開けない
    expect(
      draftProblems('lp', editConfig, ['objects.0.scale: 大きすぎます', 'lp.blocks.99.text: 空']),
    ).toEqual([none('大きすぎます'), none('空')]);
    expect(draftProblems('scene', itConfig, ['parts: 足りません', 'parts.99.x: 遠い'])).toEqual([
      none('足りません'),
      none('遠い'),
    ]);
  });

  it('誤りが無ければ空', () => {
    expect(draftProblems('lp', editConfig, [])).toEqual([]);
  });
});

describe('nextProblem', () => {
  const block = (index: number): DraftProblem => ({
    name: `${index}`,
    reasons: ['誤り'],
    selection: { block: index },
  });
  const loose: DraftProblem = { name: null, reasons: ['誤り'], selection: null };

  it('いま選んでいるものの次を開き、最後の次は最初に戻る', () => {
    const problems = [block(0), loose, block(2)];
    expect(nextProblem(problems, { block: null })).toEqual({ block: 0 });
    expect(nextProblem(problems, { block: 0 })).toEqual({ block: 2 });
    expect(nextProblem(problems, { block: 2 })).toEqual({ block: 0 });
    expect(nextProblem([block(2)], { block: 2 })).toEqual({ block: 2 });
  });

  it('開ける所が無ければ null', () => {
    expect(nextProblem([loose], { block: 0 })).toBeNull();
    expect(nextProblem([], { block: 0 })).toBeNull();
  });
});
