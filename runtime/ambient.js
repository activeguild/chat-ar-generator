// 周囲の演出（雪・桜・紙吹雪・きらめき・シャボン玉・ハート・落ち葉・音符・星・雨）。生成ページ（ar360.js）と 3D の編集画面（scene-editor.js）の両方で使う。
// 位置は体験する人が原点（高さ 0 が目の高さ）。粒は体験する人の周り（水平に INNER〜OUTER m）を満たし、
// 群ごと体験する人に付いて動く（歩いて近づくで前後に動いても、周りから粒が無くならない）。
// three.js は呼び出し側から受け取る（生成ページと編集画面で読み込み方が違うため）

const INNER = 2;
const OUTER = 12;
const BOTTOM = -1.6; // 床（目の高さの 1.6 m 下）
const TOP = 8;

// 量（少なめ / ふつう / 多め）ごとの粒の数。スマホで重くならない数に抑える
const COUNTS = {
  snow: { few: 300, normal: 600, many: 1200 },
  sparkle: { few: 120, normal: 240, many: 480 },
  petals: { few: 60, normal: 120, many: 240 },
  confetti: { few: 80, normal: 160, many: 320 },
  bubbles: { few: 60, normal: 120, many: 240 },
  hearts: { few: 50, normal: 100, many: 200 },
  leaves: { few: 60, normal: 120, many: 240 },
  notes: { few: 50, normal: 100, many: 200 },
  stars: { few: 60, normal: 120, many: 240 },
  rain: { few: 300, normal: 600, many: 1200 },
};

// 種類ごとの動き。fall は落ちる速さ（m/秒。負なら昇る）、sway は横の揺れ（m）、spin は回る速さ（rad/秒）
const MOTION = {
  snow: { fall: [0.5, 0.9], sway: 0.25, spin: 0 },
  sparkle: { fall: [-0.08, 0.08], sway: 0.4, spin: 0 },
  petals: { fall: [0.35, 0.65], sway: 0.5, spin: 1.6 },
  confetti: { fall: [0.9, 1.5], sway: 0.3, spin: 5 },
  bubbles: { fall: [-0.45, -0.25], sway: 0.35, spin: 0 },
  hearts: { fall: [-0.4, -0.2], sway: 0.3, spin: 0 },
  leaves: { fall: [0.4, 0.75], sway: 0.7, spin: 2.2 },
  notes: { fall: [-0.4, -0.2], sway: 0.3, spin: 0 },
  stars: { fall: [0.1, 0.25], sway: 0.3, spin: 0 },
  // 雨は揺れずにまっすぐ速く降る（決定 250）
  rain: { fall: [5, 7], sway: 0, spin: 0 },
};

// 画面に正対する点で描く種類と、点の大きさ（m）。それ以外は向きのある板を回しながら動かす
const POINT_SIZES = {
  snow: 0.22,
  sparkle: 0.26,
  bubbles: 0.35,
  hearts: 0.3,
  notes: 0.32,
  stars: 0.3,
  rain: 0.5,
};
// 重なると明るく光らせる種類。ほかは白い背景でも見えるよう、色のまま重ねる
// （シャボン玉を光らせると、明るい背景では中まで白く飽和して透けて見えなくなる）
const GLOWING = ['sparkle'];
// 縁のはっきりした形の点。点は番号の順に描かれ、色のまま重ねると奥の粒が手前の粒の上に描かれて見えるので、
// 描くたびにカメラから遠い順に並べ替える（ぼかした丸の雪と、光らせるきらめきは順が違っても目立たない）。
// 奥行きに書く（alphaTest）やり方は、縮小した画像や半透明の縁で奥の粒が欠けるので使わない
const SORTED_POINTS = ['hearts', 'bubbles', 'notes', 'stars'];
// 粒ごとに違う速さで明滅させる種類と、いちばん暗いときの明るさ（0〜1）。光らせるきらめきは色を暗くし、
// 色のまま重ねる星は透かす（色を暗くすると、黄色が黒ずんだ茶色に見えるため）
const TWINKLE = { sparkle: 0.25, stars: 0.45 };
const TWINKLE_BY_ALPHA = ['stars'];

