// 手に取った物（pick-up.js の createPartHand）を、指とホイールで動かす。
// 1 本の指は回す（docs/specs/part-pick-up.md）、2 本の指とホイールは大きくする（part-pick-up-zoom.md）

/** ホイールの 1 px で変わる大きさ。トラックパッドのピンチは Ctrl 付きのホイールとして、小さな値で届く */
const WHEEL_SPEED = 0.002;
const PINCH_WHEEL_SPEED = 0.01;

/**
 * dragPx を超えて動かした・2 本目の指を置いたら onDrag(true)、次に触れたら onDrag(false) で知らせる
 * （離した後に届く click を、押したことにしないため）
 */
export function followFingers(canvas, hand, { dragPx, onDrag }) {
  // 触れている指の位置。手に取っている間に触れたものだけ
  const fingers = new Map();
  // 回している 1 本の指。2 本目を置いたら、すべて離すまで無し
  let turning = null;
  // 2 本の指で触れたときの、指の間・真ん中と、物の大きさ・位置
  let grip = null;

  /** 画面の位置（px）を、中央が 0・端が ±1（上が +）に直す */
  const spot = (x, y) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((x - r.left) / r.width) * 2 - 1, y: 1 - ((y - r.top) / r.height) * 2 };
  };
  /** 始めの 2 本の指の、間の長さ（px）と真ん中 */
  const pinch = () => {
    const [a, b] = fingers.values();
    return {
      lens: hand.lens(),
      gap: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      middle: spot((a.x + b.x) / 2, (a.y + b.y) / 2),
    };
  };

  canvas.addEventListener('pointerdown', (e) => {
    // 触れたまま Esc で戻した指は、手に取り直した物を動かさない
    if (!hand.isHolding()) fingers.clear();
    // 離した知らせが届かないことがある。残すと、次の 1 本が 2 本目になり、回すことも戻すこともできない
    // isPrimary は指・マウス・ペンごとに付くので、同じ種類だけを消す
    if (e.isPrimary) {
      for (const [id, { kind }] of fingers) if (kind === e.pointerType) fingers.delete(id);
    }
    if (fingers.size === 0) {
      onDrag(false);
      if (!hand.isHolding()) return;
    }
    const { clientX: x, clientY: y } = e;
    turning = fingers.size === 0 ? { x, y } : null;
    fingers.set(e.pointerId, { x, y, kind: e.pointerType });
    if (!turning) {
      onDrag(true);
      grip = pinch();
    }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const last = { ...finger };
    finger.x = e.clientX;
    finger.y = e.clientY;
    if (fingers.size > 1) {
      // 動きは指ごとに届き、途中では間が変わって見える。前の動きからの比を掛けていくと、上限・下限で大きさがずれる
      const now = pinch();
      hand.zoom(now.gap / grip.gap, grip.middle, now.middle, grip.lens);
    } else if (turning) {
      hand.turn(finger.x - last.x, finger.y - last.y);
      if (Math.hypot(finger.x - turning.x, finger.y - turning.y) > dragPx) onDrag(true);
    }
  });
  // 端末が操作を取り上げると、pointerup も pointercancel も来ずに lostpointercapture だけが届くことがある
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => {
      if (fingers.delete(e.pointerId) && fingers.size > 1) grip = pinch();
    });
  }

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!hand.isHolding()) return;
      // 止めないと、トラックパッドのピンチでページごと拡大される
      e.preventDefault();
      const unit = [1, 16, canvas.getBoundingClientRect().height][e.deltaMode];
      const speed = e.ctrlKey ? PINCH_WHEEL_SPEED : WHEEL_SPEED;
      hand.zoom(Math.exp(-e.deltaY * unit * speed), spot(e.clientX, e.clientY));
      if (fingers.size > 1) grip = pinch();
    },
    { passive: false },
  );
  // macOS の Safari のトラックパッドのピンチは gesture イベントで届く。iPhone では 2 本の指の pointer と一緒に届くので、
  // 指が触れている間は止めるだけにする
  let scale = 1;
  canvas.addEventListener('gesturestart', (e) => {
    if (!hand.isHolding()) return;
    e.preventDefault();
    scale = 1;
  });
  canvas.addEventListener('gesturechange', (e) => {
    if (!hand.isHolding()) return;
    e.preventDefault();
    if (fingers.size > 0 || !(e.scale > 0)) return;
    hand.zoom(e.scale / scale, spot(e.clientX, e.clientY));
    scale = e.scale;
  });
  canvas.addEventListener('gestureend', (e) => {
    if (hand.isHolding()) e.preventDefault();
  });
}
