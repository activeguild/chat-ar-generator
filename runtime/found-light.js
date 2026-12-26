// 画像トラッキングで、画像を見つけた瞬間に画像の面を走る光（docs/specs/image-tracking-found-light.md）。
// three.js は呼び出し側から受け取る。座標は image フレーム（画像の中心が原点、画像の幅が 1）

/** 光が消えるまでの秒数 */
export const LIGHT_SECONDS = 1.4;
/** 光り始めてから、部品を出し始めるまでの秒数 */
const LEAD_SECONDS = 0.7;
/** 見失っていたのがこの秒数より短ければ、見つけ直しても光らせない */
const AGAIN_SECONDS = 3;
/**
 * 隠れた後に、この回数だけ続けて画像の位置が届いたら、画像が見えているとみなす。
 * エンジンは 1 つ前のコマを調べるので、戻った直後の 1〜2 回は、隠れる前のコマの結果のことがある
 */
const SEEN_UPDATES = 5;
/** 縁の光がにじむ、画像の外の幅 */
const MARGIN = 0.16;
/** 輪が、画像の角からさらに広がる幅 */
const BEYOND = 0.2;
/** 画像に重ねた動画（-5）の後、花火（-4）と部品の前に描く */
const ORDER = -4.5;

const GOLD = '#F2A541';
const HEX = /^#[0-9a-f]{6}$/i;

/** 白・黒から、いちばん離れた成分（赤・緑・青）の差（0〜1）がこれより小さければ、白・黒に近いとみなす */
const FROM_WHITE = 0.25;
const FROM_BLACK = 0.35;

/**
 * 芯の白との違いが分かり、黒い影にも見えない色か。明るさ（輝度）では比べない。
 * 鮮やかな黄・水色は白と、濃い青は黒と、ほとんど同じ明るさになる
 */
function looksLit(hex) {
  if (!HEX.test(hex)) return false;
  const parts = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  return 1 - Math.min(...parts) >= FROM_WHITE && Math.max(...parts) >= FROM_BLACK;
}

export function foundLightColor({ buttonColor, textColor }) {
  return [buttonColor, textColor].find(looksLit) ?? GOLD;
}

const VERTEX = `varying vec2 spot;
void main() { spot = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// 光の濃さは core（白い芯）と halo（色のにじみ）の 2 つで決める
const SHARED = `precision highp float;
uniform float progress; uniform vec3 color; uniform vec2 halfSize; varying vec2 spot;
void paint(float core, float halo) {
  float alpha = clamp(max(core, halo), 0.0, 1.0);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(mix(color, vec3(1.0), clamp(core, 0.0, 1.0)), alpha);
}
float easeOut(float t) { float u = 1.0 - clamp(t, 0.0, 1.0); return 1.0 - u * u; }
`;

const FRAGMENTS = {
  // 向かい合う 2 つの角（左上・右下）から光が出て、それぞれ縁を半周する。
  // 縁に沿った位置を 1 つに決めると、角の対角線で位置が跳んで、にじみがまっすぐ切れる。
  // 4 つの辺それぞれの、いちばん近い点の光を求めて、いちばん明るいものを使う
  frame: `${SHARED}
float ran; float all; float core; float halo;
// from から to への辺。start と end は、半周の中の位置（0〜1）
void edge(vec2 from, vec2 to, float start, float end) {
  vec2 side = to - from;
  float at = clamp(dot(spot - from, side) / dot(side, side), 0.0, 1.0);
  float away = distance(spot, from + side * at);
  float behind = ran - mix(start, end, at);
  float trail = smoothstep(-0.04, 0.024, behind) * (0.25 + 0.75 * exp(-max(behind, 0.0) * 4.5));
  float shine = mix(trail, 1.0, all);
  core = max(core, (1.0 - smoothstep(0.004, 0.016, away)) * shine);
  halo = max(halo, (exp(-away * 26.0) - 0.02) * shine);
}
void main() {
  ran = easeOut(progress / 0.6);
  all = smoothstep(0.5, 0.64, progress);
  core = 0.0; halo = 0.0;
  vec2 a = halfSize; vec2 b = vec2(halfSize.x, -halfSize.y);
  float turn = halfSize.x / (halfSize.x + halfSize.y);
  edge(-b, a, 0.0, turn);
  edge(a, b, turn, 1.0);
  edge(b, -a, 0.0, turn);
  edge(-a, -b, turn, 1.0);
  float fade = 1.0 - smoothstep(0.7, 1.0, progress);
  paint(core * fade, halo * fade);
}`,
  sweep: `${SHARED}