const between = (min, max) => min + Math.random() * (max - min);

function randomSpot() {
  const angle = Math.random() * Math.PI * 2;
  // 面積で均一になるよう半径の 2 乗で選ぶ（内側に偏らせない）
  const r = Math.sqrt(between(INNER * INNER, OUTER * OUTER));
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}

function dotTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// シャボン玉: 縁が明るく中が透ける丸と、左上の小さな照り。
// 縁の外側に暗めの線を引き、白に近い背景でも輪郭が分かるようにする（粒の色が掛かるので、色味は残る）
function bubbleTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,0.05)');
  gr.addColorStop(0.65, 'rgba(255,255,255,0.15)');
  gr.addColorStop(0.85, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.93, 'rgba(120,120,120,0.85)');
  gr.addColorStop(1, 'rgba(120,120,120,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.ellipse(22, 20, 6, 3.5, -Math.PI / 4, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(c);
}

// ハート: くぼみが上・とがりが下（点は画面に正対するので、見上げても逆さにならない）
function heartTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(26, 50, 4, 38, 4, 22);
  g.bezierCurveTo(4, 12, 12, 6, 20, 6);
  g.bezierCurveTo(26, 6, 30, 10, 32, 15);
  g.bezierCurveTo(34, 10, 38, 6, 44, 6);
  g.bezierCurveTo(52, 6, 60, 12, 60, 22);
  g.bezierCurveTo(60, 38, 38, 50, 32, 56);
  g.closePath();
  g.fill();
  return new THREE.CanvasTexture(c);
}

// 音符: 八分音符（♪）。玉は左下・旗は右上（点は画面に正対するので、見上げても逆さにならない）
function noteTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(24, 48, 11, 8, -0.4, 0, Math.PI * 2);
  g.fill();
  // 符幹（玉の右端から上へ）
  g.fillRect(31, 8, 5, 40);
  // 旗（符幹の上から右下へ垂れる）
  g.beginPath();
  g.moveTo(36, 8);
  g.bezierCurveTo(44, 16, 56, 20, 52, 36);
  g.bezierCurveTo(50, 26, 44, 22, 36, 22);
  g.closePath();
  g.fill();
  return new THREE.CanvasTexture(c);
}

/** 点を描く直前に、そのカメラから遠い順に並べ替える（撮影・編集画面など、どのカメラで描いても正しい順になる） */
function sortBeforeRender(THREE, points, count) {
  const order = Array.from({ length: count }, (_, i) => i);
  const index = new THREE.BufferAttribute(new Uint16Array(count), 1);
  index.setUsage(THREE.DynamicDrawUsage);
  points.geometry.setIndex(index);
  const far = new Float32Array(count);
  const eye = new THREE.Vector3();
  points.onBeforeRender = (_renderer, _scene, camera) => {
    // 点の位置は points の中の座標なので、カメラの位置も同じ座標に直して比べる
    points.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
    const pos = points.geometry.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const dx = pos[i * 3] - eye.x;
      const dy = pos[i * 3 + 1] - eye.y;
      const dz = pos[i * 3 + 2] - eye.z;
      far[i] = dx * dx + dy * dy + dz * dz;
    }
    order.sort((a, b) => far[b] - far[a]);
    index.array.set(order);
    index.needsUpdate = true;
  };
}

// 星: 角が 5 つ。1 つ目の角を真上に置く（点は画面に正対するので、見上げても逆さにならない）
function starTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 29 : 12;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    g.lineTo(32 + Math.cos(a) * r, 34 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  return new THREE.CanvasTexture(c);
}

