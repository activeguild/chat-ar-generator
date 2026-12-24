import { describe, expect, it } from 'vitest';
import { editConfig, editUploads as uploads } from '../../../test/editConfig';
import { ALIGN_FIELDS, type AlignField, alignObjects, isAligned } from './alignObjects';
import type { Ar360Config } from './config';
import { draftErrors, objectPosition, setLayoutType } from './editing';

type ObjectSpec = Ar360Config['objects'][number];

/** 物ごとの上書きを足した設定（足りない分はそのまま） */
const withObjects = (...patches: Partial<ObjectSpec>[]): Ar360Config => ({
  ...editConfig,
  objects: editConfig.objects.map((o, i) => ({ ...o, ...patches[i] })),
});
const pick = (config: Ar360Config, key: keyof ObjectSpec) => config.objects.map((o) => o[key]);

describe('alignObjects', () => {
  it('選んだ物の大きさだけを、ほかの物に入れる', () => {
    const next = alignObjects(editConfig, 1, 'scale');
    expect(next.objects).toEqual([
      { shape: 'box', color: '#FF0000', label: 'A', scale: 2 },
      { shape: 'cone', color: '#00FF00', label: '', scale: 2, height: 1 },
      { shape: 'sphere', color: '#0000FF', label: 'C', scale: 2 },
      { shape: 'torus', color: '#FFFFFF', label: 'D', scale: 2 },
    ]);
    expect(next.layout).toBe(editConfig.layout);
  });

  it('形・色・揺れ方をそろえる', () => {
    expect(pick(alignObjects(editConfig, 2, 'shape'), 'shape')).toEqual(Array(4).fill('sphere'));
    expect(pick(alignObjects(editConfig, 2, 'color'), 'color')).toEqual(Array(4).fill('#0000FF'));
    const bouncing = withObjects({ motion: 'bounce' });
    expect(pick(alignObjects(bouncing, 0, 'motion'), 'motion')).toEqual(Array(4).fill('bounce'));
  });

  it('光らせる物も、光らせない物も手本にできる。光らせないときは項目ごと消す', () => {
    const glowing = withObjects({ glow: true });
    expect(pick(alignObjects(glowing, 0, 'glow'), 'glow')).toEqual(Array(4).fill(true));
    expect(alignObjects(glowing, 1, 'glow').objects.some((o) => 'glow' in o)).toBe(false);
  });

  it('周りを回らない物に合わせると、回っていた物の項目を消す', () => {
    const next = alignObjects(withObjects({}, {}, { orbit: 'fast' }), 0, 'orbit');
    expect(next.objects.some((o) => 'orbit' in o)).toBe(false);
  });

  it('向きは、3 つの軸と自転を一緒にそろえる', () => {
    const rotation = { x: 10, y: 20, z: 30 };
    const next = alignObjects(withObjects({ rotation, spin: false }), 0, 'rotation');
    expect(pick(next, 'rotation')).toEqual(Array(4).fill(rotation));
    expect(pick(next, 'spin')).toEqual(Array(4).fill(false));
  });

  it('高さは見えている高さでそろえ、「個別に指定」にする。並べ方を選び直すと段差が戻る', () => {
    const spiral: Ar360Config = {
      ...editConfig,
      layout: { type: 'spiral', distance: 5 },
      objects: editConfig.objects.map(({ height: _, ...o }) => o),
    };
    const next = alignObjects(spiral, 3, 'height');
    expect(pick(next, 'height')).toEqual([1.5, 1.5, 1.5, 1.5]);
    expect(next.layout).toEqual({ type: 'manual' });
    expect(pick(next, 'azimuth')).toEqual([0, 90, 180, 270]);
    expect(pick(next, 'distance')).toEqual([5, 5, 5, 5]);
    expect(setLayoutType(next, 'spiral')).toEqual(spiral);
  });

  it('どの項目をそろえても、場所・ラベル・はずれは変わらず、誤りも出ない', () => {
    const config: Ar360Config = {
      ...withObjects({ height: 2, scale: 1.5 }, {}, { decoy: true }, {}),
      layout: { type: 'manual' },
      features: { ...editConfig.features, findGame: true },
    };
    config.objects = config.objects.map((o, i) => ({ ...o, azimuth: i * 30, distance: i + 2 }));
    const fields = Object.keys(ALIGN_FIELDS) as AlignField[];
    const next = fields.reduce((c, field) => alignObjects(c, 0, field), config);
    for (const key of ['azimuth', 'distance', 'label', 'decoy'] as const) {
      expect(pick(next, key)).toEqual(pick(config, key));
    }
    expect(fields.every((field) => isAligned(next, 0, field))).toBe(true);
    expect(draftErrors(next, uploads, [])).toEqual([]);
  });

  it('「ばらばら」も見えている場所のまま高さがそろい、ぐるり一周を挟んで選び直しても段差が戻る', () => {
    const scattered: Ar360Config = {
      ...editConfig,
      layout: { type: 'scatter', distance: 5, seed: 1 },
      objects: editConfig.objects.map(({ height: _, ...o }) => o),
    };
    const places = (c: Ar360Config) => c.objects.map((_, i) => objectPosition(c, i));
    const before = places(scattered);
    const next = alignObjects(scattered, 2, 'height');
    places(next).forEach((at, i) => {
      expect(at.x).toBeCloseTo(before[i]?.x as number, 1);
      expect(at.z).toBeCloseTo(before[i]?.z as number, 1);
      expect(at.y).toBe(before[2]?.y);
    });
    const ring = setLayoutType(next, 'ring');
    expect(places(ring).map(({ y }) => y)).toEqual([0, 0, 0, 0]);
    expect(new Set(places(setLayoutType(ring, 'scatter')).map(({ y }) => y)).size).toBe(4);
  });

  it('高さ以外をそろえても、並べ方は変えない', () => {
    for (const field of ['shape', 'color', 'scale'] as const) {
      expect(alignObjects(editConfig, 1, field).layout).toEqual({ type: 'ring', distance: 6 });
    }
  });

  it.each([5, Number.NaN])('ほかの物の誤った大きさ（%s）も、そろえると直る', (scale) => {
    const config = withObjects({ scale: 1 }, {}, { scale });
    expect(draftErrors(config, uploads, [])).toHaveLength(1);
    expect(draftErrors(alignObjects(config, 0, 'scale'), uploads, [])).toEqual([]);
  });

  it('そろっていれば、同じ設定をそのまま返す（元に戻す分を作らない）', () => {
    const config = withObjects({ scale: 1 }, { scale: 1 });
    expect(alignObjects(config, 0, 'scale')).toBe(config);
  });
});

describe('isAligned', () => {
  it('設定に無い項目は、既定の値と同じとみなす', () => {
    const written = withObjects(
      { scale: 1, height: 0, glow: false, orbit: undefined, motion: 'float', spin: true },
      { scale: undefined, height: undefined, rotation: { x: 0, y: 0, z: 0 } },
    );
    for (const field of ['scale', 'height', 'glow', 'orbit', 'motion', 'rotation'] as const) {
      expect(isAligned(written, 2, field)).toBe(true);
    }
  });

  it('1 つでも違えば、そろっていない', () => {
    expect(isAligned(editConfig, 0, 'scale')).toBe(false);
    expect(isAligned(editConfig, 0, 'height')).toBe(false);
    expect(isAligned(editConfig, 0, 'shape')).toBe(false);
    expect(isAligned(withObjects({}, {}, {}, { spin: false }), 0, 'rotation')).toBe(false);
  });

  it('色は、大文字と小文字の違いを同じとみなす', () => {
    const config = withObjects(
      { color: '#ABCDEF' },
      { color: '#abcdef' },
      { color: '#AbCdEf' },
      { color: '#ABCDEF' },
    );
    expect(isAligned(config, 0, 'color')).toBe(true);
  });
});
