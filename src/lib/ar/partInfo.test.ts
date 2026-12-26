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
const nameOf = (found: Element) => found.getAttribute('aria-label') ?? found.textContent;
const isShown = (found: Element) => found.closest('[hidden]') === null;
const button = (text: string) =>
  [...(card()?.querySelectorAll('button') ?? [])].find(
    (found) => nameOf(found) === text && isShown(found),
  ) as HTMLButtonElement;
const closeButton = () => button('閉じる');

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

type Spec = {
  x?: number;
  size?: number;
  info: { heading: string; text: string; photo?: string };
};

/** かざす画像を正面 2 m（1 = 画像の幅 1 m）に見る場面 */
type Options = {
  distance?: number;
  showHint?: boolean;
  isShown?: () => boolean;
  hintsBehind?: boolean;
  onStep?: (part: unknown) => void;
  pointAt?: (part: unknown, cardTop: number) => void;
  isStray?: (click: Event) => boolean;
  steps?: boolean;
};
function scene({ distance = 2, showHint = true, ...options }: Options = {}) {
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
    ...options,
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
  it('写真のプレビューなど、先に働いた Esc と、押し続けた分では閉じない（ar360-tap-info.md の R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    const press = (init: KeyboardEventInit = {}) =>
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init });
    const handled = press();
    handled.preventDefault();
    window.dispatchEvent(handled);
    window.dispatchEvent(press({ repeat: true }));
    expect(texts()).toEqual(['りんご', '長野県で採れました']);
    window.dispatchEvent(press());
    expect(shownCard()).toBeNull();
  });

  it('steps が false なら、2 つ以上でも番号・「前へ」「次へ」を出さず、向きも知らせない（find-game-info.md の R4）', () => {
    const pointAt = vi.fn();
    const { infos, add } = scene({ steps: false, pointAt });
    const { part } = add({ info: APPLE });
    add({ x: 1, info: PEAR });
    infos.open(part);
    infos.update(0);
    expect(texts()).toEqual(['りんご', '長野県で採れました']);
    expect([button('前へ'), button('次へ')]).toEqual([undefined, undefined]);
    expect((document.querySelector('.part-info-where') as HTMLElement).hidden).toBe(true);
    expect(pointAt).not.toHaveBeenCalled();
  });

  it('hide は、出た直後でも閉じる（クリアのカードに重ねない。find-game-info.md の R7）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    infos.hide();
    expect([shownCard(), infos.isOpen()]).toEqual([null, false]);
  });

  it('takeFocus が false なら、開いてもフォーカスを移さない（find-game-info.md の R11）', () => {
    const { infos, add } = scene();
    const { part } = add({ info: APPLE });
    infos.open(part, false);
    expect([shownCard() !== null, document.activeElement]).toEqual([true, document.body]);
    infos.open(part);
    expect(document.activeElement).toBe(closeButton());
  });

  it('isShown が false の間は印と案内を隠し、印を押せない（ar360-tap-info.md の R2・R6）', () => {
    let shown = true;
    const { infos, add, marks } = scene({ isShown: () => shown });
    const { part } = add({ info: APPLE });
    const off = 0.35 * 0.5 * PX;
    infos.update(0);
    expect([marks()[0].visible, hint()]).toEqual([true, INFO_HINT]);
    expect(infos.markAt(200 + off, 400 - off, 0)).toBe(part);
    shown = false;
    infos.update(0);
    expect([marks()[0].visible, hint()]).toEqual([false, null]);
    expect(infos.markAt(200 + off, 400 - off, 0)).toBeNull();
  });

  it('hintsBehind なら、登場し終えた物がカメラの後ろにあっても案内を出す（ar360-tap-info.md の R6）', () => {
    const behind = { distance: -2 };
    const plain = scene(behind);
    plain.add({ info: APPLE });
    plain.infos.update(0);
    expect(hint()).toBeNull();
    document.querySelector('.part-info-hint')?.remove();
    const { infos, add, marks } = scene({ ...behind, hintsBehind: true });
    const { part } = add({ info: APPLE });
    part.settled = false;
    infos.update(0);
    expect(hint()).toBeNull();
    part.settled = true;
    infos.update(0);
    expect([marks()[0].visible, hint()]).toEqual([false, INFO_HINT]);
  });

  it('銀色の面で隠れている間は印を出さず、「次へ」でも飛ばす（part-scratch.md の R6）', () => {
    vi.useFakeTimers();
    const { infos, add, marks } = scene();
    const { part } = add({ info: APPLE });
    const hidden: object = add({ info: PEAR }).part;
    Object.assign(hidden, { covered: true });
    infos.update(0);
    expect(marks().map((mark: { visible: boolean }) => mark.visible)).toEqual([true, false]);
    infos.open(part);
    const next = [...document.querySelectorAll('button')].find((b) => b.textContent === '次へ');
    const heading = () => document.querySelector('.part-info h2')?.textContent;
    vi.advanceTimersByTime(1000);
    next?.click();
    expect(heading()).toBe('りんご');
    Object.assign(hidden, { covered: false });
    infos.update(1);
    expect(marks().map((mark: { visible: boolean }) => mark.visible)).toEqual([true, true]);
    next?.click();
    expect(heading()).toBe('なし');
    vi.useRealTimers();
  });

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
    // ほかの部品に隠れない
    expect(marks()[0].material.depthTest).toBe(false);
    expect(marks()[0].renderOrder).toBeGreaterThan(0);
  });

  it('印の丸は絵の端まで描く（余白があると、見える大きさが 26 px を下回る。R2）', () => {
    const arc = vi.fn();
    const context: Record<string, unknown> = { arc };
    for (const name of ['beginPath', 'fill', 'stroke', 'fillRect']) context[name] = () => {};
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(context as never);
    const { add, marks } = scene();
    add({ info: APPLE });
    const { width } = marks()[0].material.map.image;
    const [x, y, radius] = arc.mock.calls[0] as number[];
    expect([x, y]).toEqual([width / 2, width / 2]);
    expect((radius as number) + (context.lineWidth as number) / 2).toBe(width / 2);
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

  describe('押した所の説明のある物を決める（R3・R7）', () => {
    /** 「＋」の印から離れた所（形の左下）を、正面から押す */
    const FAR = [200 - 0.2 * PX, 400 + 0.2 * PX] as const;
    const never = () => false;
    type Hit = { object: unknown; distance: number; uv?: { x: number; y: number } };
    /** 説明の無い部品 */
    const plain = (spec: object = {}, material: object = {}) => {
      const holder = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      holder.add(mesh);
      return { part: { spec, place: { holder, body: holder } }, mesh };
    };
    const setup = () => {
      const made = scene();
      const apple = made.add({ info: APPLE });
      const star = plain();
      const video = plain({ type: 'video', fitImage: true });
      const parts = [apple.part, star.part, video.part];
      made.infos.update(0);
      const press = (
        hits: Hit[],
        [x, y]: readonly [number, number] = FAR,
        isButton: (hit: Hit) => boolean = never,
      ) => made.infos.pressed({ hits, parts, x, y, margin: 22, isButton }).part;
      const off = 0.35 * 0.5 * PX;
      const mark = [200 + off, 400 - off] as const;
      const radius = (made.marks()[0].scale.x * PX) / 2;
      const besideMark = [mark[0] + radius + 10, mark[1]] as const;
      return { ...made, apple, star, video, press, mark, besideMark };
    };

    it('いちばん手前が説明のある物なら、それを選ぶ。何にも当たらなければ選ばない', () => {
      const { apple, star, press } = setup();
      const hit = { object: apple.mesh, distance: 1 };
      expect(press([hit, { object: star.mesh, distance: 1.5 }])).toBe(apple.part);
      expect(press([])).toBeNull();
      expect(press([{ object: new THREE.Mesh(), distance: 1 }])).toBeNull();
    });

    it('銀色の面で隠れている物の説明は、同じ高さに重ねた文字を押しても選ばない（part-scratch.md の R6）', () => {
      const { apple, star, press } = setup();
      const hits = [
        { object: star.mesh, distance: 1 },
        { object: apple.mesh, distance: 1 },
      ];
      expect(press(hits)).toBe(apple.part);
      Object.assign(apple.part, { covered: true });
      expect(press(hits)).toBeNull();
    });

    it('手前に説明の無い物があれば、後ろの物も、印のまわりのゆとりも使わない', () => {
      const { apple, star, press, mark, besideMark } = setup();
      const front = { object: star.mesh, distance: 1 };
      expect(press([front, { object: apple.mesh, distance: 1.5 }])).toBeNull();
      expect(press([], besideMark)).toBe(apple.part);
      expect(press([front], besideMark)).toBeNull();
      // 印そのものは、いつも手前に見えている
      expect(press([front], mark)).toBe(apple.part);
    });

    it('手に取る物として、文字と、かざした画像と同じ地を除いた、いちばん手前の部品を返す（part-pick-up.md の R6）', () => {
      const { infos, star, video } = setup();
      const photo = plain({ type: 'image' });
      const text = plain({ type: 'text' });
      const parts = [star.part, video.part, photo.part, text.part];
      const at = (...meshes: unknown[]) =>
        infos.frontPart(
          meshes.map((object, i) => ({ object, distance: 1 + i })),
          parts,
        );
      expect(at(photo.mesh, star.mesh)).toBe(photo.part);
      expect(at(text.mesh, photo.mesh)).toBe(photo.part);
      expect(at(video.mesh, star.mesh)).toBe(star.part);
      expect(at(text.mesh)).toBeNull();
      expect(at()).toBeNull();
    });

    it('チャットで直す部品は、文字も数えたいちばん上の部品。無ければ、画像全体に重ねた動画にする（chat-point-part.md の R5）', () => {
      const { infos, apple, star, video, mark, besideMark } = setup();
      const text = plain({ type: 'text' });
      const parts = [apple.part, star.part, video.part, text.part];
      const at = (meshes: unknown[], [x, y]: readonly [number, number] = FAR) =>
        infos.touchedPart({
          hits: meshes.map((object, i) => ({ object, distance: 1 + i })),
          parts,
          x,
          y,
          margin: 22,
        });
      expect(at([text.mesh, star.mesh, video.mesh])).toBe(text.part);
      expect(at([video.mesh, star.mesh])).toBe(star.part);
      expect(at([video.mesh])).toBe(video.part);
      // 画像に寝かせた文字と写真は、当たった順ではなく、上に描かれるほう（後の部品）が見える
      const [photo, title] = [plain({ type: 'image' }), plain({ type: 'text' })];
      parts.push(photo.part, title.part);
      for (const { mesh } of [photo, title]) mesh.geometry.computeBoundingSphere();
      const flat = [photo.mesh, title.mesh].map((object) => ({ object, distance: 1 }));
      expect(infos.touchedPart({ hits: flat, parts, x: FAR[0], y: FAR[1], margin: 22 })).toBe(
        title.part,
      );
      expect(at([new THREE.Mesh()])).toBeNull();
      expect(at([])).toBeNull();
      // 「＋」の印は、いつも手前に見える。まわりのゆとりは、ほかの部品が無い所だけで使う
      expect(at([star.mesh], mark)).toBe(apple.part);
      expect(at([star.mesh], besideMark)).toBe(star.part);
      expect(at([video.mesh], besideMark)).toBe(apple.part);
    });

    it('同じ面で重なる板は、上に描かれるほうを手前とみなす（part-pick-up.md の R6）', () => {
      const { infos } = setup();
      const board = (z: number) => {
        const made = plain({ type: 'image' });
        made.mesh.geometry.computeBoundingSphere();
        made.mesh.position.z = z;
        made.mesh.updateWorldMatrix(true, false);
        return made;
      };
      const front = (a: ReturnType<typeof board>, b: ReturnType<typeof board>, gap = 0) => {
        const hits = [
          { object: a.mesh, distance: 1 },
          { object: b.mesh, distance: 1 + gap },
        ];
        return infos.frontPart(hits, [a.part, b.part]) === a.part ? 'a' : 'b';
      };
      const [far, near, last] = [board(0), board(0.1), board(0.1)];
      expect([front(far, near), front(near, far)]).toEqual(['b', 'a']);
      expect([front(near, last), front(last, near)]).toEqual(['b', 'a']);
      // 少しでも手前にあれば、後に描かれる板よりそちらが見える
      expect(front(far, near, 0.0005)).toBe('a');
      // 中心がカメラの後ろにある板は、いちばん手前として最後に描かれる
      expect([front(near, board(3)), front(board(3), near)]).toEqual(['b', 'a']);
      far.mesh.renderOrder = 1;
      expect([front(far, near), front(near, far)]).toEqual(['a', 'b']);
      // 描く順のために決めた中心（image-tracking.js の sortAt）があれば、それで比べる
      const sorted = board(0);
      sorted.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0.5), 1);
      expect(front(near, sorted)).toBe('b');
    });

    it('塗り重ねる板は、動いて奥行きが入れ替わっても、上に塗ったほうを手前とみなす（part-pick-up.md の R6）', () => {
      const { infos } = setup();
      const board = (renderOrder: number, { z = 0, at = null as object | null } = {}) => {
        const made = plain({ type: 'image', z });
        Object.assign(made.part.place, { layer: { at } });
        Object.assign(made.mesh, { renderOrder });
        made.mesh.material.depthWrite = false;
        made.mesh.geometry.computeBoundingSphere();
        return made;
      };
      const front = (a: ReturnType<typeof board>, b: ReturnType<typeof board>) => {
        const hits = [
          { object: a.mesh, distance: 1 },
          { object: b.mesh, distance: 1.1 },
        ];
        return infos.frontPart(hits, [a.part, b.part]) === a.part ? 'a' : 'b';
      };
      expect([front(board(1), board(2)), front(board(2), board(1))]).toEqual(['b', 'a']);
      const at = { x: 0, y: 0, z: 0.1 };
      expect(front(board(1, { z: 0.1, at }), board(2, { z: 0.1, at }))).toBe('b');
      expect(front(board(1, { z: 0.2, at }), board(2, { z: 0.1, at }))).toBe('a');
      const moving = board(2);
      moving.mesh.material.depthWrite = true;
      expect(front(board(1), moving)).toBe('a');
      // 奥行きだけを書く、見えない板は数えない
      const seal = board(9);
      seal.mesh.material.colorWrite = false;
      expect(infos.frontPart([{ object: seal.mesh, distance: 1 }], [seal.part])).toBeNull();
    });

    it('手前にあれば、手に取れない部品でも返し、透明な所はその後ろを返す（part-pick-up.md の R6）', () => {
      const { infos } = setup();
      const photo = plain({ type: 'image' });
      const at = (front: ReturnType<typeof plain>) =>
        infos.frontPart(
          [
            { object: front.mesh, distance: 1 },
            { object: photo.mesh, distance: 2 },
          ],
          [front.part, photo.part],
        );
      for (const type of ['card', 'video', 'link', 'slides', 'character']) {
        const front = plain({ type, fitImage: false });
        expect(at(front)).toBe(front.part);
      }
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
        drawImage: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as never);
      const image = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
      const clear = plain({ type: 'image' }, { map: { image } });
      const hits = [
        { object: clear.mesh, distance: 1, uv: { x: 0.5, y: 0.5 } },
        { object: photo.mesh, distance: 2 },
      ];
      expect(infos.frontPart(hits, [clear.part, photo.part])).toBe(photo.part);
      const touch = { hits, parts: [clear.part, photo.part], x: FAR[0], y: FAR[1], margin: 22 };
      expect(infos.touchedPart(touch)).toBe(photo.part);
    });

    it('いちばん手前がボタンでも説明のある物でもない物かを伝える（開いている説明を閉じるだけにする）', () => {
      const { infos, apple, star } = setup();
      const front = { object: star.mesh, distance: 1 };
      const behind = { object: apple.mesh, distance: 2 };
      const plainAt = (hits: Hit[], isButton: (hit: Hit) => boolean = never) =>
        infos.pressed({
          hits,
          parts: [apple.part, star.part],
          x: FAR[0],
          y: FAR[1],
          margin: 22,
          isButton,
        }).plain;
      expect(plainAt([front, behind])).toBe(true);
      expect(plainAt([front, behind], (hit) => hit === front)).toBe(false);
      expect(plainAt([behind, front])).toBe(false);
      expect(plainAt([])).toBe(false);
    });

    it('押したボタンに当たったものを返す。同じ面の地や、透明な角に当たったものは返さない', () => {
      const { infos, apple, star } = setup();
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
        drawImage: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as never);
      const image = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
      const corner = plain({ type: 'link' }, { map: { image } });
      const press = (hits: Hit[], buttons: Hit[]) =>
        infos.pressed({
          hits,
          parts: [apple.part, star.part, corner.part],
          x: FAR[0],
          y: FAR[1],
          margin: 22,
          isButton: (hit: Hit) => buttons.includes(hit),
        }).button;
      const ground = { object: star.mesh, distance: 1 };
      const boardOf = (buttons: object[]) => {
        const mesh = new THREE.Mesh();
        mesh.userData = { buttons };
        star.part.place.holder.add(mesh);
        return mesh;
      };
      const button = { object: boardOf([{}]), distance: 1 + 1e-9 };
      const far = { object: boardOf([{}]), distance: 2 };
      const clear = { object: corner.mesh, distance: 0.5, uv: { x: 0, y: 0 } };
      expect(press([ground, button], [button])).toBe(button);
      // 手前に説明の無い物があっても、閉じているときは後ろのボタンを押せる（いままでどおり）
      expect(press([ground, far], [far])).toBe(far);
      expect(press([clear, far], [clear, far])).toBe(far);
      expect(press([clear], [clear])).toBeNull();
      // 手前の板（解説カードなど）のボタンでない所を押したときは、その後ろのボタンに届かない
      const board = boardOf([]);
      expect(press([ground, { object: board, distance: 1.5 }, far], [far])).toBeNull();
      expect(press([{ object: board, distance: 1 }, button], [button])).toBe(button);
      const near = { object: button.object, distance: 1.5 };
      expect(press([ground, { object: board, distance: 1.5 }, near], [near])).toBe(near);
      // 説明のある物が手前なら、後ろのボタンは押さない
      expect(press([{ object: apple.mesh, distance: 1 }, far], [far])).toBeNull();
      expect(press([], [])).toBeNull();
    });

    it('画像全体に重ねた動画は地とみなし、説明のある物を隠さない', () => {
      const { apple, video, press, besideMark } = setup();
      const back = { object: video.mesh, distance: 1 };
      expect(press([back], besideMark)).toBe(apple.part);
      expect(press([back, { object: apple.mesh, distance: 1.5 }])).toBe(apple.part);
    });

    it('同じ面に重なったときは、どちらに先に当たっても、ボタン・説明のある物の順に優先する', () => {
      const { apple, star, press } = setup();
      const board = { object: apple.mesh, distance: 1 };
      const other = { object: star.mesh, distance: 1 + 1e-9 };
      const isButton = (hit: Hit) => hit === other;
      expect(press([board, other], FAR, isButton)).toBeNull();
      expect(press([other, board])).toBe(apple.part);
      // ボタンが後ろに離れていれば、手前の説明のある物
      const behind = { object: star.mesh, distance: 1.01 };
      expect(press([board, behind], FAR, (hit) => hit === behind)).toBe(apple.part);
    });

    it('画像の透明な所は、押した物に数えない', () => {
      const { infos, add, marks } = scene();
      const front = add({ info: APPLE }, false);
      const back = add({ x: 5, info: PEAR }, false);
      // 左半分だけが不透明な、4 × 2 の画像
      const read = vi.fn(() => ({
        data: new Uint8ClampedArray(
          [0, 1].flatMap(() => [255, 255, 0, 0].flatMap((a) => [9, 9, 9, a])),
        ),
      }));
      const draw = vi.fn();
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
        drawImage: draw,
        getImageData: read,
      } as never);
      const image = Object.assign(new Image(), { width: 4, height: 2 });
      front.mesh.material.map = new THREE.Texture(image);
      infos.update(0);
      expect(marks()).toHaveLength(2);
      const press = (x: number) =>
        infos.pressed({
          hits: [
            { object: front.mesh, distance: 1, uv: { x, y: 0.5 } },
            { object: back.mesh, distance: 2, uv: { x: 0.5, y: 0.5 } },
          ],
          parts: [front.part, back.part],
          x: FAR[0],
          y: FAR[1],
          margin: 22,
          isButton: never,
        }).part;
      expect(press(0.2)).toBe(front.part);
      expect(press(0.8)).toBe(back.part);
      expect(press(1)).toBe(back.part);
      // 画素を読むのは、画像ごとに 1 度だけ
      expect(read).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['吹き出しやカードの板', 'character', true],
      ['文字の板', 'text', false],
    ])('%sの透明な所の扱い', (_, type, seeThrough) => {
      const { infos, add } = scene();
      const apple = add({ info: APPLE });
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
        drawImage: vi.fn(),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as never);
      const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
      const front = plain({ type }, { map: { image: canvas } });
      const found = infos.pressed({
        hits: [
          { object: front.mesh, distance: 1, uv: { x: 0.5, y: 0.5 } },
          { object: apple.mesh, distance: 2 },
        ],
        parts: [front.part, apple.part],
        x: FAR[0],
        y: FAR[1],
        margin: 22,
        isButton: never,
      }).part;
      expect(found).toBe(seeThrough ? apple.part : null);
    });

    it.each([
      ['緑の背景', [0, 255, 0, 255], true],
      ['人の写っている所', [200, 160, 140, 255], false],
      ['まだ映っていない所', [0, 0, 0, 0], true],
    ])('グリーンスクリーンの動画は、押したときの%sを見て決める', (_, pixel, seeThrough) => {
      const { infos, add } = scene();
      const apple = add({ info: APPLE });
      const draw = vi.fn();
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
        drawImage: draw,
        getImageData: () => ({ data: new Uint8ClampedArray(pixel) }),
      } as never);
      const video = document.createElement('video');
      Object.defineProperties(video, { videoWidth: { value: 100 }, videoHeight: { value: 200 } });
      const front = plain({ type: 'character' }, { userData: { greenScreen: video } });
      const press = () =>
        infos.pressed({
          hits: [
            { object: front.mesh, distance: 1, uv: { x: 0.25, y: 0.75 } },
            { object: apple.mesh, distance: 2 },
          ],
          parts: [front.part, apple.part],
          x: FAR[0],
          y: FAR[1],
          margin: 22,
          isButton: never,
        }).part;
      expect(press()).toBe(seeThrough ? apple.part : null);
      press();
      // 動く映像なので、押すたびに押した所の画素を読む
      expect(draw).toHaveBeenCalledTimes(2);
      expect(draw).toHaveBeenLastCalledWith(video, 25, 50, 1, 1, 0, 0, 1, 1);
    });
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

  it('開いている間だけ isOpen が true になる（押している途中に閉じたかを見る。R4）', () => {
    const { infos, add } = scene();
    const { part } = add({ info: APPLE });
    expect(infos.isOpen()).toBe(false);
    infos.open(part);
    expect(infos.isOpen()).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(infos.isOpen()).toBe(false);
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

  it('出てから 0.4 秒も、画面を押して別の物やリンクが開かないようにする（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    later(399);
    expect(infos.settling()).toBe(true);
    later(1);
    expect(infos.settling()).toBe(false);
  });

  it('閉じてから 0.4 秒は、画面を押しても何も起きないようにする（R4）', () => {
    const { infos, add } = scene();
    infos.open(add({ info: APPLE }).part);
    later(1000);
    expect(infos.settling()).toBe(false);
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
    // 遠くで小さくなっても、動きで下限を割らない（R2）
    camera.position.z = 20;
    for (const time of [0, 0.4, 0.8, 1.2, 1.6, 2]) {
      infos.update(time);
      expect((anchor.children.at(-1).scale.x * PX) / 10).toBeGreaterThanOrEqual(25.999);
    }
  });

  describe('写真（info-photo.md）', () => {
    const PLANT = { heading: '工場', text: '1965 年に建てました', photo: 'image-1.jpg' };
    const photo = () => shownCard()?.querySelector('img') ?? null;
    const order = () =>
      [...(shownCard()?.querySelectorAll('h2, img, p') ?? [])].map((e) => e.tagName);
    /** 作られた img（読み始めたもの）の src */
    function watchImages() {
      const made: HTMLImageElement[] = [];
      const create = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
        const node = create(tag);
        if (tag === 'img') made.push(node as HTMLImageElement);
        return node;
      }) as typeof document.createElement);
      return () => made.map((img) => img.getAttribute('src'));
    }

    it('見出し・写真・文の順に出し、見出しで読み上げる。文が空なら見出しと写真だけ（R2）', () => {
      const { infos, add } = scene();
      const { part } = add({ info: PLANT });
      const bare = add({ info: { ...PLANT, text: '' } });
      infos.open(part);
      expect(order()).toEqual(['H2', 'IMG', 'P']);
      expect(card()?.classList.contains('with-photo')).toBe(true);
      expect(photo()?.getAttribute('src')).toBe('./image-1.jpg');
      expect(photo()?.alt).toBe('工場の写真');
      expect(photo()?.draggable).toBe(false);
      infos.open(bare.part);
      expect(order()).toEqual(['H2', 'IMG']);
    });

    it('見出しの高さを測って渡す（折り返した分だけ写真を縮め、文を見せる。R2）', () => {
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.tagName === 'H2' && this.closest('[hidden]') === null ? 84 : 0;
      });
      const { infos, add } = scene();
      infos.open(add({ info: PLANT }).part);
      expect(card()?.style.getPropertyValue('--heading')).toBe('84px');
    });

    it('登場した後に 1 度だけ先に読む。登場する前・写真の無い説明では読まない（R4）', () => {
      const loaded = watchImages();
      const { infos, add } = scene();
      const { part } = add({ info: PLANT });
      add({ x: 1, info: APPLE });
      part.settled = false;
      infos.update(0);
      expect(loaded()).toEqual([]);
      part.settled = true;
      infos.update(0);
      infos.update(0);
      expect(loaded()).toEqual(['./image-1.jpg']);
      infos.open(part);
      expect(loaded()).toEqual(['./image-1.jpg']);
    });

    it('まだ開けない物（見つける前）でも、登場していれば先に読む（R4・R5）', () => {
      const loaded = watchImages();
      const { infos, add } = scene();
      const part: { settled: boolean; arrived?: boolean } = add({ info: PLANT }).part;
      Object.assign(part, { settled: false, arrived: false });
      infos.update(0);
      expect(loaded()).toEqual([]);
      part.arrived = true;
      infos.update(0);
      expect(loaded()).toEqual(['./image-1.jpg']);
    });

    it('読めなければ見出しと文だけにし、次に開いたときに読み直す（R4）', () => {
      const loaded = watchImages();
      const { infos, add } = scene();
      const { part } = add({ info: PLANT });
      infos.update(0);
      infos.open(part);
      photo()?.dispatchEvent(new Event('error'));
      expect(order()).toEqual(['H2', 'P']);
      expect(card()?.classList.contains('with-photo')).toBe(false);
      infos.update(0);
      infos.update(0);
      expect(loaded()).toHaveLength(1);
      infos.hide();
      infos.open(part);
      expect(order()).toEqual(['H2', 'IMG', 'P']);
      expect(loaded()).toHaveLength(2);
    });

    it('開く前に読めなかった写真も、開いたときに読み直す（R4）', () => {
      const loaded = watchImages();
      const { infos, add } = scene();
      const { part } = add({ info: PLANT });
      infos.update(0);
      const first = vi.mocked(document.createElement).mock.results.at(-1)?.value;
      (first as HTMLImageElement).dispatchEvent(new Event('error'));
      infos.update(0);
      expect(loaded()).toHaveLength(1);
      infos.open(part);
      expect(loaded()).toHaveLength(2);
      expect(photo()).not.toBeNull();
    });

    it('「次へ」「前へ」で替わると、写真も替わる（R5）', () => {
      const { infos, add } = scene();
      const { part } = add({ info: PLANT });
      add({ x: 1, info: APPLE });
      infos.update(0);
      infos.open(part);
      later(1000);
      button('次へ').click();
      expect(order()).toEqual(['H2', 'P']);
      later(1000);
      button('前へ').click();
      expect(order()).toEqual(['H2', 'IMG', 'P']);
    });
  });

  describe('前へ・次へ（info-tour.md）', () => {
    const PEACH = { heading: 'もも', text: '山梨県で採れました' };
    const heading = () => shownCard()?.querySelector('h2')?.textContent;
    const where = () => {
      const found = shownCard()?.querySelector('.part-info-where') as HTMLElement | null;
      return found?.hidden === false ? found.textContent : null;
    };
    const buttons = () =>
      [...(shownCard()?.querySelectorAll('button') ?? [])].filter(isShown).map(nameOf);
    /** 果物 3 つ。waiting は、まだ登場していない物の番号 */
    function three(options: Options = {}, waiting: number[] = []) {
      const made = scene(options);
      const fruits = [APPLE, PEAR, PEACH].map((info, i) => {
        const { part } = made.add({ x: i - 1, info });
        part.settled = !waiting.includes(i);
        return part;
      });
      made.infos.update(0);
      return { ...made, fruits };
    }

    it('2 つ以上なら、何番目かと「前へ」「次へ」を出す（R1）', () => {
      const { infos, fruits } = three();
      infos.open(fruits[1]);
      expect([where(), heading()]).toEqual(['2 / 3', 'なし']);
      expect(buttons()).toEqual(['閉じる', '前へ', '次へ']);
      expect(document.activeElement).toBe(closeButton());
    });

    it('1 つだけなら、「閉じる」だけのカードのまま（R1）', () => {
      const { infos, add } = scene();
      infos.open(add({ info: APPLE }).part);
      expect(where()).toBeNull();
      expect(buttons()).toEqual(['閉じる']);
    });

    it('塗るのは「次へ」だけにする', () => {
      const { infos, fruits } = three();
      infos.open(fruits[0]);
      expect([...document.querySelectorAll('.btn-main')].map(nameOf)).toEqual(['次へ']);
    });

    it('替わった説明は読み上げる', () => {
      const { infos, fruits } = three();
      infos.open(fruits[0]);
      expect(document.querySelector('.part-info-body')?.getAttribute('aria-live')).toBe('polite');
    });

    it('説明の出ている物の印は黒い地に白、ほかは白い地に黒で描く（R3）', () => {
      const fills: string[] = [];
      const context = new Proxy({} as Record<string, unknown>, {
        get: (target, key: string) => target[key] ?? (() => {}),
        set: (target, key: string, value) => {
          if (key === 'fillStyle') fills.push(value);
          target[key] = value;
          return true;
        },
      });
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
      const { infos, fruits, marks } = three();
      expect(fills).toEqual(['#FFFFFF', '#1A1C22', '#1A1C22', '#FFFFFF']);
      const plain = marks()[0].material.map;
      infos.open(fruits[0]);
      infos.update(0);
      // 絵は、ふつうの印、説明の出ている物の印の順に作る
      expect(marks()[0].material.map.id).toBeGreaterThan(plain.id);
    });

    it('書いた順に替わり、端まで行くと反対の端へ移る。続けて押せる（R2）', () => {
      const onStep = vi.fn();
      const { infos, fruits } = three({ onStep });
      infos.open(fruits[0]);
      later(400);
      const seen = [];
      for (const text of ['次へ', '次へ', '次へ', '前へ']) {
        button(text).click();
        seen.push([where(), ...texts()]);
      }
      expect(seen).toEqual([
        ['2 / 3', 'なし'],
        ['3 / 3', 'もも', '山梨県で採れました'],
        ['1 / 3', 'りんご', '長野県で採れました'],
        ['3 / 3', 'もも', '山梨県で採れました'],
      ]);
      expect(onStep.mock.calls.map(([part]) => fruits.indexOf(part as never))).toEqual([
        1, 2, 0, 2,
      ]);
      // 替わったすぐ後でも閉じられる
      closeButton().click();
      expect(shownCard()).toBeNull();
    });

    it('押したボタンが選ばれたまま残る（キーで続けて読める）', () => {
      const { infos, fruits } = three();
      infos.open(fruits[0]);
      later(400);
      button('次へ').focus();
      button('次へ').click();
      expect(document.activeElement).toBe(button('次へ'));
    });

    it('出てから 0.4 秒は、押しても替わらない（R2）', () => {
      const onStep = vi.fn();
      const { infos, fruits } = three({ onStep });
      infos.open(fruits[0]);
      later(399);
      button('次へ').click();
      button('前へ').click();
      expect(heading()).toBe('りんご');
      expect(onStep).not.toHaveBeenCalled();
    });

    it('写真のプレビューを続けて閉じた 2 回目など、押したつもりのない押し方では、ボタンが効かない（R2）', () => {
      let stray = true;
      const isStray = vi.fn((_click: Event) => stray);
      const { infos, fruits } = three({ isStray });
      infos.open(fruits[0]);
      later(400);
      for (const text of ['次へ', '前へ', '閉じる']) button(text).click();
      expect(heading()).toBe('りんご');
      expect(isStray.mock.lastCall?.[0]).toMatchObject({ type: 'click', target: closeButton() });
      stray = false;
      button('次へ').click();
      expect(heading()).toBe('なし');
      closeButton().click();
      expect(shownCard()).toBeNull();
    });

    it('まだ登場していない物は飛ばす（R2）', () => {
      const { infos, fruits } = three({}, [1]);
      infos.open(fruits[0]);
      later(400);
      button('次へ').click();
      expect([where(), heading()]).toEqual(['3 / 3', 'もも']);
      button('前へ').click();
      expect(heading()).toBe('りんご');
    });

    it('ほかに登場した物が無ければ、そのまま（R2）', () => {
      const onStep = vi.fn();
      const { infos, fruits } = three({ onStep }, [1, 2]);
      infos.open(fruits[0]);
      later(400);
      button('次へ').click();
      expect(heading()).toBe('りんご');
      expect(onStep).not.toHaveBeenCalled();
    });

    it('一度登場した物へは、かざす画像を見失って登場が始めに戻っても移れる（R2）', () => {
      let shown = true;
      const { infos, fruits } = three({ isShown: () => shown });
      shown = false;
      for (const fruit of fruits) fruit.settled = false;
      infos.update(0);
      infos.open(fruits[0]);
      later(400);
      button('次へ').click();
      expect(heading()).toBe('なし');
    });

    it('替わった説明は始めから見せる（R2）', () => {
      const { infos, fruits } = three();
      infos.open(fruits[0]);
      later(400);
      const body = card()?.querySelector('.part-info-body') as HTMLElement;
      body.scrollTop = 80;
      button('次へ').click();
      expect(body.scrollTop).toBe(0);
    });

    it('説明が出ている物の印だけ、絵を替える。閉じると戻る（R3）', () => {
      const { infos, fruits, marks } = three();
      const maps = () => marks().map((mark: { material: { map: unknown } }) => mark.material.map);
      infos.update(0);
      const [plain] = maps();
      expect(new Set(maps()).size).toBe(1);
      infos.open(fruits[0]);
      infos.update(0);
      const [current] = maps();
      expect(current).not.toBe(plain);
      expect(maps()).toEqual([current, plain, plain]);
      later(400);
      button('次へ').click();
      infos.update(0);
      expect(maps()).toEqual([plain, current, plain]);
      infos.close();
      infos.update(0);
      expect(maps()).toEqual([plain, plain, plain]);
    });

    it('説明の出ている物とカードの上の端を毎コマ渡し、閉じると null を渡す（R5）', () => {
      const pointAt = vi.fn();
      const { infos, fruits } = three({ pointAt });
      infos.update(0);
      expect(pointAt).toHaveBeenLastCalledWith(null, 0);
      infos.open(fruits[1]);
      vi.spyOn(card() as HTMLElement, 'getBoundingClientRect').mockReturnValue({
        top: 500,
      } as never);
      infos.update(0);
      expect(pointAt).toHaveBeenLastCalledWith(fruits[1], 500);
      expect(where()).toBe('2 / 3');
      later(400);
      infos.close();
      infos.update(0);
      expect(pointAt).toHaveBeenLastCalledWith(null, 0);
    });

    it('1 つだけなら、物を渡さない（R1。いままでと同じカード）', () => {
      const pointAt = vi.fn();
      const { infos, add } = scene({ pointAt });
      infos.open(add({ info: APPLE }).part);
      infos.update(0);
      expect(where()).toBeNull();
      expect(pointAt).toHaveBeenLastCalledWith(null, 0);
    });
  });
});
