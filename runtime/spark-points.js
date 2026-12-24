// 花火・火花の粒（docs/specs/firework-on-bright.md）。360 度と画像トラッキングで使う。three.js は呼び出し側から受け取る

// 使っていない粒は遠くに置く。原点のままだと、後ろに歩いて原点がカメラの直前に来たとき、
// 見えない粒でも距離で大きくなって画面いっぱいに何千個も描かれ、描画が止まる
const PARK_Y = -1000;
// 背景の光を足さない分、濃い時間を延ばし、芯も広げて、夜空でも光って見えるようにする。
// 昼・夕方・夜の景色で前後を並べて決めた（色は明るくしない。黄や水色が白に近づき、白い背景で見えなくなる）
const GLOW = 1.5;
const CORE = 0.55;
const HOT = 0.6;

/** 中心が明るく、縁へ向かって消える丸い粒の絵。core は明るい芯の広さ（0〜1） */
export function dotTexture(THREE, core = 0.3) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(core, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * 粒は、足して明るくする重ね方（加算）にしない。明るい背景では白く飽和して色が消え、透明なキャンバスでは
 * 消えかけの粒が黒い点になる。色はそのままに濃さで消していくと、暗い背景では加算とほぼ同じに見える。
 * order は透ける物の中で描く順（renderOrder）。遠くに片付けた粒が粒の群の中心をずらし、three.js の自動の並べ替え
 * （中心の遠い順）では、見る向きが少し変わるだけで前後が入れ替わるので、必ず決めて渡す。
 * hot は粒の芯を白熱させるか。物の色で弾ける火花では、暗い色が灰色に見えるので使わない
 */
export function createSparkPoints(THREE, max, size, { order, hot }) {
  const pos = new Float32Array(max * 3);
  // 色と濃さ（RGBA）
  const col = new Float32Array(max * 4);
  for (let i = 0; i < max; i++) pos[i * 3 + 1] = PARK_Y;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const material = new THREE.PointsMaterial({
    size,
    map: dotTexture(THREE, CORE),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  // 粒の芯だけを白熱させ、夜空でも光って見えるようにする。周りは色のままなので、白い背景でも色の輪が残る
  if (hot) {
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), ${HOT} * (1.0 - smoothstep(0.0, 0.24, length(gl_PointCoord - 0.5))));`,
      );
    };
  }
  const object = new THREE.Points(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = order;
  return {
    object,
    /** 粒の位置（x・y・z の並び）。動かすのは呼び出し側 */
    pos,
    /** i 番目の粒を at に灯す。white は白に寄せる割合（0〜1） */
    light(i, at, color, white) {
      pos.set([at.x, at.y, at.z], i * 3);
      const mix = (c) => c + (1 - c) * white;
      col.set([mix(color.r), mix(color.g), mix(color.b), 1], i * 4);
    },
    /** i 番目の粒の明るさ（0〜1）。光の量で受け取り、画面の色（sRGB）で重ねる濃さに直す（そのままだと早く薄れて見える） */
    fade(i, light) {
      col[i * 4 + 3] = Math.min(1, light * GLOW) ** (1 / 2.2);
    },
    /** 寿命の尽きた粒を片付ける */
    park(i) {
      pos.set([0, PARK_Y, 0], i * 3);
    },
    /** 動かした粒を描き直させる */
    commit() {
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
    },
  };
}
