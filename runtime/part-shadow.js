// 立てた・浮かせた部品の影を、かざす画像の面に落とす（docs/specs/part-shadow.md）。
// 部品の形を光の向きに傾けて画像の面へ写した小さな絵（透明度だけ使う）を毎フレーム作り、ぼかして面に敷く。
// three.js の影は、半透明・グリーンバック・登場の透け方が影に出ないので使わない。

/** 高さ 1 につき、影がずれる幅（画像の面の x・y） */
const SLANT = { x: -0.35, y: -0.25 };
/** 立てた板の影の、いちばん薄い厚み（板の高さに対する割合） */
const THIN = 0.2;
/** いちばん濃い所の、黒の濃さ */
const DARKNESS = 0.34;
/** 影の絵の一辺（px） */
const MAP_SIZE = 512;
/** ぼかしに足し合わせる点の間（画像の幅を 1 とする。片側 4 点） */
const BLUR_STEP = 0.011;
/** 登場や出た後の動きで、部品が置いた所より高く上がる幅（part-appear.js の DROP_HEIGHT がいちばん高い） */
const RISE = 0.8;
/** 影の絵に写す高さの上限（画像の幅を 1 とする） */
const TOP = 8;
/** これより低い、寝かせた板は影を落とさない（part-appear.js の GROUND と同じ高さ） */
const GROUND = 0.02;
/** 画像に重ねた動画（-5）の後、見つけたときの光（-4.5）と花火（-4）の前に描く */
const ORDER = -4.6;
/** 敷く面の大きさを変える刻み。部品の動きで細かく変えると、影の縁がちらつく */
const REACH_STEP = 0.25;

