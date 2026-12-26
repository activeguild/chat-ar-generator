// 周囲の演出（雪・桜・紙吹雪・きらめき・シャボン玉・ハート・落ち葉・音符・星・雨・ランタン・蝶・ホタル・流れ星・バラの花びら・羽・風船）。生成ページ（ar360.js）と 3D の編集画面（scene-editor.js）の両方で使う。
// 位置は体験する人が原点（高さ 0 が目の高さ）。粒は体験する人の周り（水平に INNER〜OUTER m）を満たし、
// 群ごと体験する人に付いて動く（歩いて近づくで前後に動いても、周りから粒が無くならない）。
// three.js は呼び出し側から受け取る（生成ページと編集画面で読み込み方が違うため）

const INNER = 2;
const OUTER = 12;
// 床（目の高さの 1.6 m 下）。粒の高さは Float32Array に入れるので、同じ精度にしておく（-1.6 のままだと、
// 下の端に出し直した粒の値がわずかに下回り、進みが 0 秒のフレームで上の端へ飛ぶ）
const BOTTOM = Math.fround(-1.6);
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
  lanterns: { few: 24, normal: 48, many: 90 },
  butterflies: { few: 40, normal: 80, many: 160 },
  fireflies: { few: 120, normal: 240, many: 480 },
  // 空に同時に見える数ではなく、くり返し流れる流れ星の数。ほとんどの間は消えている
  shootingStars: { few: 20, normal: 40, many: 80 },
  rosePetals: { few: 90, normal: 180, many: 360 },
  feathers: { few: 70, normal: 140, many: 280 },
  balloons: { few: 40, normal: 90, many: 160 },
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
  lanterns: { fall: [-0.35, -0.15], sway: 0.35, spin: 0 },
  rosePetals: { fall: [0.35, 0.6], sway: 0.5, spin: 1.3 },
  // 羽は回さず、横の揺れに合わせて傾ける（回すと落ち葉に見える）
  feathers: { fall: [0.2, 0.35], sway: 0.8, spin: 0 },
  balloons: { fall: [-0.6, -0.3], sway: 0.3, spin: 0 },
};
// 大きいので、東西と南北の揺れが重なって内側へ寄っても、体験する人から 2 m より近づかない所に置く
const WIDE_SHEET_INNER = { rosePetals: 2.75, feathers: 3.2 };
const FEATHER_ROCK = (35 * Math.PI) / 180;
// 立体の粒（ランタン・風船）が、上下の端で大きさを変える高さ（m）
const SOLID_FADE = 0.8;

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

// ランタンは大きいので、近すぎて景色とオブジェクトをふさがないよう、横に揺れても 3.5 m より近くに来ない所に置く
const LANTERN_INNER = 4;
const LANTERN_DIM = 0.8; // 揺らぎのいちばん暗いときの明るさ
const LANTERN_HALO = 0.95; // にじみの直径（m）

// 風船も大きいので、横に揺れても 3 m より近くに来ない所に置く
const BALLOON_INNER = 3.5;
const SOLID_INNER = { lanterns: LANTERN_INNER, balloons: BALLOON_INNER };

// 蝶は、大きな輪に小さな輪を重ねた道を飛ぶ。小さな輪の速さ（半径 × 速さの倍率）を大きな輪より遅くして、
// 止まる・急に向きを変える所を作らない。輪の外側でも体験する人の 2 m より近くに来ない所に置く
const BUTTERFLY_LOOP = 0.9;
const BUTTERFLY_WAVER = 0.15;
const BUTTERFLY_WAVER_SPEED = -2.3;
const BUTTERFLY_INNER = 3.2;
const BUTTERFLY_BOTTOM = -1.2;
const BUTTERFLY_TOP = 6;
const BUTTERFLY_BOB = 0.3;
const BUTTERFLY_PITCH = 0.6; // 頭を上げる角度。水平だと、目の高さの蝶が線にしか見えない
const BUTTERFLY_REST = 0.4; // 動かさないときの羽の角度
const BUTTERFLY_EDGE = 0.13; // 羽の縁と体の明るさ（選んだ色に掛ける）

// ホタルは低い所だけを漂う。体験する人の 2 m より近くに来ない所に置く
const FIREFLY_INNER = 2.7;
const FIREFLY_OUTER = 9; // これより遠いと、小さくて光に気づかない
const FIREFLY_BOTTOM = -1.3;
const FIREFLY_TOP = 2.2;
const FIREFLY_SIZE = 0.5; // にじみまで入れた直径（m）
const FIREFLY_CORE = 1.6; // 選んだ色に掛ける明るさ。絵の中心は白に近く、まわりのにじみは選んだ色に見える
const FIREFLY_STILL = 0.4; // 動かさないときの、いちばん暗いホタルの明るさ

// 流れ星。物の手前を横切らないよう、景色の球（50 m）のすぐ内側を流れる（物は 20 m まで置けるが、
// 「散らす」の並べ方では 28 m まで離れ、「歩いて近づく」では反対側の物がさらに遠くなる）
const STAR_RADIUS = 45;
// 3D の編集画面のカメラは、置いた物の輪を 47 m 離れた外から見る。同じ 45 m ではカメラのすぐ前を横切るので、小さくする
const STAR_RADIUS_EDITOR = 24;
const STAR_WIDTH = 1.1; // にじみまで入れた幅（m。STAR_RADIUS のとき）
const STAR_TAIL = 0.55; // 尾の長さ（1 本の道のりに対する割合）
const STAR_STILL = 0.6; // 動かさないときに、道のりのどこで止めておくか

