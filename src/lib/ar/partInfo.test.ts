import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPartInfo, INFO_HINT } from '../../../runtime/part-info.js';

// three には型定義を入れていないので、文字列で読み込む
const THREE_MODULE: string = 'three';
const THREE = await import(THREE_MODULE);

const WIDTH = 400;
const HEIGHT = 800;
let clock = 0;
const later = (ms: number) => {
  clock += ms;
};

const dock = () => document.querySelector('.hud-bottom') as HTMLElement;
const card = () => document.querySelector('.part-info') as HTMLElement | null;
const shownCard = () => (card()?.hidden === false ? card() : null);
const texts = () => [...(shownCard()?.querySelectorAll('h2, p') ?? [])].map((e) => e.textContent);
const hint = () => {
  const found = document.querySelector('.part-info-hint') as HTMLElement | null;
  return found?.hidden === false ? found.textContent : null;
};
const closeButton = () => card()?.querySelector('button') as HTMLButtonElement;

beforeEach(() => {
  clock = 10_000;
  document.body.innerHTML =
    '<div class="hud hud-bottom"><div class="note" id="note"></div><button id="snd"></button></div>';
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  // jsdom の canvas は描けないので、印の絵を描く呼び出しは受け流す
  const context = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? (() => {}),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
});
afterEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
});

type Spec = { x?: number; size?: number; info: { heading: string; text: string } };

/** かざす画像を正面 2 m（1 = 画像の幅 1 m）に見る場面 */
function scene({ distance = 2, showHint = true } = {}) {
  const camera = new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.01, 1000);
  camera.position.set(0, 0, distance);
  const anchor = new THREE.Group();
  const infos = createPartInfo(THREE, {
    camera,
    anchor,
    dock: dock(),
    viewport: () => ({ width: WIDTH, height: HEIGHT }),
    reduceMotion: true,
    showHint,
  });
  const add = ({ x = 0, size = 0.5, info }: Spec, solid = true, height = 1) => {
    const holder = new THREE.Group();
    holder.position.set(x, 0, 0);
    const body = new THREE.Group();
    body.scale.setScalar(size);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), new THREE.MeshBasicMaterial());
    body.add(mesh);
    holder.add(body);
    anchor.add(holder);
    const part = {
      spec: { info },
      settled: true,
      place: { holder, body, height: height as number | undefined },
    };
    infos.add(part, solid);
    return { part, mesh };
  };
  const marks = () => anchor.children.filter((c: { isSprite?: boolean }) => c.isSprite);
  return { camera, anchor, infos, add, marks };
}

const APPLE = { heading: 'りんご', text: '長野県で採れました' };
const PEAR = { heading: 'なし', text: '' };

/** 正面 2 m での、1（画像の幅）あたりの画素数 */
const PX = HEIGHT / 2 / Math.tan(Math.PI / 6) / 2;

