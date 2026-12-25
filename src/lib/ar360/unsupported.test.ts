import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAr360 } from '../../../runtime/ar360.js';
import { editConfig } from '../../../test/editConfig';
import type { Ar360Config } from './config';
import { renderAr360Page } from './page';

const TEXT =
  '3D を表示できないため、この AR は体験できません。開き直すか、別のブラウザ・端末で開いてください';
const failure = new Error('Error creating WebGL context.');
// 3D を準備できない端末の three.js（WebGLRenderer を作ると例外になる）
const THREE = {
  WebGLRenderer: class {
    constructor() {
      throw failure;
    }
  },
};
const go = () => document.getElementById('go') as HTMLButtonElement;

const blocks = [
  { type: 'heading' as const, text: '夜の森', size: 'large' as const },
  { type: 'button' as const, text: '始める' },
  { type: 'share' as const, text: '友だちに教える' },
];

function open(search = '', background: Ar360Config['background'] = editConfig.background) {
  window.history.replaceState(null, '', `/ar/p1/${search}`);
  const html = renderAr360Page({
    ...editConfig,
    background,
    lp: { ...editConfig.lp, background: { type: 'blurredPanorama' }, blocks },
  });
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  startAr360(THREE, JSON.parse(document.getElementById('ar-config')?.textContent ?? ''));
}

beforeEach(() => {
  // jsdom には無い
  window.matchMedia = vi.fn(() => ({ matches: false })) as never;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  Reflect.deleteProperty(window, 'matchMedia');
  Reflect.deleteProperty(navigator, 'share');
});

describe('3D を準備できない端末（ar360-unsupported-device.md）', () => {
  it.each(['', '?mode=experience'])(
    '開いてすぐ、開始ボタンのすぐ下に理由を出し、原因をコンソールに残す（R1・R4。%s）',
    (search) => {
      open(search);
      const guide = go().nextElementSibling;
      expect(guide?.textContent).toBe(TEXT);
      expect(guide?.getAttribute('role')).toBe('alert');
      expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
      expect(console.error).toHaveBeenCalledWith(failure);
    },
  );

  it.each([
    [{ type: 'scene', scene: 'sakura-day' }, 'url("./scene-sakura-day-preview.jpg")'],
    // 粗い景色の無い背景（アップロードした画像）は、元の画像を敷く
    [{ type: 'image', file: 'image-1.jpg' }, 'url("image-1.jpg")'],
  ] as const)('LP の後ろの、ぼかした景色は見せる（%o）', (background, expected) => {
    open('', background);
    expect(document.getElementById('lpPano')?.style.backgroundImage).toBe(expected);
  });

  it.each(['', '?mode=experience'])(
    'LP は出したまま、開始ボタンだけ押せないままにし、共有はできる（R2・R4。%s）',
    async (search) => {
      const share = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      open(search);
      expect(document.getElementById('start')?.style.display).toBe('');
      expect(go().disabled).toBe(true);
      document.querySelector<HTMLButtonElement>('.lp-share button')?.click();
      expect(share.mock.calls).toEqual([[{ title: document.title, url: window.location.href }]]);
      await Promise.resolve();
      expect(document.querySelector('.lp-unsupported')?.textContent).toBe(TEXT);
    },
  );
});