void main() {
  vec2 inside = halfSize - abs(spot);
  if (min(inside.x, inside.y) < 0.0) discard;
  float reach = halfSize.x + halfSize.y * 0.5;
  float center = mix(-reach - 0.28, reach + 0.32, mix(progress, smoothstep(0.0, 1.0, progress), 0.4));
  float away = abs(spot.x + spot.y * 0.5 - center);
  paint((1.0 - smoothstep(0.02, 0.11, away)) * 0.95, (1.0 - smoothstep(0.05, 0.32, away)) * 0.6);
}`,
  ripple: `${SHARED}
void main() {
  float reach = length(halfSize) + ${BEYOND.toFixed(2)};
  float r = length(spot);
  float core = 0.0; float halo = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = (progress - float(i) * 0.16) / 0.68;
    if (t <= 0.0 || t >= 1.0) continue;
    float away = abs(r - easeOut(t) * (reach - 0.12));
    float shine = (1.0 - t) * smoothstep(0.0, 0.08, t);
    core = max(core, (1.0 - smoothstep(0.004, 0.02, away)) * shine);
    halo = max(halo, (exp(-away * 22.0) - 0.07) * shine);
  }
  paint(core, halo);
}`,
};

const NO_LIGHT = {
  object: null,
  found: () => 0,
  lost: () => {},
  update: () => {},
  seen: () => {},
  pageHidden: () => {},
};

/**
 * object を画像の面に置いて使う。found(now, at) は光らせて、部品を待たせる秒数を返す。
 * now は描画に合わせて進む時計（秒）、at は実際の時刻（秒）。別のアプリへ移っている間は描画が止まり、now は進まない
 */
export function createFoundLight(THREE, { type, color, aspect, reduceMotion }) {
  const fragmentShader = FRAGMENTS[type];
  if (fragmentShader === undefined || reduceMotion) return NO_LIGHT;
  const ring = 2 * (Math.hypot(1, aspect) / 2 + BEYOND);
  const [width, height] = type === 'ripple' ? [ring, ring] : [1 + MARGIN * 2, aspect + MARGIN * 2];
  const progress = { value: 0 };
  const object = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.ShaderMaterial({
      uniforms: {
        progress,
        // シェーダーの出力はそのまま画面の色になるので、three.js の中の色（リニア）から戻して渡す
        color: { value: new THREE.Color(color).convertLinearToSRGB() },
        halfSize: { value: new THREE.Vector2(0.5, aspect / 2) },
      },
      vertexShader: VERTEX,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    }),
  );
  object.renderOrder = ORDER;
  object.visible = false;
  let startedAt = 0;
  let lostAt = Number.NEGATIVE_INFINITY;
  /** 見つけたままページが隠れた時刻。隠れた後に画像が見えたら null に戻す */
  let hiddenAt = null;
  let seenUpdates = 0;
  return {
    object,
    found(now, at) {
      hiddenAt = null;
      if (at - lostAt < AGAIN_SECONDS) return 0;
      startedAt = now;
      progress.value = 0;
      object.visible = true;
      return LEAD_SECONDS;
    },
    lost(at) {
      lostAt = hiddenAt ?? at;
      object.visible = false;
    },
    update(now) {
      progress.value = (now - startedAt) / LIGHT_SECONDS;
      if (progress.value >= 1) object.visible = false;
    },
    /** 見つけている画像の位置が届いた */
    seen() {
      seenUpdates += 1;
      if (seenUpdates >= SEEN_UPDATES) hiddenAt = null;
    },
    /** 隠れている間に外れた画像は、戻ってエンジンが動き出すまで「見失った」と届かない */
    pageHidden(at) {
      hiddenAt ??= at;
      seenUpdates = 0;
    },
  };
}