const between = (min, max) => min + Math.random() * (max - min);

function randomSpot(inner, outer = OUTER) {
  const angle = Math.random() * Math.PI * 2;
  // 面積で均一になるよう半径の 2 乗で選ぶ（内側に偏らせない）
  const r = Math.sqrt(between(inner * inner, outer * outer));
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

// ランタンのまわりのにじみ。中心から端までなだらかに消える
function glowTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.5)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  gr.addColorStop(0.7, 'rgba(255,255,255,0.05)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ホタル: 小さな明るい芯と、まわりのにじみ。にじみは芯より暗い灰色にして、粒の色を掛けたときに選んだ色が出るようにする
function fireflyTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.08, 'rgba(255,255,255,1)');
  gr.addColorStop(0.17, 'rgba(160,160,160,0.65)');
  gr.addColorStop(0.45, 'rgba(160,160,160,0.2)');
  gr.addColorStop(1, 'rgba(160,160,160,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// 流れ星: 左の端が尾の先、右の端が頭。まわりは芯より暗い灰色にして、粒の色を掛けたときに選んだ色が出るようにする
function shootingStarTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d');
  // 縦（幅の向き）のにじみに、横（尾の向き）の濃さを掛ける
  const across = g.createLinearGradient(0, 0, 0, 32);
  across.addColorStop(0, 'rgba(170,170,170,0)');
  across.addColorStop(0.34, 'rgba(170,170,170,0.3)');
  across.addColorStop(0.44, 'rgba(255,255,255,1)');
  across.addColorStop(0.56, 'rgba(255,255,255,1)');
  across.addColorStop(0.66, 'rgba(170,170,170,0.3)');
  across.addColorStop(1, 'rgba(170,170,170,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 128, 32);
  g.globalCompositeOperation = 'destination-in';
  const along = g.createLinearGradient(0, 0, 128, 0);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  along.addColorStop(0.95, 'rgba(255,255,255,1)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, 128, 32);
  const texture = new THREE.CanvasTexture(c);
  // 細長く写るので、縮小用の画像（ミップマップ）を使うと芯が周りの透明な画素と平均されて消える（雨と同じ）
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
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

/** 点を描く直前に、そのカメラから遠い順に並べ替える（撮影・編集画面など、どのカメラで描いても正しい順になる）。画像トラッキングのタップの演出でも使う */
export function sortBeforeRender(THREE, points, count) {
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

/** 点の絵（押したときの演出（tap-burst.js）と、画像トラッキングのタップの演出でも使う） */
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

/** 頂点ごとの明るさを付けた形。粒ごとの色が掛かる */
function shadedGeometry(THREE, position, light, index) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  const tint = light.flatMap((v) => [v, v, v]);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  if (index) geometry.setIndex(index);
  return geometry;
}

// バラの花びら: 幅の広い丸い形（長さ 0.28 m）。両脇と先を手前へ反らし、横から見ても線にならないようにする
const ROSE_SIDES = 24;
const ROSE_RINGS = 3;

function rosePetalGeometry(THREE) {
  const position = [];
  const light = [];
  const index = [];
  for (let ring = 0; ring <= ROSE_RINGS; ring++) {
    for (let side = 0; side < ROSE_SIDES; side++) {
      // 0 が付け根。先（π）へ行くほど幅が広く、先の真ん中は少しくぼむ
      const turn = (side / ROSE_SIDES) * Math.PI * 2;
      const up = (1 - Math.cos(turn)) / 2;
      const notch = 0.012 * Math.exp(-(((turn - Math.PI) / 0.3) ** 2));
      const reach = ring / ROSE_RINGS;
      const x = reach * 0.135 * Math.sin(turn) * (0.42 + 0.72 * up ** 0.7);
      const y = reach * (0.288 * up - 0.14 - notch);
      const v = (y + 0.14) / 0.28;
      position.push(x, y, 3 * x * x + 1.6 * (y + 0.02) ** 2);
      light.push(0.55 + 0.45 * Math.min(1, v / 0.7));
      if (ring === 0) continue;
      const next = (side + 1) % ROSE_SIDES;
      const [near, far] = [(ring - 1) * ROSE_SIDES, ring * ROSE_SIDES];
      index.push(near + side, far + side, far + next, near + side, far + next, near + next);
    }
  }
  return shadedGeometry(THREE, position, light, index);
}

// 羽: 軸の両側に、先へ斜めに伸びる毛の束を並べる（長さ 0.46 m）。束ごとに明るさを変えて、白い羽でも毛の筋が見えるようにする
const FEATHER_BARBS = 16;
const FEATHER_SPLITS = [6, -9]; // 割れ目の上の束の番号（負は反対側）
const FEATHER_RIM = 0.8; // 軸からこの割合より外を縁とみなす

function featherGeometry(THREE) {
  const position = [];
  const light = [];
  // 軸の上の点。先ほど横と手前へ反る
  const spine = (v) => [0.012 * Math.sin(v * Math.PI), -0.23 + 0.46 * v, 0.1 * (v - 0.35) ** 2];
  const add = (points, lights) => {
    for (const [x, y, z] of points) position.push(x, y, z);
    light.push(...lights);
  };
  for (const side of [1, -1]) {
    for (let i = 0; i < FEATHER_BARBS; i++) {
      // 下の 2 割は軸だけ
      const from = 0.2 + (0.8 * i) / FEATHER_BARBS;
      const to = 0.2 + (0.8 * (i + 1)) / FEATHER_BARBS;
      const reach = (v) => {
        const t = (v - 0.2) / 0.8;
        // 片側を広くし、付け根のふわふわした毛から先へ細くする
        return (side === 1 ? 0.062 : 0.048) * Math.sin(Math.PI * (0.1 + 0.9 * t ** 0.9)) ** 0.7;
      };
      const edge = (v) => {
        const [x, y, z] = spine(v);
        return [x + side * reach(v), y + reach(v) * 0.75, z + reach(v) * 0.35];
      };
      // 束の間を 2 か所だけ割って、葉ではなく羽に見せる
      const split = FEATHER_SPLITS.includes(side * i);
      const [low, high] = [spine(from), spine(to)];
      const [lowEdge, highEdge] = [edge(split ? from + (to - from) * 0.55 : from), edge(to)];
      const inside = (a, b) => a.map((v, k) => v + (b[k] - v) * FEATHER_RIM);
      const [lowIn, highIn] = [inside(low, lowEdge), inside(high, highEdge)];
      const tone = i % 2 === 0 ? 1 : 0.88;
      add([low, lowIn, highIn, low, highIn, high], [0.86, tone, tone, 0.86, tone, 0.86]);
      // 白い背景でも輪郭が分かるように、縁へ向かって暗くする
      add([lowIn, lowEdge, highEdge, lowIn, highEdge, highIn], [tone, 0.7, 0.7, tone, 0.7, tone]);
    }
  }
  for (let i = 0; i < 12; i++) {
    const at = (v) => {
      const [x, y, z] = spine(v);
      const half = 0.0045 * (1 - 0.8 * v);
      // 毛の板と同じ高さだと、重なる所がちらつくので、軸を少し手前に置く
      return [
        [x - half, y, z + 0.002],
        [x + half, y, z + 0.002],
      ];
    };
    const [a, b] = at(i / 12);
    const [c, d] = at((i + 1) / 12);
    add([a, b, c, c, b, d], Array(6).fill(0.68));
  }
  return shadedGeometry(THREE, position, light);
}

// ランタン: 口が下・丸い頭が上の紙の袋。明るさは頂点の色で付け、粒ごとの色が掛かる。
// 1 を超える値は、口の近くを元の色より白っぽく明るくするため
const LANTERN_PROFILE = [
  // 半径, 高さ, 明るさ（赤・緑・青）
  [0, -0.27, 1.6, 2.4, 3],
  [0.1, -0.29, 1.4, 1.8, 2],
  [0.17, -0.32, 0.5, 0.45, 0.4],
  [0.18, -0.3, 1.25, 1.5, 1.6],
  [0.22, -0.1, 1.05, 1.15, 1.15],
  [0.25, 0.1, 0.9, 0.8, 0.75],
  [0.23, 0.23, 0.75, 0.6, 0.5],
  [0.14, 0.31, 0.62, 0.46, 0.38],
  [0, 0.33, 0.55, 0.4, 0.32],
];
const LANTERN_SIDES = 20;

function lanternGeometry(THREE) {
  const shape = new THREE.LatheGeometry(
    LANTERN_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)),
    LANTERN_SIDES,
  );
  // LatheGeometry の頂点は、縦の 1 列ずつ（断面の点の順）に並ぶ
  const tint = [];
  for (let side = 0; side <= LANTERN_SIDES; side++) {
    for (const [, , r, g, b] of LANTERN_PROFILE) tint.push(r, g, b);
  }
  shape.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return shape;
}

// 風船: ひもの下の端から、結び目・丸い風船の頂まで（半径, 高さ）。全体の高さ 1.1 m・幅 0.44 m
const BALLOON_KNOT = -0.29;
const BALLOON_STRING_END = -0.84;
const BALLOON_STRING_RADIUS = 0.008;
const BALLOON_STRING_STEPS = 6;
const BALLOON_BODY = [
  [0.035, -0.29],
  [0.018, -0.26],
  [0.06, -0.225],
  [0.13, -0.15],
  [0.19, -0.05],
  [0.22, 0.05],
  [0.21, 0.14],
  [0.165, 0.21],
  [0.09, 0.25],
  [0, 0.26],
];
const BALLOON_SIDES = 16;

function balloonGeometry(THREE) {
  const profile = [];
  for (let i = 0; i <= BALLOON_STRING_STEPS; i++) {
    const y = BALLOON_STRING_END + ((BALLOON_KNOT - BALLOON_STRING_END) * i) / BALLOON_STRING_STEPS;
    profile.push([BALLOON_STRING_RADIUS, y]);
  }
  const shape = new THREE.LatheGeometry(
    [...profile, ...BALLOON_BODY].map(([r, y]) => new THREE.Vector2(r, y)),
    BALLOON_SIDES,
  );
  // ひもだけをゆるく波打たせる。結び目の所では 0 にして、風船から離れないようにする
  const at = shape.getAttribute('position');
  const normal = shape.getAttribute('normal');
  for (let i = 0; i < at.count; i++) {
    const down = (BALLOON_KNOT - at.getY(i)) / (BALLOON_KNOT - BALLOON_STRING_END);
    if (down <= 0) continue;
    at.setX(i, at.getX(i) + 0.03 * Math.sin(down * Math.PI * 2));
    at.setZ(i, at.getZ(i) + 0.03 * down * Math.sin(down * Math.PI * 3));
    // 細いひもに照りが付くと、白い点がちらつく。照りの付かない下向きの面にする
    normal.setXYZ(i, 0, -1, 0);
  }
  return shape;
}

/**
 * 風船の材質。光の向きは見る人から決める（左上が明るく、縁が暗い。左上に小さな照り）。
 * 白い背景でも白い風船の輪郭が分かるように、明るい左上の縁も少し暗くする。
 * 場面のライトを使うと、360 度・編集画面・画像トラッキングで明るさが変わり、選んだ色に見えなくなる
 */
function balloonMaterial(THREE) {
  const material = new THREE.MeshMatcapMaterial();
  // uv は、見る人から見た面の向き（0.5 が正面、左上が uv の左上）
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
      `vec2 facingUv = ( uv - 0.5 ) * 2.0;
      float lit = 1.0 - 0.42 * smoothstep( 0.35, 1.45, distance( facingUv, vec2( - 0.3, 0.4 ) ) );
      lit *= 1.0 - 0.16 * smoothstep( 0.78, 0.98, length( facingUv ) );
      float shine = 0.75 * ( 1.0 - smoothstep( 0.1, 0.24, distance( facingUv * vec2( 1.25, 1.0 ), vec2( - 0.5, 0.5 ) ) ) );
      vec3 outgoingLight = mix( diffuseColor.rgb * lit, vec3( 1.0 ), shine );`,
    );
  };
  return material;
}

