// 360 度のオブジェクトを押したときの演出（docs/specs/ar360-tap-burst.md）。押した物から粒が周りに弾ける。
// three.js は呼び出し側から受け取る
import { POINT_TEXTURES } from './ambient.js';

const PER_BURST = 28;
// 続けて押したときに同時に出せる回数。超えたら古い粒から入れ替える
const BURSTS = 8;

// 種類ごとの粒の大きさ（m）と、落ちる速さの増え方（m/秒²。ハートはほとんど落ちずに漂う）
const KINDS = {
  confetti: { width: 0.15, height: 0.09, gravity: 2.6 },
  sparkle: { width: 0.24, height: 0.24, gravity: 0.5 },
  hearts: { width: 0.24, height: 0.24, gravity: 0.2 },
  stars: { width: 0.24, height: 0.24, gravity: 1.4 },
  petals: { gravity: 1.1 },
  notes: { width: 0.26, height: 0.26, gravity: 0.2 },
};
// 桜の花びらは、物の色に関わらずこの色にする（青や緑だと花びらに見えない）
const PETAL_COLORS = [0xffb7c5, 0xff8fab, 0xffd9e2];
// 向きのある薄い粒は回しながら落とす。回る速さ（ラジアン/秒の上限）
const SPINS = { confetti: 7, petals: 4.5 };
// この距離より遠い物は、離れた分だけ大きく弾けさせて、同じくらいの見かけにする
const NEAR = 5;
// 物の大きさ 1 あたりの、粒が出始める所（物の表面の近く）と、消えるまでに飛ぶ距離のおよその上限（m）
const START = 0.4;
const TRAVEL = 1.7;
// 命の終わりの、この割合のあいだに小さくなって消える
const SHRINK = 0.4;

const between = (min, max) => min + Math.random() * (max - min);

/** 桜の花びら。先に切れ込みがある（長さ 0.2 m） */
function petalGeometry(THREE) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.1);
  s.bezierCurveTo(0.08, -0.05, 0.1, 0.04, 0.035, 0.1);
  s.lineTo(0, 0.065);
  s.lineTo(-0.035, 0.1);
  s.bezierCurveTo(-0.1, 0.04, -0.08, -0.05, 0, -0.1);
  return new THREE.ShapeGeometry(s, 6);
}

/**
 * 押したときの演出を作る。type が none（または設定が無い）ときは null を返す。sceneColors は置いた物の色。
 * 返したもの: object（シーンに足す）、burst(center, color, size, viewer)（弾けさせる。size は物の大きさの倍率、viewer は見る人の位置）、
 * update(dt, facing, viewer)（毎フレーム呼ぶ。facing はカメラの向き）
 */
export function createTapBurst(THREE, type, sceneColors) {
  const kind = KINDS[type];
  if (!kind) return null;
  const spinning = SPINS[type];
  const count = PER_BURST * BURSTS;
  const material = spinning
    ? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({
        map: POINT_TEXTURES[type](THREE),
        transparent: true,
        depthWrite: false,
      });
  const mesh = new THREE.InstancedMesh(
    type === 'petals' ? petalGeometry(THREE) : new THREE.PlaneGeometry(kind.width, kind.height),
    material,
    count,
  );
  // 粒は置いた所から広がるので、群の大きさで画面外と判断して消さない
  mesh.frustumCulled = false;
  // 奥行きを書かない粒は、周囲の演出のホタル（1）の後に描く。先だと、奥のホタルの光が粒の上に重なる
  if (!spinning) mesh.renderOrder = 2;
  const white = new THREE.Color(0xffffff);
  const pieces = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, white);
    return {
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      turn: new THREE.Vector3(),
      gravity: 0,
      scale: 0,
      color: white,
      away: 0,
      life: 0,
      span: 1,
    };
  });
  // 押した物の色を使わない種類の色
  const fixedPalettes = {
    confetti: [...sceneColors.map((hex) => new THREE.Color(hex)), white],
    petals: PETAL_COLORS.map((hex) => new THREE.Color(hex)),
  };
  const dummy = new THREE.Object3D();
  function place(piece, i, facing) {
    dummy.position.copy(piece.position);
    // 頭の上の物から落ちてきた粒が目の前を通っても、弾けている間に歩いて粒の中へ入っても、画面をふさがないように縮める
    const size = Math.min(piece.scale, piece.away);
    dummy.scale.setScalar(size * Math.min(1, piece.life / piece.span / SHRINK));
    if (spinning) {
      const spin = piece.life * spinning;
      dummy.rotation.set(spin * piece.turn.x, spin * piece.turn.y, spin * piece.turn.z);
    } else dummy.quaternion.copy(facing);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  pieces.forEach((piece, i) => {
    place(piece, i, dummy.quaternion);
  });

  const drawn = [...pieces];
  let next = 0;
  const direction = new THREE.Vector3();
  const toViewer = new THREE.Vector3();
  return {
    object: mesh,
    burst(center, color, size, viewer) {
      const distance = toViewer.copy(viewer).sub(center).length();
      toViewer.normalize();
      const reach = Math.max(1, size, distance / NEAR);
      // 近い物では、見る人の側へ飛ぶ分を距離の半分までに抑え、粒も小さくする（目の前まで来て画面をふさがない）
      const forward = Math.min(1, (0.5 * distance) / (START * size + TRAVEL * reach));
      const scale = Math.min(reach, distance / 2.5);
      const base = new THREE.Color(color);
      const palette = fixedPalettes[type] ?? [base, base.clone().lerp(white, 0.35)];
      for (let k = 0; k < PER_BURST; k++) {
        const piece = pieces[next];
        // どの向きにも均等に散らす
        const up = between(-1, 1);
        const angle = Math.random() * Math.PI * 2;
        const flat = Math.sqrt(1 - up * up);
        direction.set(Math.cos(angle) * flat, up, Math.sin(angle) * flat);
        const toward = direction.dot(toViewer);
        if (toward > 0) direction.addScaledVector(toViewer, toward * (forward - 1));
        // 物の表面の近くから出す（中心から出すと、出始めが物の中に隠れる）
        piece.position.copy(center).addScaledVector(direction, START * size);
        piece.velocity.copy(direction).multiplyScalar(between(1.6, 3) * reach);
        // 物の上へ少し持ち上げてから落とす
        piece.velocity.y += 0.6 * reach;
        piece.turn.set(between(-1, 1), between(-1, 1), between(-1, 1));
        piece.gravity = kind.gravity * reach;
        piece.scale = scale * between(0.8, 1.2);
        piece.span = between(1.1, 1.7);
        piece.life = piece.span;
        piece.color = palette[k % palette.length];
        next = (next + 1) % count;
      }
    },
    update(dt, facing, viewer) {
      let moving = false;
      for (const piece of pieces) {
        if (piece.life <= 0) continue;
        moving = true;
        piece.life = Math.max(0, piece.life - dt);
        piece.velocity.multiplyScalar(0.15 ** dt);
        piece.velocity.y -= piece.gravity * dt;
        piece.position.addScaledVector(piece.velocity, dt);
        piece.away = piece.position.distanceTo(viewer);
      }
      if (!moving) return;
      // 透ける粒は奥行きを書かないので、遠い粒から描く（奥の粒が手前の粒の上に出ないように）
      drawn.sort((a, b) => b.away - a.away);
      drawn.forEach((piece, i) => {
        place(piece, i, facing);
        mesh.setColorAt(i, piece.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
  };
}