// 雨: 縦に長い細い筋。下ほど濃くして、落ちる向きが分かるようにする（決定 249）。
// 点は画面に正対するので、見上げても見下ろしても筋は画面の縦のまま
function rainTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  // 横は中心ほど濃く、幅 16px（4 分の 1）までぼかす。細い帯だと、粒が 10px ほどに小さく写ったときに
  // 1 画素ごとに取る絵の位置が帯の両側の透明な所に落ち、落ちるにつれて消えたり出たりする
  const across = g.createLinearGradient(24, 0, 40, 0);
  across.addColorStop(0, 'rgba(255,255,255,0)');
  across.addColorStop(0.5, 'rgba(255,255,255,1)');
  across.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = across;
  g.fillRect(24, 2, 16, 60);
  // 縦は下ほど濃く（落ちる向きが分かるように）。上で描いた帯に、上ほど薄くなる透明度を掛ける
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, 2, 0, 62);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(1, 'rgba(255,255,255,0.95)');
  g.fillStyle = along;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(c);
  // 縮小用の画像（ミップマップ）を使うと、遠くの粒や小さく写る画面（編集画面・画像トラッキング）で
  // 筋が周りの透明な画素と平均されて薄くなるので、使わない
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

/** 点の絵（押したときの演出（tap-burst.js）でも使う） */
export const POINT_TEXTURES = {
  rain: rainTexture,
  snow: dotTexture,
  sparkle: dotTexture,
  bubbles: bubbleTexture,
  hearts: heartTexture,
  notes: noteTexture,
  stars: starTexture,
};

// 落ち葉: 先のとがった木の葉の形（長さ 0.3 m ほど。桜の花びらより大きい）
function leafGeometry(THREE) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.15);
  s.quadraticCurveTo(0.14, -0.03, 0, 0.16);
  s.quadraticCurveTo(-0.14, -0.03, 0, -0.15);
  return new THREE.ShapeGeometry(s, 8);
}

/**
 * 周囲の演出を作る。type が none（または設定が無い）ときは null を返す。
 * 返したもの: object（シーンに足す）、update(dt, center)（毎フレーム呼ぶ。center は体験する人の位置）、dispose()
 * reduceMotion が true（端末の「視差効果を減らす」）なら、粒は置くだけで動かさない
 */
