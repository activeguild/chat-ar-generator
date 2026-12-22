import { describe, expect, it, vi } from 'vitest';
import { createAmbient } from '../../../runtime/ambient.js';

// three には型定義を入れていないので、文字列で読み込み、使う所だけの型を付ける
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);
type Drawn = {
  instanceMatrix?: { array: Float32Array };
  geometry: { getAttribute: (name: string) => { array: Float32Array } };
};

// jsdom の canvas は描けないので、粒の絵を描く呼び出しはすべて受け流す
function stubCanvas() {
  const gradient = { addColorStop: () => {} };
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      target[key] ?? (key.startsWith('create') ? () => gradient : () => {}),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
}

/** 粒の位置（点の演出は頂点、板の演出は 1 枚ごとの行列） */
function positions(object: { children: Drawn[] }): number[] {
  const child = object.children[0] as Drawn;
  return [...(child.instanceMatrix ?? child.geometry.getAttribute('position')).array];
}

const create = (type: string, reduceMotion: boolean) => {
  stubCanvas();
  const ambient = createAmbient(
    THREE,
    { type, colors: ['#ffffff'], amount: 'few' },
    { reduceMotion },
  );
  if (!ambient) throw new Error(`${type} を作れない`);
  return ambient;
};

// rain・snow は点、confetti は板で、動かす処理が別
describe.each(['rain', 'snow', 'confetti'])('周囲の演出 %s', (type) => {
  it('視差効果を減らす設定では、最初のフレームの進みが 0 秒でも、置いた後は動かない', () => {
    const ambient = create(type, true);
    const before = positions(ambient.object);
    ambient.update(0, undefined);
    const placed = positions(ambient.object);
    expect(placed).not.toEqual(before); // 粒は散らばって置かれる
    ambient.update(0.05, undefined);
    ambient.update(0.05, undefined);
    expect(positions(ambient.object)).toEqual(placed);
  });

  it('ふつうの設定では動き続ける', () => {
    const ambient = create(type, false);
    ambient.update(0, undefined);
    const placed = positions(ambient.object);
    ambient.update(0.05, undefined);
    expect(positions(ambient.object)).not.toEqual(placed);
  });
});