/** 右の羽（上から見て +X が右・-Z が頭）。前の羽・後ろの羽・体の右半分。明るさは頂点の色で付け、粒ごとの色が掛かる */
function wingGeometry(THREE) {
  const position = [];
  const tint = [];
  const add = (points, height, light) => {
    for (const p of points) {
      position.push(p.x, height, -p.y);
      tint.push(light, light, light);
    }
  };
  const wing = (shape, height) => {
    const outer = shape.getPoints(6).slice(0, -1); // 最後の点は始めの点と同じ
    // 付け根へ縮めた形を内側にする（縁は羽の先ほど太く、付け根では細くなる）
    const inner = outer.map((p) => new THREE.Vector2(p.x * 0.8, p.y * 0.8));
    for (const face of THREE.ShapeUtils.triangulateShape(inner, [])) {
      add(
        face.map((k) => inner[k]),
        height,
        1,
      );
    }
    outer.forEach((p, k) => {
      const next = (k + 1) % outer.length;
      const strip = [p, outer[next], inner[next], p, inner[next], inner[k]];
      add(strip, height, BUTTERFLY_EDGE);
    });
  };
  const fore = new THREE.Shape();
  fore.moveTo(0, 0);
  fore.bezierCurveTo(0.03, 0.08, 0.1, 0.17, 0.19, 0.16);
  fore.bezierCurveTo(0.22, 0.14, 0.18, 0.05, 0.15, 0.01);
  fore.bezierCurveTo(0.1, -0.01, 0.05, -0.01, 0, 0);
  const hind = new THREE.Shape();
  hind.moveTo(0, 0);
  hind.bezierCurveTo(0.06, 0.02, 0.13, 0.01, 0.15, -0.04);
  hind.bezierCurveTo(0.16, -0.1, 0.1, -0.15, 0.07, -0.15);
  hind.bezierCurveTo(0.03, -0.13, 0.01, -0.06, 0, 0);
  wing(fore, 0.002);
  wing(hind, -0.002); // 前の羽と同じ高さだと、重なる所がちらつく
  const body = [
    [0, 0.09],
    [0, -0.09],
    [0.012, 0],
  ];
  add(
    body.map(([x, y]) => new THREE.Vector2(x, y)),
    0.006,
    BUTTERFLY_EDGE,
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  return geometry;
}

/** 蝶。1 匹を続きの 2 つ（右の羽・左の羽）で描く。左は右の鏡写し（docs/specs/ambient-butterfly.md） */
function createButterflies(THREE, palette, count, reduceMotion) {
  const shape = wingGeometry(THREE);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(shape, material, count * 2);
  mesh.frustumCulled = false;
  const flock = Array.from({ length: count }, (_, i) => {
    const color = palette[i % palette.length];
    mesh.setColorAt(i * 2, color);
    mesh.setColorAt(i * 2 + 1, color);
    const { x, z } = randomSpot(BUTTERFLY_INNER);
    return {
      home: new THREE.Vector3(x, between(BUTTERFLY_BOTTOM, BUTTERFLY_TOP), z),
      phase: Math.random() * Math.PI * 2,
      turn: between(0.5, 0.8) * (Math.random() < 0.5 ? -1 : 1), // 輪を回る速さと向き（rad/秒）
      beat: between(2.5, 3.5) * Math.PI * 2, // 羽ばたき（rad/秒）
      glide: between(0.7, 1), // 羽ばたきと滑空の入れ替わり（rad/秒）
    };
  });
  const group = new THREE.Group();
  group.frustumCulled = false;
  group.add(mesh);

  const lean = new THREE.Quaternion();
  const heading = new THREE.Object3D();
  heading.rotation.order = 'YXZ';
  const wing = new THREE.Object3D();
  let time = 0;
  let placed = false;

  /** 羽を上げた角度。大きく羽ばたく間と、小さく動かして滑る間を行き来する */
  function wingAngle({ phase, beat, glide }) {
    if (reduceMotion) return BUTTERFLY_REST;
    const effort = THREE.MathUtils.smoothstep(Math.sin(time * glide + phase * 2), -0.4, 0.4);
    return 0.25 + (0.3 + 0.7 * effort) * (0.5 + 0.5 * Math.sin(time * beat + phase));
  }

  return {
    object: group,
    update(dt, center, facing) {
      if (center) group.position.copy(center);
      const still = reduceMotion && placed;
      if (still && !facing) return;
      time += still ? 0 : dt;
      placed = true;
      if (facing) lean.copy(facing);
      flock.forEach((b, i) => {
        const loop = time * b.turn + b.phase;
        const waver = loop * BUTTERFLY_WAVER_SPEED;
        if (reduceMotion) {
          // 輪のずれを足すと、見る向きに合わせて傾けたときに位置まで動く
          wing.position.copy(b.home);
        } else {
          // 飛ぶ道も体と一緒に傾ける（体だけを傾けると、頭が進む向きを向かず、横や後ろへ滑って見える）
          wing.position
            .set(
              Math.cos(loop) * BUTTERFLY_LOOP + Math.cos(waver) * BUTTERFLY_WAVER,
              Math.sin(time * 1.3 + b.phase) * BUTTERFLY_BOB,
              Math.sin(loop) * BUTTERFLY_LOOP + Math.sin(waver) * BUTTERFLY_WAVER,
            )
            .applyQuaternion(lean)
            .add(b.home);
        }
        // 位置の式を時間で微分した、進む向き
        const side = BUTTERFLY_WAVER * BUTTERFLY_WAVER_SPEED;
        const vx = -(Math.sin(loop) * BUTTERFLY_LOOP + Math.sin(waver) * side) * b.turn;
        const vz = (Math.cos(loop) * BUTTERFLY_LOOP + Math.cos(waver) * side) * b.turn;
        heading.rotation.set(BUTTERFLY_PITCH, Math.atan2(-vx, -vz), 0);
        heading.quaternion.premultiply(lean);
        const angle = wingAngle(b);
        for (const mirror of [1, -1]) {
          wing.quaternion.copy(heading.quaternion);
          wing.rotateZ(angle * mirror);
          wing.scale.set(mirror, 1, 1);
          wing.updateMatrix();
          mesh.setMatrixAt(mirror === 1 ? i * 2 : i * 2 + 1, wing.matrix);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      shape.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

/** ホタル。低い所をゆっくり漂い、1 匹ずつ違う調子で、ふわっと光っては消える（docs/specs/ambient-firefly.md） */
function createFireflies(THREE, palette, count, reduceMotion) {
  const spots = new Float32Array(count * 3);
  const col = new Float32Array(count * 4);
  const swarm = Array.from({ length: count }, (_, i) => {
    palette[i % palette.length].toArray(col, i * 4);
    for (let k = 0; k < 3; k++) col[i * 4 + k] *= FIREFLY_CORE;
    const { x, z } = randomSpot(FIREFLY_INNER, FIREFLY_OUTER);
    // 草むらや水辺に見えるよう、低い所ほど多くする
    const y = FIREFLY_BOTTOM + (FIREFLY_TOP - FIREFLY_BOTTOM) * Math.random() ** 2;
    return {
      x,
      y,
      z,
      phase: Math.random() * Math.PI * 2,
      drift: between(0.25, 0.45) * (Math.random() < 0.5 ? -1 : 1), // 漂う速さと向き（rad/秒）
      blink: (Math.PI * 2) / between(3, 5), // 明滅。光の刺激にならないよう、1 回に 3 秒以上かける
    };
  });
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(FIREFLY_SIZE, FIREFLY_SIZE);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 3));
  geo.setAttribute('color', new THREE.InstancedBufferAttribute(col, 4));
  geo.instanceCount = count;
  const texture = fireflyTexture(THREE);
  // 光を足す描き方で色を暗くして消すと、カメラの映像に重ねる透明なキャンバスでは黒ずんだ丸が残るので、透かして消す
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
  });
  // 点（Points）は、中心が画面の外に出ると端末によって丸ごと消える。にじみが大きく目立つので、カメラを向く板で描く。
  // 大きさは横の縮尺だけに合わせる（画像トラッキングで群れを縦に伸ばしても、光は丸いまま）
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec3 spot;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `vec4 mvPosition = modelViewMatrix * vec4( spot, 1.0 );
      mvPosition.xy += position.xy * length( modelViewMatrix[ 0 ].xyz );
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  const lights = new THREE.Mesh(geo, material);
  lights.frustumCulled = false;
  // 奥行きを書かないので、カードなどの部品（0 以下）の後に描く。先だと、部品の手前を漂う光が塗りつぶされ、
  // 部品の縁で急に消える（奥の光は、部品が書いた奥行きで隠れる）
  lights.renderOrder = 1;
  const group = new THREE.Group();
  group.frustumCulled = false;
  group.add(lights);
  let time = 0;
  let placed = false;

  return {
    object: group,
    update(dt, center) {
      if (center) group.position.copy(center);
      if (reduceMotion && placed) return;
      placed = true;
      time += dt;
      swarm.forEach(({ x, y, z, phase, drift, blink }, i) => {
        const t = time * drift + phase;
        spots[i * 3] = x + Math.sin(t) * 0.45 + Math.sin(t * 2.3) * 0.18;
        spots[i * 3 + 1] = y + Math.sin(t * 1.7 + phase) * 0.2;
        spots[i * 3 + 2] = z + Math.cos(t) * 0.45 + Math.cos(t * 2.3) * 0.18;
        // 2 乗して、暗い間を明るい間より少し長くする
        const light = (0.5 + 0.5 * Math.sin(time * blink + phase)) ** 2;
        col[i * 4 + 3] = reduceMotion ? FIREFLY_STILL + (1 - FIREFLY_STILL) * light : light;
      });
      geo.attributes.spot.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

/** 流れ星。空の決まった高さを、光の筋が斜めに流れては消える。1 本ごとに道と間を変えてくり返す（docs/specs/ambient-shooting-star.md） */
function createShootingStars(THREE, palette, count, reduceMotion, place) {
  const radius = place === 'editor' ? STAR_RADIUS_EDITOR : STAR_RADIUS;
  const heads = new Float32Array(count * 3);
  const tails = new Float32Array(count * 3);
  const col = new Float32Array(count * 4);
  const side = Math.random() < 0.5 ? -1 : 1; // 流星群のように、みんな同じ側へ流れる
  const inSky = (azimuth, elevation) =>
    new THREE.Vector3().setFromSphericalCoords(
      radius,
      THREE.MathUtils.degToRad(90 - elevation),
      THREE.MathUtils.degToRad(azimuth),
    );
  /** 次に流れる道。方角は番号ごとの持ち場の中から選び、どちらを向いていても見えるようにする */
  const newPath = (i) => {
    const azimuth = ((i + Math.random()) / count) * 360;
    const elevation = between(24, 55);
    return {
      from: inSky(azimuth, elevation),
      to: inSky(azimuth + side * between(14, 26), elevation - between(8, 14)),
    };
  };
  const sky = Array.from({ length: count }, (_, i) => {
    palette[i % palette.length].toArray(col, i * 4);
    const flight = between(0.8, 1.2); // 流れている秒数
    const period = flight + between(3, 7);
    return {
      period,
      time: Math.random() * period,
      flight,
      path: newPath(i),
    };
  });
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, (STAR_WIDTH * radius) / STAR_RADIUS);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.setAttribute('spot', new THREE.InstancedBufferAttribute(heads, 3));
  geo.setAttribute('tail', new THREE.InstancedBufferAttribute(tails, 3));
  geo.setAttribute('color', new THREE.InstancedBufferAttribute(col, 4));
  geo.instanceCount = count;
  const texture = shootingStarTexture(THREE);
  // 光を足さず、透かして消す（ホタルと同じ。カメラの映像に重ねる透明なキャンバスで黒ずまない）
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    // 帯の表裏は、流れる向きと見る向きで入れ替わる
    side: THREE.DoubleSide,
  });
  // 頭と尾の間に、カメラを向く帯を張る。幅は縦の縮尺に合わせる（画像トラッキングでは横だけを強く縮めるため）
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `attribute vec3 spot;\nattribute vec3 tail;\n${shader.vertexShader}`.replace(
        '#include <project_vertex>',
        `vec4 mvPosition = modelViewMatrix * vec4( spot, 1.0 );
      vec3 tailEnd = ( modelViewMatrix * vec4( tail, 1.0 ) ).xyz;
      vec3 across = cross( mvPosition.xyz - tailEnd, mvPosition.xyz );
      across /= max( length( across ), 1e-6 );
      float unit = length( modelViewMatrix[ 1 ].xyz );
      // 編集画面では流れる所までカメラを寄せられる。目の前を太い帯が横切らないよう、近い筋は消す
      vColor.a *= smoothstep( 8.0, 20.0, length( mix( tailEnd, mvPosition.xyz, 0.5 ) ) / unit );
      mvPosition.xyz = mix( tailEnd, mvPosition.xyz, position.x + 0.5 );
      mvPosition.xyz += across * position.y * unit;
      gl_Position = projectionMatrix * mvPosition;`,
      );
    // 頭の芯（絵の明るい所）だけを白へ寄せる。にじみと尾は選んだ色のまま
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `float whiteHead = smoothstep( 0.7, 0.95, vMapUv.x ) * smoothstep( 0.75, 1.0, diffuseColor.r );
      diffuseColor *= vec4( mix( vColor.rgb, vec3( 1.0 ), whiteHead ), vColor.a );`,
    );
  };
  const streaks = new THREE.Mesh(geo, material);
  streaks.frustumCulled = false;
  // 体験の画面ではいつもいちばん奥なので、花火（-4）より先に描く（どれも奥行きを書かないので、後から描いた方が上に重なる）。
  // 編集画面と画像トラッキングでは物の手前にも来るので、部品（0 以下）の後に描く（ホタルと同じ）
  streaks.renderOrder = place === 'sky' ? -5 : 1;
  const group = new THREE.Group();
  group.frustumCulled = false;
  group.add(streaks);
  const at = new THREE.Vector3();
  let placed = false;

  return {
    object: group,
    update(dt, center) {
      if (center) group.position.copy(center);
      if (reduceMotion && placed) return;
      placed = true;
      sky.forEach((star, i) => {
        star.time += dt;
        if (star.time >= star.period) {
          star.time %= star.period;
          star.path = newPath(i);
        }
        const along = reduceMotion ? STAR_STILL : Math.min(star.time / star.flight, 1);
        const { from, to } = star.path;
        at.lerpVectors(from, to, along).toArray(heads, i * 3);
        at.lerpVectors(from, to, Math.max(along - STAR_TAIL, 0)).toArray(tails, i * 3);
        // ふっと現れ、後ろの半分でゆっくり消える
        col[i * 4 + 3] = Math.min(along / 0.25, 1, (1 - along) / 0.4);
      });
      for (const name of ['spot', 'tail', 'color']) geo.attributes[name].needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

/**
 * 画像トラッキングで、演出の群れを画像の周りに置くときの縦の置き方（lift は画像の中心からの高さ、
 * stretch は縦だけ、spread は横と奥行きだけに掛ける倍率）。画像の幅を 1、群れの縮尺を 0.08 とする。ホタルは低い所だけを漂うので、
 * ほかの種類と同じ置き方では画像の下半分にしか出ない。流れ星は遠くの空の高い所だけを流れるので、近くへ寄せて下げる
 */
export function placeAroundImage(type) {
  if (type === 'shootingStars') return { lift: -0.5, stretch: 0.32, spread: 0.22 };
  return type === 'fireflies' ? { lift: -0.09, stretch: 2.5 } : { lift: -0.2, stretch: 1 };
}

/**
 * 周囲の演出を作る。type が none（または設定が無い）ときは null を返す。
 * 返したもの: object（シーンに足す）、update(dt, center, facing)（毎フレーム呼ぶ。center は体験する人の位置。
 * facing は見る人の向き（カメラの右・上・手前を X・Y・Z にする、群の中の四元数）で、立体のランタンの頭と蝶の背中を
 * 画面の上へ向けるのに使う。省くと +Y が上）、dispose()
 * reduceMotion が true（端末の「視差効果を減らす」）なら、粒は置くだけで動かさない
 */
export function createAmbient(THREE, ambient, { reduceMotion = false, place = 'sky' } = {}) {
  if (!ambient || ambient.type === 'none' || !COUNTS[ambient.type]) return null;
  const { type } = ambient;
  const count = COUNTS[type][ambient.amount] ?? COUNTS[type].normal;
  const motion = MOTION[type];
  const inner = SOLID_INNER[type] ?? WIDE_SHEET_INNER[type] ?? INNER;
  // 色は粒ごとに順に割り当てる（3 色ならおよそ 3 分の 1 ずつ）
  const palette = ambient.colors.map((hex) => new THREE.Color(hex));
  if (type === 'butterflies') return createButterflies(THREE, palette, count, reduceMotion);
  if (type === 'shootingStars')
    return createShootingStars(THREE, palette, count, reduceMotion, place);
  if (type === 'fireflies') return createFireflies(THREE, palette, count, reduceMotion);

  const home = new Float32Array(count * 3); // 揺れの中心（x, y, z）
  const fall = new Float32Array(count);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const spot = randomSpot(inner);
    home[i * 3] = spot.x;
    home[i * 3 + 1] = between(BOTTOM, TOP);
    home[i * 3 + 2] = spot.z;
    fall[i] = between(motion.fall[0], motion.fall[1]);
    phase[i] = Math.random() * Math.PI * 2;
  }
  let time = 0;
  // 一度置いたか。経過時間では見分けない（最初のフレームは 0 秒しか進まないことがある）
  let placed = false;

  // 上下の端を越えた粒を反対側から出し直す（きらめきは上にも下にも漂い、シャボン玉・ハート・音符・ランタン・風船は昇る）
  function wrap(i) {
    const j = i * 3;
    if (home[j + 1] >= BOTTOM && home[j + 1] <= TOP) return;
    const spot = randomSpot(inner);
    home[j] = spot.x;
    home[j + 1] = home[j + 1] < BOTTOM ? TOP : BOTTOM;
    home[j + 2] = spot.z;
  }

  // 立体の粒（ランタン・風船）を passed 秒ぶん昇らせて、dummy をその姿勢に置く（頭は lean の上の向き）。端での大きさ（0〜1）を返す
  function floatUp(i, passed, lean, dummy) {
    const j = i * 3;
    home[j + 1] -= fall[i] * passed;
    wrap(i);
    const y = home[j + 1];
    // 上下の端では小さくして、急に出たり消えたりしないようにする
    const grown = Math.max(0, Math.min(1, (y - BOTTOM) / SOLID_FADE, (TOP - y) / SOLID_FADE));
    const swing = Math.sin(time * 0.6 + phase[i]);
    dummy.position.set(
      home[j] + swing * motion.sway,
      y,
      home[j + 2] + Math.cos(time * 0.45 + phase[i]) * motion.sway,
    );
    dummy.rotation.set(0, phase[i], swing * 0.08);
    dummy.quaternion.premultiply(lean);
    dummy.scale.setScalar(grown);
    dummy.updateMatrix();
    return grown;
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

  if (type === 'lanterns') {
    // 画面に正対する点で描くと、大きいので画面の端で急に消え、見上げても口が見えない。本体は立体にする
    const shape = lanternGeometry(THREE);
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true });
    const body = new THREE.InstancedMesh(shape, material, count);
    body.frustumCulled = false;
    // 色を最初の描画より前に用意する（後から足すと、作り終えたシェーダーに粒ごとの色が入らない）
    for (let i = 0; i < count; i++) body.setColorAt(i, palette[i % palette.length]);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) palette[i % palette.length].toArray(col, i * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const texture = glowTexture(THREE);
    const haloMaterial = new THREE.PointsMaterial({
      size: LANTERN_HALO,
      map: texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    // three.js の点の大きさは画角を見ないので、そのままだと、拡大したときに本体だけが大きくなってにじみが隠れる。
    // 画角の倍率を掛けて、どの画角でも同じ m の大きさにする
    haloMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        'gl_PointSize = size;',
        'gl_PointSize = size * projectionMatrix[ 1 ][ 1 ];',
      );
    };
    const halo = new THREE.Points(geo, haloMaterial);
    halo.frustumCulled = false;
    // にじみ → 本体の順に、透ける物の中で先に描く。にじみは本体の中心を通る板なので、後から描くと、
    // 画面の端では本体の片側だけに重なって明るい帯が付く（transparent は、この順に並べるために付けている）
    halo.renderOrder = -3;
    body.renderOrder = -2;
    group.add(body, halo);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const lean = new THREE.Quaternion();

    return {
      object: group,
      update(dt, center, facing) {
        if (center) group.position.copy(center);
        // 見る人の向きは変わるので、動かさない設定でも合わせ続ける
        const still = reduceMotion && placed;
        if (still && !facing) return;
        const passed = still ? 0 : dt;
        placed = true;
        time += passed;
        if (facing) lean.copy(facing);
        for (let i = 0; i < count; i++) {
          const grown = floatUp(i, passed, lean, dummy);
          body.setMatrixAt(i, dummy.matrix);
          // 揺らぎは 1 往復 3〜5 秒。光の刺激にならないよう、速く・強くしない
          const speed = (Math.PI * 2) / (3 + (phase[i] % 2));
          const light =
            LANTERN_DIM + (1 - LANTERN_DIM) * (0.5 + 0.5 * Math.sin(time * speed + phase[i]));
          color.copy(palette[i % palette.length]).multiplyScalar(light);
          body.setColorAt(i, color);
          dummy.position.toArray(pos, i * 3);
          // にじみは大きさを粒ごとに変えられないので、端では透かして消す。色を暗くすると、
          // カメラの映像に重ねる透明なキャンバスでは、不透明度だけが残って黒ずんだ丸に見える
          col[i * 4 + 3] = grown * light;
        }
        body.instanceMatrix.needsUpdate = true;
        body.instanceColor.needsUpdate = true;
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
      dispose() {
        shape.dispose();
        material.dispose();
        body.dispose();
        geo.dispose();
        haloMaterial.dispose();
        texture.dispose();
      },
    };
  }

  if (type === 'balloons') {
    const shape = balloonGeometry(THREE);
    const material = balloonMaterial(THREE);
    const mesh = new THREE.InstancedMesh(shape, material, count);
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) mesh.setColorAt(i, palette[i % palette.length]);
    group.add(mesh);
    const dummy = new THREE.Object3D();
    const lean = new THREE.Quaternion();

    return {
      object: group,
      update(dt, center, facing) {
        if (center) group.position.copy(center);
        // 見る人の向きは変わるので、動かさない設定でも合わせ続ける
        const still = reduceMotion && placed;
        if (still && !facing) return;
        const passed = still ? 0 : dt;
        placed = true;
        time += passed;
        if (facing) lean.copy(facing);
        for (let i = 0; i < count; i++) {
          floatUp(i, passed, lean, dummy);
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

  // 桜・紙吹雪・落ち葉・バラの花びら・羽は向きのある薄い板を回しながら落とす（1 回の描画で全部を描く）
  let shape;
  if (type === 'petals') {
    shape = new THREE.CircleGeometry(0.12, 6);
    shape.scale(1, 0.6, 1); // 花びらの細長い形
  } else if (type === 'leaves') {
    shape = leafGeometry(THREE);
  } else if (type === 'rosePetals') {
    shape = rosePetalGeometry(THREE);
  } else if (type === 'feathers') {
    shape = featherGeometry(THREE);
  } else {
    shape = new THREE.PlaneGeometry(0.16, 0.09);
  }
  const material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    vertexColors: shape.hasAttribute('color'),
  });
  const mesh = new THREE.InstancedMesh(shape, material, count);
  mesh.frustumCulled = false;
  for (let i = 0; i < count; i++) mesh.setColorAt(i, palette[i % palette.length]);
  mesh.instanceColor.needsUpdate = true;
  group.add(mesh);
  const dummy = new THREE.Object3D();
  const tilt = new THREE.Quaternion();
  const hinge = new THREE.Vector3();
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
        const swayX = Math.sin(time * 0.9 + phase[i]);
        const swayZ = Math.cos(time * 0.6 + phase[i]);
        dummy.position.set(
          home[j] + swayX * motion.sway,
          home[j + 1],
          home[j + 2] + swayZ * motion.sway,
        );
        if (type === 'feathers') {
          // 水平に近いと横から線に見えるので、少し立てて寝かせる
          dummy.rotation.set(0.8 + 0.4 * axis[j], phase[i], 0.6 * axis[j + 1], 'YXZ');
          // 揺れた側が上がるように傾ける。どの方角から見ても揺れと合うように、前後の揺れにも合わせる
          hinge.set(-swayZ, 0, swayX);
          const lean = hinge.length();
          if (lean > 0) hinge.divideScalar(lean);
          dummy.quaternion.premultiply(tilt.setFromAxisAngle(hinge, lean * FEATHER_ROCK));
        } else {
          const spin = time * motion.spin + phase[i];
          dummy.rotation.set(spin * axis[j], spin * axis[j + 1], spin * axis[j + 2]);
        }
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