export function createAmbient(THREE, ambient, { reduceMotion = false } = {}) {
  if (!ambient || ambient.type === 'none' || !COUNTS[ambient.type]) return null;
  const { type } = ambient;
  const count = COUNTS[type][ambient.amount] ?? COUNTS[type].normal;
  const motion = MOTION[type];
  // 色は粒ごとに順に割り当てる（3 色ならおよそ 3 分の 1 ずつ）
  const palette = ambient.colors.map((hex) => new THREE.Color(hex));

  const home = new Float32Array(count * 3); // 揺れの中心（x, y, z）
  const fall = new Float32Array(count);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const spot = randomSpot();
    home[i * 3] = spot.x;
    home[i * 3 + 1] = between(BOTTOM, TOP);
    home[i * 3 + 2] = spot.z;
    fall[i] = between(motion.fall[0], motion.fall[1]);
    phase[i] = Math.random() * Math.PI * 2;
  }
  let time = 0;
  // 一度置いたか。経過時間では見分けない（最初のフレームは 0 秒しか進まないことがある）
  let placed = false;

  // 上下の端を越えた粒を反対側から出し直す（きらめきは上にも下にも漂い、シャボン玉・ハート・音符は昇る）
  function wrap(i) {
    const j = i * 3;
    if (home[j + 1] >= BOTTOM && home[j + 1] <= TOP) return;
    const spot = randomSpot();
    home[j] = spot.x;
    home[j + 1] = home[j + 1] < BOTTOM ? TOP : BOTTOM;
    home[j + 2] = spot.z;
  }

  const group = new THREE.Group();
  // 粒は群の外側まで広がるので、群の大きさで画面外と判断して消さない
  group.frustumCulled = false;

  if (POINT_SIZES[type]) {
    const twinkle = TWINKLE[type];
    // 色の 4 つ目（不透明度）。三つ組で渡すと three.js は不透明度を読まない
    const byAlpha = TWINKLE_BY_ALPHA.includes(type);
    const stride = byAlpha ? 4 : 3;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * stride);
    for (let i = 0; i < count; i++) {
      const c = palette[i % palette.length];
      col[i * stride] = c.r;
      col[i * stride + 1] = c.g;
      col[i * stride + 2] = c.b;
      if (byAlpha) col[i * stride + 3] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, stride));
    const texture = POINT_TEXTURES[type](THREE);
    const material = new THREE.PointsMaterial({
      size: POINT_SIZES[type],
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: GLOWING.includes(type) ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    if (SORTED_POINTS.includes(type)) sortBeforeRender(THREE, points, count);
    group.add(points);

    return {
      object: group,
      update(dt, center) {
        if (center) group.position.copy(center);
        if (reduceMotion && placed) return;
        placed = true;
        time += dt;
        for (let i = 0; i < count; i++) {
          const j = i * 3;
          home[j + 1] -= fall[i] * dt;
          wrap(i);
          pos[j] = home[j] + Math.sin(time * 0.7 + phase[i]) * motion.sway;
          pos[j + 1] = home[j + 1];
          pos[j + 2] = home[j + 2] + Math.cos(time * 0.5 + phase[i]) * motion.sway;
          if (twinkle !== undefined) {
            // 粒ごとに違う速さで明滅させる
            const c = palette[i % palette.length];
            const wave = 0.5 + 0.5 * Math.sin(time * (2 + (phase[i] % 3)) + phase[i]);
            const f = twinkle + (1 - twinkle) * wave;
            if (byAlpha) {
              col[i * 4 + 3] = f;
            } else {
              col[j] = c.r * f;
              col[j + 1] = c.g * f;
              col[j + 2] = c.b * f;
            }
          }
        }
        geo.attributes.position.needsUpdate = true;
        if (twinkle !== undefined) geo.attributes.color.needsUpdate = true;
      },
      dispose() {
        geo.dispose();
        material.dispose();
        texture.dispose();
      },
    };
  }

  // 桜・紙吹雪・落ち葉は向きのある薄い板を回しながら落とす（1 回の描画で全部を描く）
  let shape;
  if (type === 'petals') {
    shape = new THREE.CircleGeometry(0.12, 6);
    shape.scale(1, 0.6, 1); // 花びらの細長い形
  } else if (type === 'leaves') {
    shape = leafGeometry(THREE);
  } else {
    shape = new THREE.PlaneGeometry(0.16, 0.09);
  }
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(shape, material, count);
  mesh.frustumCulled = false;
  for (let i = 0; i < count; i++) mesh.setColorAt(i, palette[i % palette.length]);
  mesh.instanceColor.needsUpdate = true;
  group.add(mesh);
  const dummy = new THREE.Object3D();
  const axis = new Float32Array(count * 3); // 粒ごとの回る向き
  for (let i = 0; i < count * 3; i++) axis[i] = between(-1, 1);

  return {
    object: group,
    update(dt, center) {
      if (center) group.position.copy(center);
      if (reduceMotion && placed) return;
      placed = true;
      time += dt;
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        home[j + 1] -= fall[i] * dt;
        wrap(i);
        dummy.position.set(
          home[j] + Math.sin(time * 0.9 + phase[i]) * motion.sway,
          home[j + 1],
          home[j + 2] + Math.cos(time * 0.6 + phase[i]) * motion.sway,
        );
        const spin = time * motion.spin + phase[i];
        dummy.rotation.set(spin * axis[j], spin * axis[j + 1], spin * axis[j + 2]);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      shape.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