const FULL_SCREEN = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }`;
const BLUR = `uniform sampler2D map; uniform vec2 stride; varying vec2 vUv;
void main() {
  float sum = texture2D(map, vUv).a * 0.2042;
  sum += (texture2D(map, vUv + stride).a + texture2D(map, vUv - stride).a) * 0.1802;
  sum += (texture2D(map, vUv + stride * 2.0).a + texture2D(map, vUv - stride * 2.0).a) * 0.1238;
  sum += (texture2D(map, vUv + stride * 3.0).a + texture2D(map, vUv - stride * 3.0).a) * 0.0663;
  sum += (texture2D(map, vUv + stride * 4.0).a + texture2D(map, vUv - stride * 4.0).a) * 0.0276;
  gl_FragColor = vec4(0.0, 0.0, 0.0, sum);
}`;
const FLOOR = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHADE = `uniform sampler2D map; varying vec2 vUv;
void main() {
  float shade = texture2D(map, vUv).a * ${DARKNESS.toFixed(2)};
  if (shade < 0.004) discard;
  gl_FragColor = vec4(0.0, 0.0, 0.0, shade);
}`;

/** 影の絵に描く材質。元の材質は画面の明るさの計算などを持つので、透ける形だけを写した軽いものにする */
function silhouette(THREE, material) {
  const common = {
    side: THREE.DoubleSide,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // 面が重なる数だけ濃くすると、ふわっと出る途中の形より影が先に濃くなる。いちばん濃い所を残す
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
  };
  if (!material.isShaderMaterial) return new THREE.MeshBasicMaterial(common);
  const { vertexShader, fragmentShader } = material;
  const copy = new THREE.ShaderMaterial({ ...common, vertexShader, fragmentShader });
  // 映像と透明度を、元の材質と分け合う
  copy.uniforms = material.uniforms;
  return copy;
}

/** 影を落とす部品か。編集画面で動かしている間も合うよう、いまの角度と高さで決める */
const casts = ({ type, z }, { tilt }) => type === 'shape' || tilt.rotation.x > 1e-3 || z > GROUND;

/**
 * 板の影の、下へのずれに足す分（高さ 1 につき）。光が板とちょうど平行に当たる角度（76 度ほど）では、影が線に
 * つぶれて見えなくなるので、板の角度に合わせて光を少しだけ起こすか寝かせる。厚みのある形には足さない
 */
function leanLight(type, angle) {
  const [along, up] = [Math.cos(angle), Math.sin(angle)];
  const thick = along + SLANT.y * up;
  if (type === 'shape' || Math.abs(thick) >= THIN) return 0;
  return ((thick < 0 ? -THIN : THIN) - thick) / up;
}

/**
 * anchor は、かざす画像に合わせて動く群（画像の中心が原点・画像の幅が 1・z が画像の面から手前）。
 * 部品の中身が決まるたびに add を、部品を動かした後の毎フレームに update を呼ぶ
 */
export function createPartShadow(THREE, anchor) {
  const scene = new THREE.Scene();
  // 写しの置き場所は、元の部品から毎フレーム書き写す
  scene.matrixWorldAutoUpdate = false;
  const camera = new THREE.Camera();
  const casters = [];

  const makeTarget = (samples) =>
    new THREE.WebGLRenderTarget(MAP_SIZE, MAP_SIZE, { depthBuffer: false, samples });
  const drawn = makeTarget(4);
  const [halfway, blurred] = [makeTarget(0), makeTarget(0)];
  const blur = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, stride: { value: new THREE.Vector2() } },
    vertexShader: FULL_SCREEN,
    fragmentShader: BLUR,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const blurScene = new THREE.Scene();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blur);
  screen.frustumCulled = false;
  blurScene.add(screen);

  const object = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: blurred.texture } },
      vertexShader: FLOOR,
      fragmentShader: SHADE,
      transparent: true,
      depthWrite: false,
    }),
  );
  object.renderOrder = ORDER;
  object.visible = false;
  // 押した所の判定に入れない
  object.raycast = () => {};
  anchor.add(object);

  function isShown(mesh) {
    for (let o = mesh; o !== anchor; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** 画像の中心から、影を落とすどの部品の影も入る長さ。広いほど影の絵が粗くなるので、落とさない部品は数えない */
  function reach() {
    let far = 0;
    for (const { spec, place } of casters) {
      if (!casts(spec, place)) continue;
      const { position } = place.holder;
      const size = place.body.scale.x;
      const tall = size * Math.max(1, place.height);
      const slide = Math.hypot(SLANT.x, SLANT.y - THIN) * (position.z + RISE + tall * 1.5);
      far = Math.max(
        far,
        Math.hypot(position.x, position.y) + Math.hypot(size, tall) + slide + BLUR_STEP * 4,
      );
    }
    // 計算のごくわずかな誤差で、隣の刻みへ移らないようにする
    return Math.ceil(far / REACH_STEP - 1e-6) * REACH_STEP;
  }

  /** 画像の面の (x, y) が絵の (x, y) に来て、高さの分だけ光の向きへずれる映し方。面より下は切り落とす */
  function aim(half) {
    const { x, y } = SLANT;
    camera.projectionMatrix.set(
      ...[1 / half, 0, x / half, 0],
      ...[0, 1 / half, y / half, 0],
      ...[0, 0, -2 / TOP, 1],
      ...[0, 0, 0, 1],
    );
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  const toImage = new THREE.Matrix4();
  const lean = new THREE.Matrix4();
  function copyParts() {
    anchor.updateWorldMatrix(true, true);
    toImage.copy(anchor.matrixWorld).invert();
    let any = false;
    for (const { spec, place, twins } of casters) {
      const angle = place.tilt.rotation.x;
      const cast = casts(spec, place);
      lean.elements[9] = leanLight(spec.type, angle);
      for (const { mesh, twin } of twins) {
        twin.visible = cast && isShown(mesh);
        if (!twin.visible) continue;
        any = true;
        twin.matrixWorld.multiplyMatrices(toImage, mesh.matrixWorld).premultiply(lean);
        if (twin.material.isShaderMaterial) continue;
        twin.material.map = mesh.material.map ?? null;
        twin.material.opacity = mesh.material.opacity;
      }
    }
    return any;
  }

  function blurInto(renderer, from, to, x, y) {
    blur.uniforms.map.value = from.texture;
    blur.uniforms.stride.value.set(x, y);
    renderer.setRenderTarget(to);
    renderer.render(blurScene, camera);
  }

  return {
    /** 面に敷く影 */
    object,
    /** 部品の中身（place.meshes）が決まったときに呼ぶ */
    add(spec, place) {
      const twins = place.meshes
        .filter((mesh) => !mesh.userData.noShadow)
        .map((mesh) => {
          const twin = new THREE.Mesh(mesh.geometry, silhouette(THREE, mesh.material));
          twin.frustumCulled = false;
          scene.add(twin);
          return { mesh, twin };
        });
      casters.push({ spec, place, twins });
    },
    update(renderer) {
      object.visible = anchor.visible && copyParts();
      if (!object.visible) return;
      const half = reach();
      object.scale.set(half * 2, half * 2, 1);
      aim(half);
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      // 範囲が広いと 1 画素が大きくなる。それより細かくずらしても、ぼけずに階段状の縁が残る
      const stride = Math.max(BLUR_STEP / (half * 2), 1 / MAP_SIZE);
      blurInto(renderer, drawn, halfway, stride, 0);
      blurInto(renderer, halfway, blurred, 0, stride);
      renderer.setRenderTarget(null);
    },
  };
}