describe('createPartInfo（押すと出る説明。part-tap-info.md）', () => {
  it('説明のある物が無ければ、印も案内もカードも作らない（R12）', () => {
    const { infos, marks } = scene();
    infos.update(0);
    expect(marks()).toEqual([]);
    expect(dock().children).toHaveLength(2);
    expect(infos.markAt(200, 400, 1000)).toBeNull();
    expect(infos.close()).toBe(false);
  });

  it('印は、形の右上・板の右上の角に出る（R2）', () => {
    const { infos, add } = scene();
    const shape = add({ info: APPLE });
    const board = add({ x: 0.4, info: PEAR }, false, 2);
    infos.update(0);
    // 形: 中心から大きさの 0.35 倍ずつ右上
    const off = 0.35 * 0.5 * PX;
    expect(infos.markAt(200 + off, 400 - off, 0)).toBe(shape.part);
    expect(infos.markAt(200, 400, 0)).toBeNull();
    // 板: 幅 0.5・高さは幅の 2 倍（1）の右上の角
    expect(infos.markAt(200 + (0.4 + 0.25) * PX, 400 - 0.5 * PX, 0)).toBe(board.part);
  });

  it.each([
    ['遠い', 20, 26],
    ['近い', 0.6, 52],
  ])('カメラが%sときも、印は 26〜52 px に収まる（R2）', (_, distance, px) => {
    const { infos, add, marks } = scene({ distance });
    add({ info: APPLE });
    infos.update(0);
    expect((marks()[0].scale.x * (PX * 2)) / distance).toBeCloseTo(px, 3);
  });

  it('印は物と一緒に動き、登場し終えるまで・中身を読み込むまで・カメラの後ろでは出ない（R2）', () => {
    const { infos, add, marks, camera } = scene();
    const { part } = add({ info: APPLE });
    const loading = add({ x: 1, info: PEAR }, false);
    loading.part.place.height = undefined;
    part.settled = false;
    infos.update(0);
    expect(marks().map((m: { visible: boolean }) => m.visible)).toEqual([false, false]);
    part.settled = true;
    part.place.holder.position.x = 0.3;
    infos.update(0);
    expect(marks()[0].visible).toBe(true);
    expect(marks()[0].position.x).toBeCloseTo(0.3);
    expect(marks()[1].visible).toBe(false);
    expect(infos.markAt(200 + PX, 400, 60)).not.toBe(loading.part);
    camera.position.z = -1;
    infos.update(0);
    expect(marks()[0].visible).toBe(false);
  });

  it('印のまわりは、渡した幅までを当たりにし、重なったら近いほうを選ぶ（R3）', () => {
    const { infos, add, marks } = scene();
    const a = add({ info: APPLE });
    const b = add({ x: 0.15, info: PEAR });
    infos.update(0);
    const off = 0.35 * 0.5 * PX;
    const radius = (marks()[0].scale.x * PX) / 2;
    const [x, y] = [200 + off, 400 - off];
    expect(infos.markAt(x - radius - 20, y, 22)).toBe(a.part);
    expect(infos.markAt(x - radius - 30, y, 22)).toBeNull();
    expect(infos.markAt(x + 0.1 * PX, y, 22)).toBe(b.part);
  });

  it('当たった物から、説明のある物を探す（R3）', () => {
    const { infos, add } = scene();
    const { part, mesh } = add({ info: APPLE });
    expect(infos.targets()).toEqual([part.place.body]);
    expect(infos.partOf(mesh)).toBe(part);
    expect(infos.partOf(new THREE.Mesh())).toBeNull();
    expect(infos.partOf(undefined)).toBeNull();
  });

  it('押すと見出し・文・「閉じる」を出し、別の物で入れ替わる。文が空なら見出しだけ（R3）', () => {
    const { infos, add } = scene();
    const a = add({ info: APPLE });
    const b = add({ x: 1, info: PEAR });
    expect(shownCard()).toBeNull();
    infos.open(a.part);
    expect(texts()).toEqual(['りんご', '長野県で採れました']);
    expect(card()?.getAttribute('role')).toBe('dialog');
    expect(
      document.getElementById(card()?.getAttribute('aria-labelledby') ?? '')?.textContent,
    ).toBe('りんご');
    expect(document.activeElement).toBe(closeButton());
    infos.open(b.part);
    expect(texts()).toEqual(['なし']);
    expect(document.querySelectorAll('.part-info')).toHaveLength(1);
  });

  it('文の中の HTML は、文字のまま出す', () => {
    const { infos, add } = scene();
    infos.open(add({ info: { heading: '<b>a</b>', text: '<img src=x>' } }).part);
    expect(texts()).toEqual(['<b>a</b>', '<img src=x>']);
    expect(card()?.querySelector('img, b')).toBeNull();
  });

  it('「閉じる」は出てから 0.4 秒は効かず、その後は閉じる（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    later(399);
    closeButton().click();
    expect(shownCard()).not.toBeNull();
    later(1);
    closeButton().click();
    expect(shownCard()).toBeNull();
  });

  it('閉じてから 0.4 秒は、画面を押しても何も起きないようにする（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    expect(infos.settling()).toBe(false);
    later(1000);
    expect(infos.close()).toBe(true);
    expect(infos.settling()).toBe(true);
    later(399);
    expect(infos.settling()).toBe(true);
    later(1);
    expect(infos.settling()).toBe(false);
    expect(infos.close()).toBe(false);
  });

  it('何も無い所を続けて押した 2 回目では閉じない（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    later(100);
    expect(infos.close()).toBe(true);
    expect(shownCard()).not.toBeNull();
  });

  it('Esc で閉じる。ほかのキーでは閉じない（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(shownCard()).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(shownCard()).toBeNull();
  });

  it('開いている間だけ、かざす案内を隠す印を body に付ける（R5）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    expect(document.body.classList.contains('info-open')).toBe(true);
    later(1000);
    infos.close();
    expect(document.body.classList.contains('info-open')).toBe(false);
  });

  it('物が見えていて 1 度も開いていない間だけ、押せることを案内する（R6）', () => {
    const { infos, add, anchor } = scene();
    const { part } = add({ info: APPLE });
    expect(hint()).toBeNull();
    infos.update(0);
    expect(hint()).toBe(INFO_HINT);
    expect(INFO_HINT).toBe('「＋」の付いた物を押すと、説明が出ます');
    anchor.visible = false;
    infos.update(0);
    expect(hint()).toBeNull();
    anchor.visible = true;
    infos.open(part);
    infos.update(0);
    expect(hint()).toBeNull();
    later(1000);
    infos.close();
    infos.update(0);
    expect(hint()).toBeNull();
  });

  it('編集画面では案内を出さない（R9）', () => {
    const { infos, add, marks } = scene({ showHint: false });
    add({ info: APPLE });
    infos.update(0);
    expect(hint()).toBeNull();
    expect(marks()[0].visible).toBe(true);
  });

  it('視差効果を減らす設定でなければ、印がゆっくり大きさを変える', () => {
    const camera = new THREE.PerspectiveCamera(60, WIDTH / HEIGHT, 0.01, 1000);
    camera.position.set(0, 0, 2);
    const anchor = new THREE.Group();
    const infos = createPartInfo(THREE, {
      camera,
      anchor,
      dock: dock(),
      viewport: () => ({ width: WIDTH, height: HEIGHT }),
      reduceMotion: false,
      showHint: true,
    });
    const body = new THREE.Group();
    anchor.add(body);
    infos.add({ spec: { info: APPLE }, settled: true, place: { body, height: 1 } }, true);
    const sizes = [0, 0.4, 0.8, 1.2].map((time) => {
      infos.update(time);
      return anchor.children.at(-1).scale.x * PX;
    });
    expect(new Set(sizes).size).toBeGreaterThan(1);
    for (const size of sizes) expect(size).toBeLessThanOrEqual(52);
  });
});
