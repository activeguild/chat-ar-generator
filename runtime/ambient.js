// 周囲の演出（雪・桜・紙吹雪・きらめき）。生成ページ（ar360.js）と 3D の編集画面（scene-editor.js）の両方で使う。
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
};

// 種類ごとの動き。fall は落ちる速さ（m/秒）、sway は横の揺れ（m）、spin は回る速さ（rad/秒）
const MOTION = {
  snow: { fall: [0.5, 0.9], sway: 0.25, spin: 0 },
  sparkle: { fall: [-0.08, 0.08], sway: 0.4, spin: 0 },
  petals: { fall: [0.35, 0.65], sway: 0.5, spin: 1.6 },
  confetti: { fall: [0.9, 1.5], sway: 0.3, spin: 5 },
};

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

  // 上下の端を越えた粒を反対側から出し直す（きらめきは上にも下にも漂う）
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

  if (type === 'snow' || type === 'sparkle') {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const texture = dotTexture(THREE);
    const material = new THREE.PointsMaterial({
      size: type === 'snow' ? 0.22 : 0.26,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      // きらめきは重なると明るく光らせる。雪は白い背景でも見えるよう普通に重ねる
      blending: type === 'sparkle' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    group.add(points);

    return {
      object: group,
      update(dt, center) {
        if (center) group.position.copy(center);
        if (reduceMotion && time > 0) return;
        time += dt;
        for (let i = 0; i < count; i++) {
          const j = i * 3;
          home[j + 1] -= fall[i] * dt;
          wrap(i);
          pos[j] = home[j] + Math.sin(time * 0.7 + phase[i]) * motion.sway;
          pos[j + 1] = home[j + 1];
          pos[j + 2] = home[j + 2] + Math.cos(time * 0.5 + phase[i]) * motion.sway;
          if (type === 'sparkle') {
            // 粒ごとに違う速さで明滅させる
            const c = palette[i % palette.length];
            const f = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * (2 + (phase[i] % 3)) + phase[i]));
            col[j] = c.r * f;
            col[j + 1] = c.g * f;
            col[j + 2] = c.b * f;
          }
        }
        geo.attributes.position.needsUpdate = true;
        if (type === 'sparkle') geo.attributes.color.needsUpdate = true;
      },
      dispose() {
        geo.dispose();
        material.dispose();
        texture.dispose();
      },
    };
  }

  // 桜・紙吹雪は向きのある薄い板を回しながら落とす（1 回の描画で全部を描く）
  const shape =
    type === 'petals' ? new THREE.CircleGeometry(0.12, 6) : new THREE.PlaneGeometry(0.16, 0.09);
  if (type === 'petals') shape.scale(1, 0.6, 1); // 花びらの細長い形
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
      if (reduceMotion && time > 0) return;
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
