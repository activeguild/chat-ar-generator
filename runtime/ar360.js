// 360 度 AR のランタイム。activeguild/360ar の index.html を、設定（JSON）で組み立てられる形にしたもの。
// 生成ページの index.html が three.js と一緒に読み込み、startAr360(THREE, config) を呼ぶ。
// ページの DOM（開始画面・HUD・ボタン）は index.html 側にあり、ここでは id で参照する。
import { createAmbient } from './ambient.js';
import { createSoundGate, playAmbientSound } from './ambient-sound.js';
import { createAutoLook } from './auto-look.js';
import { createClearSound } from './clear-sound.js';
import {
  cameraOnReturn,
  canSound,
  isLive,
  keepSoundAwake,
  onReturn,
  openCameraStream,
  soundWhenAwake,
  wakeSound,
} from './come-back.js';
import { createContextGuard } from './context-lost.js';
import { createFindHint, nearestInView } from './find-hint.js';
import { burstAxes, createFireworks, RISE_SECONDS, riseDirection } from './firework-shapes.js';
import { startFoundList } from './found-list.js';
import { createFramePace } from './frame-pace.js';
import { createLinkLine, linkOrder } from './link-line.js';
import { createLookHint } from './look-hint.js';
import { startLpCompare } from './lp-compare.js';
import { startLpCountdown } from './lp-countdown.js';
import { keepStill, startLpScenery } from './lp-scenery.js';
import { revealOnScroll } from './lp-scroll-in.js';
import { startLpShare } from './lp-share.js';
import { coverHud, keepStartInView, leaveLp, lpHasFocus } from './lp-start-button.js';
import { startOpenOnPhone } from './open-on-phone.js';
import { createPartInfo } from './part-info.js';
import { drawPhotoPaper } from './photo-paper.js';
import { loadPhotoQr } from './photo-qr-load.js';
import { bindPhotoButtons, bindPhotoTimer } from './photo-timer.js';
import { createHand, handGuide } from './pick-up.js';
import { createSceneTour, createTourGuide } from './scenery-tour.js';
import { startScratch } from './scratch.js';
import {
  addAccents,
  balloonGeometry,
  cakeGeometry,
  carGeometry,
  christmasTreeGeometry,
  darumaGeometry,
  faceViewer,
  flatGeometry,
  GLOW_EMISSIVE,
  giftGeometry,
  glowHalo,
  houseGeometry,
  snowmanGeometry,
  spinShape,
  treasureChestGeometry,
  trophyGeometry,
} from './shapes.js';
import { copyUrl as copyText, shareOnClick } from './share-url.js';
import { createSparkPoints } from './spark-points.js';
import { createTapBurst } from './tap-burst.js';
import { createTapSound } from './tap-sound.js';
import { keepScreenAwake } from './wake-lock.js';

const DEG = Math.PI / 180;
const BASE_FOV = 60; // スマホカメラの縦画角に近い値
// 拡大の上限（R29）。これより狭めると 360 度画像の画素が粗く見える
const MIN_FOV = 30;
const PITCH_LIMIT = 80 * DEG;

// 体験する人の周りを 1 周する秒数。自分が回って追うので、画像トラッキングの中心の周りを回る動きより遅くする
const ORBIT_SECONDS = { slow: 120, normal: 60, fast: 30 };

// 登場（docs/specs/ar360-object-entrance.md・ar360-entrance-style.md）。始まりは ENTRANCE_GAP ずつずらす。
// 物が多くても ENTRANCE_ALL までに全部を出し終える（立体音響が鳴り始める 1.5 秒に、全部が見えているように）
const ENTRANCE_SECONDS = 0.6;
const ENTRANCE_MOVE_SECONDS = 0.9;
const ENTRANCE_GAP = 0.15;
const ENTRANCE_ALL = 1.5;

/** 1 つの物の登場にかける秒数。落ちる・浮き上がる動きは、ふくらむと同じ長さでは速すぎて目で追えない */
export function entranceSeconds(style) {
  return style === 'pop' ? ENTRANCE_SECONDS : ENTRANCE_MOVE_SECONDS;
}

/** 物ごとの、登場の始まる時刻（体験の開始からの秒）。正面に近い順で、同じ角度なら設定に書いた順 */
export function entranceStarts(placements, seconds = ENTRANCE_SECONDS) {
  const fromFront = placements.map(({ azimuth }) =>
    Math.abs(((((azimuth + 180) % 360) + 360) % 360) - 180),
  );
  // 360 / 7 度のような割り切れない方角では、左右の同じ角度にも小数の誤差が出るので、ごく小さい差は同じとみなす
  const order = fromFront
    .map((_, i) => i)
    .sort((a, b) => {
      const diff = fromFront[a] - fromFront[b];
      return Math.abs(diff) < 0.001 ? a - b : diff;
    });
  const gap = Math.min(ENTRANCE_GAP, (ENTRANCE_ALL - seconds) / Math.max(1, order.length - 1));
  const starts = [];
  order.forEach((index, rank) => {
    starts[index] = rank * gap;
  });
  return starts;
}

/** 登場が始まってからの秒数での、大きさの倍率。いったん約 1 割大きくなってから 1 に落ち着く */
export function entranceScale(seconds) {
  if (seconds <= 0) return 0;
  if (seconds >= ENTRANCE_SECONDS) return 1;
  const p = seconds / ENTRANCE_SECONDS - 1;
  return 1 + 2.7 * p ** 3 + 1.7 * p ** 2;
}

// 降ってくる物が着くまでの割合と、着いた後に弾む高さ（落ちた高さに対する割合）
const DROP_LANDS = 0.6;
const DROP_HOP = 0.08;

// はずれを押したときの首振り（docs/specs/find-game-decoy.md）。左右の揺れ幅（m）で、だんだん小さくなって止まる。
// 近い物は同じ幅でも画面で大きく飛ぶので、距離（m）に合わせて狭める
const MISS_SECONDS = 0.5;
export function missShake(seconds, distance) {
  if (seconds >= MISS_SECONDS) return 0;
  const width = Math.min(0.25, 0.06 * distance);
  return width * (1 - seconds / MISS_SECONDS) * Math.sin((seconds / MISS_SECONDS) * Math.PI * 6);
}

// 見つける順番（docs/specs/find-game-order.md）
/** 番号を付けたラベル。index は設定に書いた順（0 から） */
export function orderedLabel(label, index) {
  return label ? `${index + 1}. ${label}` : `${index + 1}`;
}

/**
 * 見つけるまで出すラベル。名前を隠す（docs/specs/find-game-hidden-names.md）なら「？」、順番があれば番号だけ。
 * labelText は見つけた後の名前（順番があれば番号つき）
 */
export function coveredLabel(labelText, index, { hidden, ordered }) {
  if (!hidden) return labelText;
  return ordered ? orderedLabel('', index) : '？';
}

/** 次に見つける物。全部見つけていれば null */
export function nextInOrder(items) {
  return items.find((o) => !o.found) ?? null;
}

/** 見つけた数の表示。next は次に見つける物（順番が無い・全部見つけたなら null）。始めの表示は page.ts の firstCount */
export function countText(found, total, next) {
  const count = `見つけた ${found} / ${total}`;
  return next ? `${count}\n次は ${next.coveredText}` : count;
}

// まだ順番の来ていない物を押したときの案内を出しておく長さ（ミリ秒）
const ORDER_GUIDE_MS = 3000;

const TOUCH_PX = 24;
// 説明の「＋」の印のまわりで、押したとみなす幅（px）
const INFO_TOUCH_MARGIN = 22;
/**
 * 形に当たらなくても、中心から何 px までなら触れたことにするか（しないなら null）。押すしか操作の無い物は、
 * 小さい・遠い・穴があると狙えないため。radius は形の見かけの半径。tight（はずれのあるゲームの物・手に取って見る物）では、
 * 大きい物の横の空いた所を押して選んだことにならないよう、見かけの大きさまでは広げない
 */
export function touchReach(orbitSpeed, tight, radius) {
  if (tight) return TOUCH_PX;
  return orbitSpeed === 0 ? null : Math.max(TOUCH_PX, radius);
}

/** ラベルの画像の、見えている所か（uv は 0〜1）。Sprite の当たり判定は透明な所も含むため。形は makeLabel の角丸の札 */
export function insideLabel({ x, y }) {
  const px = x * 256;
  const nearest = Math.max(40, Math.min(256 - 40, px));
  return Math.hypot(px - nearest, y * 96 - 48) <= 40;
}

/** index の物の中心が、ほかの物に隠れて見えないか。hits は中心へ向けた線に当たった物（手前から）、distance は中心までの距離 */
export function isCovered(hits, index, distance) {
  // 輪の穴などを通して奥の物に当たったのは、隠れているのではない
  return hits.length > 0 && hits[0].index !== index && hits[0].distance < distance;
}

/** 方角 deg（度）の物の、体験する人から見て右の向き。y 軸まわりに turn（ラジアン）回した holder の中での向きで返す */
export function tangentInHolder(deg, turn) {
  const angle = deg * DEG + turn;
  return { x: Math.cos(angle), z: Math.sin(angle) };
}

/**
 * 登場が始まってからの秒数での、大きさの倍率・置いた高さとの差（m）・縦の軸の回り（ラジアン）。
 * 終わると、どの種類もちょうど { scale: 1, y: 0, turn: 0 } になる
 */
export function entrancePose(style, seconds, { height, distance, size }) {
  if (style === 'pop') return { scale: entranceScale(seconds), y: 0, turn: 0 };
  if (seconds <= 0) return { scale: 0, y: 0, turn: 0 };
  if (seconds >= ENTRANCE_MOVE_SECONDS) return { scale: 1, y: 0, turn: 0 };
  const p = seconds / ENTRANCE_MOVE_SECONDS;
  const rest = (1 - p) ** 3;
  if (style === 'spin') return { scale: 1 - rest, y: 0, turn: Math.PI * 2 * (1 - p) ** 2 };
  // 画面に映るのは水平から上下 30 度まで。どの距離でも、ラベルまで画面の外に出る高さから始める
  const outside = distance * 0.8 + size + 1;
  if (style === 'rise') return { scale: 1, y: -Math.max(2, outside + height) * rest, turn: 0 };
  const top = Math.max(2, outside - height);
  if (p < DROP_LANDS) return { scale: 1, y: top * (1 - (p / DROP_LANDS) ** 2), turn: 0 };
  const hop = (p - DROP_LANDS) / (1 - DROP_LANDS);
  return { scale: 1, y: top * DROP_HOP * 4 * hop * (1 - hop), turn: 0 };
}

// 揺れて上下する幅（m）。並べ方の間隔とラベルの位置を、この幅で決めている
const MOTION_RISE = 0.15;

/**
 * 登場し終えた物の揺れ方（docs/specs/ar360-object-motion.md）。置いた高さとの差（m）・見る人から見た傾き（ラジアン）・
 * 大きさの倍率を返す。phase は、隣の物と動きをそろえないためのずれ
 */
export function restingPose(motion, seconds, phase) {
  const pose = { y: 0, tilt: 0, scale: 1 };
  if (motion === 'float') pose.y = Math.sin(seconds * 1.2 + phase) * MOTION_RISE;
  else if (motion === 'bounce') {
    // 絶対値を取ると半周で元に戻るので、ずれも半分にする
    pose.y = (Math.abs(Math.sin(seconds * 3 + phase / 2)) * 2 - 1) * MOTION_RISE;
  } else if (motion === 'sway') pose.tilt = Math.sin(seconds * 2.5 + phase) * 15 * DEG;
  else if (motion === 'pulse') pose.scale = 1 + Math.sin(seconds * Math.PI + phase) * 0.1;
  return pose;
}

// 押した物を止めた後、動いている姿に戻すのにかける秒数
const MOTION_RESUME = 0.4;

/** 止めた姿 held から、動いている姿 live へ、free（0〜1）の割合だけ寄せた姿 */
export function mixPose(held, live, free) {
  const mix = (a, b) => a * (1 - free) + b * free;
  return {
    y: mix(held.y, live.y),
    tilt: mix(held.tilt, live.tilt),
    scale: mix(held.scale, live.scale),
  };
}

/**
 * count 個のうち index 番の物の、動きのずれ（ラジアン）。1 周を count 等分して飛ばしながら割り当て、どの 2 つも
 * そろわず、隣どうし（一周に並べたときの始めと最後も）が大きくずれるようにする。
 * float だけは、揺れ方を選べるようにする前のページと見た目を変えない
 */
export function motionPhase(motion, index, count) {
  if (motion === 'float') return index * 0.8;
  // 飛ばす数は、count と公約数の無い、半周に近いもの（公約数があると、同じずれの物ができる）
  let step = Math.max(1, Math.floor(count / 2));
  while ([2, 3, 5, 7, 11].some((n) => count % n === 0 && step % n === 0)) step--;
  return ((index * step) / count) * Math.PI * 2;
}

/**
 * 画面の中央から、点 a と点 b（投影した位置）を結ぶ通り道までの、いちばん短い離れ具合。
 * カメラの後ろ（z が 1 以上）の点は画面での位置が裏返り、結んだ線が中央を通ることがあるので、離れきっているとみなす
 */
export function offTravel(a, b) {
  if (a.z >= 1 || b.z >= 1) return Infinity;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const at = length === 0 ? 0 : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / length));
  return Math.hypot(a.x + dx * at, a.y + dy * at);
}

// 続けて 2 回押したときの 2 回目が、1 回目で切り替わった画面に当たるまでの長さ（ミリ秒）
const STRAY_TAP_MS = 600;

/** 画面が切り替わった直後に届いた、切り替わる前の画面へのタップの続きか。changedAt は切り替わった時刻（まだなら null） */
export function isStrayTap(changedAt, at) {
  return changedAt !== null && at - changedAt < STRAY_TAP_MS;
}

// 離してから click が届くまでの長さの上限（ミリ秒）。これより後の click は別の操作とみなす
const CLICK_DELAY_MS = 300;

/**
 * click の、押し始めた時刻。指・マウスの click は離したときに届くので、押したまま離すのが遅れても、続けて押した分だと
 * 分かるようにする。press は最後に押した指（{ at, endedAt }。離していなければ endedAt は null）。
 * キーの click と、押した指の分からない click（読み上げの機能など）では、click の時刻にする
 */
export function pressTime(click, press) {
  const now = click.timeStamp;
  if (click.detail === 0 || press === null || press.endedAt === null) return now;
  return now - press.endedAt < CLICK_DELAY_MS ? press.at : now;
}

const GEOMETRIES = {
  torusKnot: (T) => new T.TorusKnotGeometry(0.38, 0.13, 96, 12),
  icosahedron: (T) => new T.IcosahedronGeometry(0.55, 0),
  octahedron: (T) => new T.OctahedronGeometry(0.6, 0),
  torus: (T) => new T.TorusGeometry(0.45, 0.16, 16, 48),
  dodecahedron: (T) => new T.DodecahedronGeometry(0.55, 0),
  cone: (T) => new T.ConeGeometry(0.5, 0.95, 5),
  box: (T) => new T.BoxGeometry(0.75, 0.75, 0.75),
  sphere: (T) => new T.SphereGeometry(0.5, 32, 16),
  tetrahedron: (T) => new T.TetrahedronGeometry(0.65, 0),
  heart: (T) => flatGeometry(T, 'heart', 1),
  star: (T) => flatGeometry(T, 'star', 1),
  crescent: (T) => flatGeometry(T, 'crescent', 1),
  gem: (T) => flatGeometry(T, 'gem', 1),
  coin: (T) => flatGeometry(T, 'coin', 1),
  flower: (T) => flatGeometry(T, 'flower', 1),
  arrow: (T) => flatGeometry(T, 'arrow', 1),
  fish: (T) => flatGeometry(T, 'fish', 1),
  bird: (T) => flatGeometry(T, 'bird', 1),
  balloon: (T) => balloonGeometry(T, 1.2, -0.7),
  gift: (T) => giftGeometry(T, 1, -0.5),
  christmasTree: (T) => christmasTreeGeometry(T, 1, -0.5),
  daruma: (T) => darumaGeometry(T, 1, -0.5),
  cake: (T) => cakeGeometry(T, 1, -0.5),
  treasureChest: (T) => treasureChestGeometry(T, 1, -0.5),
  snowman: (T) => snowmanGeometry(T, 1, -0.5),
  trophy: (T) => trophyGeometry(T, 1, -0.5),
  house: (T) => houseGeometry(T, 1, -0.5),
  car: (T) => carGeometry(T, 1.1, -0.25),
};

// ド・レ・ミ… の音階。オブジェクトごとに違う高さで鳴らし、どこにあるかを耳で区別できるようにする
const SCALE = [
  523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760, 2093,
];

function hexToInt(hex) {
  return Number.parseInt(hex.slice(1), 16);
}

/**
 * 指の動き（px。右・下が正）を、見回す角度（rad。右を向く・見上げるが正）にする。景色が指に付いてくるよう、
 * 指と逆へ向きを変える。fov は上下の画角（度）で、拡大しているときに景色が指より速く流れないよう、回る量も小さくする
 */
export function dragTurn(dx, dy, fov) {
  const k = 0.25 * DEG * (fov / BASE_FOV);
  return { yaw: -dx * k, pitch: dy * k };
}

/**
 * 物（場所は体験する人が原点）を画面の中央（raise の角度だけ上）に映す向き（rad）。
 * いまの向き yaw から、左右の近い方へ回る
 */
export function lookTo({ x, y, z }, yaw, raise = 0) {
  const diff = Math.atan2(x, -z) - yaw;
  const pitch = Math.atan2(y, Math.hypot(x, z)) - raise;
  return {
    yaw: yaw + Math.atan2(Math.sin(diff), Math.cos(diff)),
    pitch: Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)),
  };
}

/**
 * 説明のカードの上の、物が見える所（info-tour.md）。fov は上下の画角（rad）、top と bottom は、見える所の
 * 上の端（上の部品の下）と下の端（カードの上）が、画面の上から何割の所か。
 * 返す幅と高さは、1 m 先での、画面の中央からの長さ。raise は、その中央に映すために見下ろす角度（rad）
 */
export function openArea(fov, aspect, top, bottom) {
  const half = Math.tan(fov / 2);
  const middle = half * (1 - top - bottom);
  // 背の低い画面では空いた所が無くなる。映した物まで見えていないことにならないよう、中央のまわりは残す
  const margin = 0.1 * half;
  return {
    width: half * aspect,
    above: Math.max(half * (1 - 2 * top), middle + margin),
    below: Math.max(half * (2 * bottom - 1), margin - middle),
    raise: Math.atan(middle),
  };
}

// 真後ろからこの角度までは、手の揺れで左右が入れ替わらないよう、先に指した側を指し続ける
const KEEP_SIDE = 20 * DEG;

/**
 * 物が体の後ろにあるとき、どちらへ回るか（右は 1、左は -1）。体の前にあれば 0。kept は前のコマの答え。
 * 体の向きは、寝かせたスマホでは画面の上の端、見上げているスマホでは下の端のほう
 */
export function sideBehind(place, { up, forward }, kept) {
  const bodyX = forward.x - up.x * forward.y;
  const bodyZ = forward.z - up.z * forward.y;
  const ahead = bodyX * place.x + bodyZ * place.z;
  const right = bodyX * place.z - bodyZ * place.x;
  if (ahead >= 0) return 0;
  if (kept !== 0 && Math.abs(right) < -ahead * Math.tan(KEEP_SIDE)) return kept;
  return right < 0 ? -1 : 1;
}

/**
 * 説明の出ている物のほうを指す矢印の、画面の中での向き（rad。右が 0、上が 90 度）。見える所（openArea）にあれば null。
 * place は物の場所（体験する人が原点）、camera はカメラの右・上・前の向き（right・up・forward。長さ 1）、
 * area の left・right は、左右の端に帯があるときの、中央からそれぞれの端までの長さ。side は sideBehind の答え。画面の中の向きで返すので、スマホをどう傾けて持っていても、実際の向きを指す
 */
export function arrowTo(
  place,
  camera,
  { width, left = width, right: edge = width, above, below, raise },
  side,
) {
  const { right, up, forward } = camera;
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const x = dot(place, right);
  const y = dot(place, up);
  const front = dot(place, forward);
  if (
    front > 0 &&
    x <= edge * front &&
    x >= -left * front &&
    y <= above * front &&
    y >= -below * front
  ) {
    return null;
  }
  // 体の後ろにある物へは、頭の上や足の下を通る近道ではなく、体を回してもらう
  if (side !== 0) {
    const turn = {
      x: (up.z * forward.y - forward.z) * side,
      y: 0,
      z: (forward.x - up.x * forward.y) * side,
    };
    return Math.atan2(dot(turn, up), dot(turn, right));
  }
  // 見える所の中央は、画面の中央より raise だけ上にある
  return Math.atan2(y * Math.cos(raise) - front * Math.sin(raise), x);
}

const ARROW_INSET = 36;

/**
 * 矢印の中心を置く所（px）。見える所（左右の端 left・right、上の端 top・下の端 bottom）の中央から、矢印の向きへ進んだ端。
 * 見える所が矢印より低ければ、上下はほとんど動かさない
 */
export function arrowSpot(angle, { left, right, top, bottom }) {
  const wide = Math.max(1, (right - left) / 2 - ARROW_INSET);
  const tall = Math.max(1, (bottom - top) / 2 - ARROW_INSET);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const reach = Math.max(Math.abs(dx) / wide, Math.abs(dy) / tall);
  return { left: (left + right) / 2 + dx / reach, top: (top + bottom) / 2 - dy / reach };
}

const NEAR_FOUND = 1.6;
const APPROACH = 0.3; // 始めから近い物が、歩かないうちに見つかるのを防ぐ

/**
 * 「歩いて近づく」で、物の所まで来たか。startDist は体験を始めた所からの水平の距離（m）。
 * 歩いても体験する人の高さは変わらないので、高さは見ない（見ると、高い物は真下まで来ても見つからない）
 */
export function hasWalkedUp(object, viewer, startDist) {
  const d = Math.hypot(object.x - viewer.x, object.z - viewer.z);
  return d < NEAR_FOUND && d < startDist - APPROACH;
}

/**
 * 見つけるゲームで、押した所の物の番号（無ければ null）。exact は形に当たった物、mark は「＋」に当たった物、
 * near・nearMark は、まわりのゆとりまで見て選ぶ関数。waiting は、まだ答えていない（いま見つけられる）物か。
 * 見えている「＋」を押したら「＋」を選ぶ（後ろのはずれを答えたことにしない）。「＋」のまわりのゆとりは、
 * まだ見つけていない小さい物の押しやすさを奪わない
 */
export function aimInGame({ exact, mark, near, nearMark, waiting }) {
  if (mark !== null) return mark;
  if (exact !== null) return exact;
  const close = near();
  return close !== null && waiting(close) ? close : (nearMark() ?? close);
}

/**
 * 「歩いて近づく」で、いま見つけたことにするか。順番があるときは、順番が来てから近づいた物だけにする
 * （前の物を見つけた所が次の物のそばだと、触らないうちに次々と見つかって、順に見てもらえない）
 */
export function walkFinds({ near, wasNear, ordered, isNext }) {
  return near && (!ordered || (isNext && !wasNear));
}

/**
 * 360 度背景を読む。panoramaPreview（粗い景色。無いこともある）を先に頼み、panorama を読み終わるまで
 * それを出す（docs/specs/scene-fast-preview.md）。finished は panorama の読み込みの終わりに、読めたかを渡して呼ぶ。
 * withoutPreview は、粗い景色が無い・読めないときに呼ぶ
 */
export function loadPanorama(load, { panorama, panoramaPreview }, show, finished, withoutPreview) {
  let arrived = false;
  if (panoramaPreview) {
    load(
      panoramaPreview,
      (tex) => {
        if (arrived) tex.dispose();
        else show(tex);
      },
      withoutPreview,
    );
  } else withoutPreview();
  load(
    panorama,
    (tex) => {
      arrived = true;
      show(tex);
      finished(true);
    },
    () => finished(false),
  );
}

/**
 * 背景の球を回す角度（ラジアン）。画像の中央から右へ turn 度の所を、体験の正面に向ける（docs/specs/background-front.md）。
 * 球に貼った画像の中央は、回さなければ正面から左へ 90 度の所にある
 */
export function skyAngle(turn = 0) {
  return -Math.PI / 2 + (turn * Math.PI) / 180;
}

// 景色の切り替え（docs/specs/find-game-clear-scene.md）。暗くなる・明るくなるのにかける秒数
const SCENE_DIM_SECONDS = 0.6;
const SCENE_BRIGHTEN_SECONDS = 0.9;

/**
 * 全部見つけたときに、始めの景色（base）から変わった後の景色（clear）へ替える。show は球に貼る画像（まだ無ければ null）、
 * light は背景の明るさ（0〜1）を渡して呼ぶ。大きな画像を 2 枚とも描画のメモリに載せないよう、暗い間に替えて前の画像を
 * 手放す（dispose した画像も、もう一度貼れば three.js が載せ直す）
 */
export function createSceneChange({ show, light, instant }) {
  const ready = { base: null, clear: null };
  let shown = 'base';
  let cleared = false;
  let since = null; // 暗くなり始めてからの秒数。替えていなければ null
  function swapTo(name) {
    const before = ready[shown];
    shown = name;
    show(ready[name]);
    before?.dispose();
  }
  function begin() {
    if (instant) swapTo('clear');
    else since = 0;
  }
  return {
    /** 画像が届いた。粗い景色の後に元の画像が届いたら、粗い方を捨てる */
    arrive(name, tex) {
      const rough = ready[name];
      ready[name] = tex;
      if (shown === name) show(tex);
      else if (name === 'clear' && cleared && since === null) begin();
      rough?.dispose();
    },
    /** 全部見つけた。画像がまだなら、届いたときに替える */
    clear() {
      cleared = true;
      if (ready.clear) begin();
    },
    /** 始めの景色に戻す（もう一度遊ぶ） */
    reset() {
      cleared = false;
      since = null;
      if (shown === 'clear') swapTo('base');
      light(1);
    },
    update(dt) {
      if (since === null) return;
      since += dt;
      if (since < SCENE_DIM_SECONDS) {
        light(1 - since / SCENE_DIM_SECONDS);
        return;
      }
      if (shown === 'base') swapTo('clear');
      const brightness = Math.min(1, (since - SCENE_DIM_SECONDS) / SCENE_BRIGHTEN_SECONDS);
      light(brightness);
      if (brightness === 1) since = null;
    },
  };
}

/** 3D を準備できないとき、LP の開始ボタンの下に理由を出す（docs/specs/ar360-unsupported-device.md） */
function showUnsupported(button) {
  const guide = document.createElement('p');
  guide.className = 'lp-unsupported';
  guide.setAttribute('role', 'alert');
  guide.textContent =
    '3D を表示できないため、この AR は体験できません。開き直すか、別のブラウザ・端末で開いてください';
  button.after(guide);
}

/**
 * 押している間だけ動くキー（names。小文字）を覚える Set を返す。paused() が true の間に押し始めたキーは数えない。
 * 離したこと（keyup）が届かないときに動き続けないよう、忘れる場合がある（docs/specs/ar-keyboard.md）
 */
export function trackHeldKeys(target, names, paused) {
  const held = new Set();
  target.addEventListener('keydown', (e) => {
    // macOS は ⌘ を押している間、ほかのキーを離しても keyup を送らない
    if (e.metaKey) held.clear();
    // ブラウザの操作（Ctrl + S など）は邪魔しない
    if (e.ctrlKey || e.altKey || e.metaKey || paused()) return;
    const key = e.key.toLowerCase();
    // 押し続けの知らせで足すと、忘れた後・数えなかった後に、押し直していないのに動き出す
    if (names.includes(key) && !e.repeat) held.add(key);
  });
  target.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
  // 押したままほかの窓に移ると keyup が届かない
  target.addEventListener('blur', () => held.clear());
  return held;
}

const photoOpen = () => document.body.classList.contains('photo-open');

/**
 * クリアのカードのコードをコピーできるようにする（docs/specs/find-game-clear-code.md）。前の案内を消す関数を返す。
 * 案内が出るとカードの中身が伸びるので、resized で収め直してもらう
 */
export function startDoneCode(resized) {
  const code = document.getElementById('doneCode');
  if (!code) return () => undefined;
  const note = document.getElementById('doneCopied');
  document.getElementById('doneCopy').addEventListener('click', async () => {
    note.textContent = '';
    if (await copyText(code.textContent)) {
      note.textContent = 'コピーしました';
    } else {
      window.getSelection().selectAllChildren(code);
      note.textContent = 'コピーできませんでした。コードを長押ししてコピーしてください';
    }
    resized();
    note.scrollIntoView({ block: 'nearest' });
  });
  return () => {
    note.textContent = '';
  };
}

/**
 * クリアのカードから友だちに送れるようにする（docs/specs/find-game-clear-share.md）。前の案内を消す関数を返す。
 * 案内が出るとカードの中身が伸びるので、resized で収め直してもらう
 */
export function startDoneShare(resized) {
  const button = document.getElementById('doneShare');
  if (!button) return () => undefined;
  const note = document.getElementById('doneShared');
  shareOnClick(button, note, resized);
  return () => {
    note.textContent = '';
  };
}

/**
 * クリアのカードの案内（コードのコピー・共有）をまとめて使えるようにし、両方を消す関数を返す。
 * クリップボードの中身は 1 つなので、一方を押したら、もう一方の「コピーしました」を消す
 */
export function startDoneNotes(resized) {
  const clearCopyNote = startDoneCode(resized);
  const clearShareNote = startDoneShare(resized);
  const clearOnClick = (id, clearNote) =>
    document.getElementById(id)?.addEventListener('click', () => {
      clearNote();
      resized();
    });
  clearOnClick('doneCopy', clearShareNote);
  clearOnClick('doneShare', clearCopyNote);
  return () => {
    clearCopyNote();
    clearShareNote();
  };
}

/**
 * 押した物をチャットの画面のプレビューへ知らせる（docs/specs/chat-point-object.md）。
 * プレビューの側がこのページの window で待つので、公開したページや埋め込み先へは何も届かない
 */
function tellTouch(index) {
  window.dispatchEvent(new CustomEvent('ar-touch-object', { detail: index }));
}

export function startAr360(THREE, config) {
  const $ = (id) => document.getElementById(id);
  // 体験中の画面の部品は設定で出さないことがあるため、無い部品への操作は何もしない
  const on = (id, type, fn) => $(id)?.addEventListener(type, fn);
  const note = $('note');
  const features = config.features;
  // 端末の「視差効果を減らす」。オブジェクトの揺れと周囲の演出の動きを止める
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // はずれがある見つけるゲームでは、ラベルを読もうと見ただけで答えたことにならないよう、押した物だけを答えにする
  const isDecoy = (spec) => features.findGame && spec.decoy === true;
  const tapOnly = config.objects.some(isDecoy);
  const total = config.objects.filter((spec) => !isDecoy(spec)).length;
  // 編集画面では、はずれと順番の両方を選んだ（確定できない）設定も映す。順番は付けない
  const ordered = features.findGame && features.findOrder === true && !tapOnly;
  const hidden = features.findGame && features.hideNames === true;
  const picksUp = !features.findGame && features.pickUp === true;
  // チャット画面の編集画面のプレビュー（{ mode: 'lp' | 'scene', view, selected }）。書き出したページには無い
  const editor = config.editor ?? null;
  // 3D の準備に失敗して体験を始められない端末でも、共有と、スマホで開くための QR コードは使えるようにする（準備より前に呼ぶ）
  if (!editor) {
    coverHud();
    revealOnScroll();
    startLpShare();
    void startOpenOnPhone();
  }
  startLpCompare();
  startLpCountdown();
  // 編集画面へ、選んだ部品・動かしたオブジェクト・見ていた向きを知らせる
  function tellEditor(message) {
    // srcdoc のプレビューは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
    window.parent.postMessage(
      { source: 'ar360-editor', revision: config.editor.revision, ...message },
      window.origin,
    );
  }
  /** LP の後ろに敷く景色に、元の画像を使う。粗い景色があれば HTML に敷いてある */
  function showLpPanorama() {
    const lpPano = $('lpPano');
    // LP の編集画面で、前に描いた絵を見せているときは替えない
    if (lpPano && !lpPano.classList.contains('lp-pano-still'))
      lpPano.style.backgroundImage = `url("${config.panorama}")`;
  }
  // ---------- 3D の基本 ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true });
  } catch (err) {
    // 3D（WebGL）を使えない端末では例外になる。受け取らないと、開始ボタンが押せないまま何も出ない
    console.error(err);
    showUnsupported($('go'));
    if (!config.panoramaPreview) showLpPanorama();
    return;
  }
  if (!editor) createContextGuard().watch($('gl'));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.1, 100);
  camera.rotation.order = 'YXZ';
  const world = new THREE.Group(); // 「正面リセット」でこのグループを回す
  scene.add(world);

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x2a3a5a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 6, 2);
  scene.add(sun);

  // ---------- 360度画像の背景（球体の内側に貼る） ----------
  const skyGeo = new THREE.SphereGeometry(50, 64, 32);
  skyGeo.scale(-1, 1, 1); // 内側から見ても画像が鏡写しにならないように裏返す
  const NO_PANORAMA = 0x0e1830; // 画像を読み込み終わるまでの暗い背景
  const skyMat = new THREE.MeshBasicMaterial({ color: NO_PANORAMA });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.visible = false;
  world.add(sky);
  const skyView = {
    show(tex) {
      if (tex) {
        tex.colorSpace = THREE.SRGBColorSpace;
        // 真上・真下では画像の横だけが極端に縮むので、既定のままだと粗い縮小画像が使われ、放射状ににじむ
        tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        sky.rotation.y = skyAngle(tex.userData.turn);
      }
      skyMat.map = tex;
      skyMat.color.set(tex ? 0xffffff : NO_PANORAMA);
      skyMat.needsUpdate = true;
    },
    light(brightness) {
      skyMat.color.set(skyMat.map ? 0xffffff : NO_PANORAMA).multiplyScalar(brightness);
    },
    instant: reduceMotion,
  };
  const sceneChange = createSceneChange(skyView);
  let loadGuide = '景色を読み込んでいます…';
  function loaded(text) {
    loadGuide = text;
    // 開始画面（LP）を見ている間は、体験の案内を読み上げさせない
    // 撮影の失敗の文は、出し終わるときに案内へ戻るので、途中で消さない
    if (guiding && note.textContent !== PHOTO_FAILED) showGuide();
  }
  const textures = new THREE.TextureLoader();
  const loadTexture = (url, done, failed) => textures.load(url, done, undefined, failed);
  // 全部見つけたときの景色は、始めの景色と開始を遅らせないよう、両方が済んでから読む
  const waiting = new Set(['base', 'start']);
  function loadNextScenes(finished) {
    if (!waiting.delete(finished) || waiting.size > 0) return;
    sceneTour?.prepare();
    if (!config.clearPanorama) return;
    loadPanorama(
      loadTexture,
      { panorama: config.clearPanorama, panoramaPreview: config.clearPanoramaPreview },
      (tex) => sceneChange.arrive('clear', tex),
      (ok) => {
        if (!ok) console.error(new Error(`${config.clearPanorama} を読み込めませんでした`));
      },
      () => {},
    );
  }
  let baseSettled = false;
  function settleBase(ok) {
    baseSettled = true;
    if (tourGuide) tourGuide.settleBase(ok);
    else loaded(ok ? '' : '360度画像を読み込めませんでした。');
    loadNextScenes('base');
  }

  // ---------- 景色めぐり（docs/specs/scene-tour.md） ----------
  const tourGuide = config.tour ? createTourGuide(loaded) : null;
  const sceneTour = config.tour
    ? createSceneTour({
        ...skyView,
        count: config.tour.length,
        show(tex, i, fine) {
          skyView.show(tex);
          tourGuide.show(i, fine);
        },
        load(i, kind, done, failed) {
          const files = i === 0 ? config : config.tour[i];
          const file = kind === 'rough' ? files.panoramaPreview : files.panorama;
          const first = i === 0 && !baseSettled;
          const settle = (ok, next) => {
            next();
            if (first && kind === 'fine') settleBase(ok);
            // 見えていない間に読み直せた。戻ったときに、読めなかった文を出さない
            else if (i === 0 && kind === 'fine' && ok) tourGuide.settleBase(true);
            if (first && kind === 'rough' && !ok) showLpPanorama();
          };
          if (!file) {
            queueMicrotask(() => settle(false, failed));
            return;
          }
          loadTexture(
            file,
            (tex) => {
              if (i === 0) tex.userData.turn = config.background.turn;
              settle(true, () => done(tex));
            },
            (err) => {
              console.error(err);
              settle(false, failed);
            },
          );
        },
        tell(i, noPicture, auto) {
          // だれも触っていない間の切り替えは、読み上げない（20 秒ごとに声が割り込む）
          $('sceneName').setAttribute('aria-live', auto ? 'off' : 'polite');
          const [name, count] = $('sceneName').children;
          name.textContent = config.tour[i].name;
          count.textContent = `${i + 1} / ${config.tour.length}`;
          tourGuide.choose(i, noPicture);
        },
        lost: tourGuide.lost,
      })
    : null;
  on('scenePrev', 'click', () => sceneTour.go(-1));
  on('sceneNext', 'click', () => sceneTour.go(1));

  if (sceneTour) sceneTour.begin();
  else {
    loadPanorama(
      loadTexture,
      config,
      (tex) => {
        // 選んだ正面の向きは始めの景色だけのもので、全部見つけたときの景色は画像の中央を正面にする
        tex.userData.turn = config.background.turn;
        sceneChange.arrive('base', tex);
      },
      settleBase,
      showLpPanorama,
    );
  }

  // ---------- 開始画面の後ろの景色（docs/specs/lp-turning-scenery.md） ----------
  // 置いた物は体験が始まってから見せるので、背景の球だけを別のシーンに置く
  const lpScene = new THREE.Scene();
  const lpSky = new THREE.Mesh(skyGeo, skyMat);
  lpScene.add(lpSky);
  let stopScenery = () => {};
  function showScenery(turning) {
    resize();
    stopScenery = startLpScenery({
      canvas: $('gl'),
      // 編集画面では、粗い景色を挟まずに元の画像を待つ（直すたびに粗い景色へ戻ってちらつくため）
      image: () => (editor && !baseSettled ? null : skyMat.map),
      draw(angle) {
        lpSky.rotation.y = sky.rotation.y;
        camera.rotation.set(0, -angle, 0);
        renderer.render(lpScene, camera);
        if (editor) keepStill($('gl'), $('lpPano'));
      },
      turning,
    });
  }

  let camOk = false;
  function setBg(m) {
    document.body.classList.toggle('pano', m === 'pano');
    sky.visible = m === 'pano';
    // 押すと替わる先を名前にする。絵は CSS が body.pano で替える
    const view = $('mCam')?.querySelector('span');
    if (view) view.textContent = m === 'pano' ? 'カメラ' : '360度';
    // カメラの映像の上で画角を変えると、オブジェクトが実際の景色とずれるので拡大を戻す（R29）
    if (m === 'cam') setFov(BASE_FOV);
    const video = $('cam');
    if (camOk) {
      if (m === 'pano') video.pause();
      else video.play().catch(() => {});
    }
  }
  on('mCam', 'click', () => {
    if (sky.visible) {
      void chooseCamera();
      return;
    }
    wantsCam = false;
    setBg('pano');
  });

  // ---------- 拡大（R29） ----------
  // 編集画面とは見ている向きだけを受け渡すので、編集画面のプレビューでは拡大しない
  const canZoom = () => !editor && sky.visible;
  function setFov(fov) {
    camera.fov = Math.min(BASE_FOV, Math.max(MIN_FOV, fov));
    camera.updateProjectionMatrix();
    rebaseDrag();
  }
  /** 利用者の操作での拡大。写真を撮ってからプレビューを閉じるまでは変えない（ブラウザの拡大は、呼ぶ側がいつもどおり止める） */
  function zoomTo(fov) {
    if (!photoBusy) setFov(fov);
  }
  // ドラッグの向きは起点からの距離に回る量の割合を掛けて決めるので、ドラッグの途中で割合（拡大）や向き（キー）が
  // 変わったら、いまの指の位置と向きを起点にし直す（し直さないと、次に指を動かしたときに向きが跳ぶ）。
  // 押した所（x, y）は、離したときにタップかドラッグかを見分けるのに使うので変えない
  function rebaseDrag() {
    const p = down && down.item === null ? pointers.get(down.id) : undefined;
    if (p) Object.assign(down, { ax: p.x, ay: p.y, yaw, pitch });
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sizeTape();
  }
  window.addEventListener('resize', resize);

  // ---------- オブジェクト配置（位置はサーバーが配置の型から決めて placements に入れる） ----------
  const items = [];

  function makeLabel(text) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(251,247,239,0.92)';
    const r = 40;
    g.beginPath();
    g.moveTo(r, 8);
    g.lineTo(256 - r, 8);
    g.arc(256 - r, 48, 40, -Math.PI / 2, Math.PI / 2);
    g.lineTo(r, 88);
    g.arc(r, 48, 40, Math.PI / 2, Math.PI * 1.5);
    g.fill();
    g.fillStyle = '#14213D';
    g.font = '700 40px "Zen Kaku Gothic New", "Hiragino Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 50, 230);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(
      // 画像の透明な余白は奥行きにも書かない（後ろの粒が、ラベルの縁の外で四角く切れて見える）
      new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.01 }),
    );
    s.scale.set(1.3, 0.49, 1);
    return s;
  }

  // 視差効果を減らす設定と編集画面（物を選んで動かす）では、最初から全部出す
  // 登場のしかたは、この項目より前に作った設定には無い
  const entrance = features.entrance ?? 'pop';
  const enterStarts =
    reduceMotion || editor || entrance === 'none'
      ? null
      : entranceStarts(config.placements, entranceSeconds(entrance));
  const restEmissive = (glow) => (glow ? GLOW_EMISSIVE : 0.15);
  const firstChime = (i) => 1.5 + i * 0.35;

  function buildObjects() {
    config.objects.forEach((spec, i) => {
      const place = config.placements[i];
      const deg = place.azimuth;
      const rad = deg * DEG;
      const holder = new THREE.Group();
      holder.position.set(
        Math.sin(rad) * place.distance,
        place.height,
        -Math.cos(rad) * place.distance,
      );
      faceViewer(spec.shape, holder);
      const color = hexToInt(spec.color);
      const glow = spec.glow === true;
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.1,
        emissive: color,
        emissiveIntensity: restEmissive(glow),
      });
      const mesh = new THREE.Mesh(GEOMETRIES[spec.shape](THREE), mat);
      addAccents(THREE, mesh, spec.color);
      // 大きさは形だけに掛け、ラベルは読める大きさのまま形の上に置く（見つけたときの弾みは mesh の scale を使う）
      const body = new THREE.Group();
      body.scale.setScalar(place.scale);
      // この項目より前に作った設定には無い
      const motion = spec.motion ?? 'float';
      // 向き（度）。自転するときはこの向きから回る
      const turn = spec.rotation ?? { x: 0, y: 0, z: 0 };
      body.rotation.set(turn.x * DEG, turn.y * DEG, turn.z * DEG);
      body.add(mesh);
      holder.add(body);
      // 光の輪は形と一緒に揺れるが、自転・見つけたときの弾みでは回らない・伸びない（body の外に置く）
      const halo = glow ? glowHalo(THREE, spec.color, place.scale) : null;
      if (halo) holder.add(halo);
      const labelY = 0.5 + 0.5 * place.scale;
      const labelText = ordered ? orderedLabel(spec.label, i) : spec.label;
      const coveredText = coveredLabel(labelText, i, { hidden, ordered });
      const label = coveredText ? makeLabel(coveredText) : null;
      if (label) {
        label.position.y = labelY;
        holder.add(label);
      }
      world.add(holder);
      mesh.userData.index = i;
      items.push({
        deg,
        editAzimuth: deg,
        baseY: place.height,
        color,
        holder,
        mesh,
        shape: spec.shape,
        mat,
        body,
        decoy: isDecoy(spec),
        missed: false, // はずれを押した後か
        missT: null, // 首を振り始めてからの秒。振っていなければ null
        halo,
        label,
        labelText,
        coveredText,
        labelY,
        phase: motionPhase(motion, i, config.objects.length),
        motion: reduceMotion ? 'still' : motion,
        pose: null, // いま見えている揺れの姿
        held: null, // 押して止めたときの姿
        free: 1, // 止めた姿から動いている姿へ戻った割合
        lift: 0,
        turn: body.quaternion.clone(),
        rotates: spec.spin !== false,
        // 度/秒。視差効果を減らす設定では回さず、編集画面では位置をドラッグで決められるよう始めの位置に止める
        orbitSpeed: spec.orbit && !reduceMotion && !editor ? 360 / ORBIT_SECONDS[spec.orbit] : 0,
        enterAt: enterStarts ? enterStarts[i] : null, // 登場の始まる時刻。登場し終えたら null
        enterY: 0,
        enterTurn: 0,
        startDeg: deg,
        startTurn: holder.rotation.y,
        distance: place.distance,
        size: place.scale,
        spin: 0,
        bounce: 0,
        found: false,
        startDist: place.distance,
        near: false, // 前のコマで、歩いて近づいた所にいたか
        freq: SCALE[i % SCALE.length],
        nextChime: firstChime(i),
        panner: null,
        grab: null, // 手に取っている・戻っている途中の姿（pick-up.js）
        explained: null, // 押すと出る説明の相手（part-info.js の part）
      });
      addInfo(items[i], i);
    });
  }

  // ---------- 物をつなぐ線（docs/specs/ar360-link-line.md） ----------
  let linkLine = null;
  function buildLinkLine() {
    if (!features.linkLine) return;
    linkLine = createLinkLine(THREE, world, {
      order: linkOrder(config.objects, features.findGame),
      place: (i) => {
        const { holder, baseY, size } = items[i];
        return { x: holder.position.x, y: baseY, z: holder.position.z, size };
      },
      color: (i) => items[i].color,
      // 編集画面では見つけられないので、始めから全部つなぐ
      ready: (i) => items[i].enterAt === null && (!features.findGame || editor || items[i].found),
      still: reduceMotion || Boolean(editor),
    });
  }

  // ---------- 手に取って見る（docs/specs/ar360-pick-up.md） ----------
  const hand = createHand(THREE, { camera, fov: BASE_FOV, instant: reduceMotion });
  let handChangedAt = null; // 手に取った・戻した時刻
  function changeHand(change) {
    change();
    handChangedAt = performance.now();
    // 撮影の失敗の文は、出し終わるときに案内へ戻るので、途中で消さない
    if (note.textContent !== PHOTO_FAILED) showGuide();
  }
  const pickUp = (o) => changeHand(() => hand.take(o));
  const putBack = () => changeHand(() => hand.putBack());

  // ---------- 押すと出る説明（docs/specs/ar360-tap-info.md） ----------
  // 見つけるゲームでは、見つけたとき・はずれを押したときに出す（docs/specs/find-game-info.md）
  const explains = config.objects.some((spec) => spec.info);
  // 最後に押した指 { id, at, endedAt }。どの部品より先に見るため capture で受ける
  let press = null;
  window.addEventListener(
    'pointerdown',
    (e) => {
      press = { id: e.pointerId, at: e.timeStamp, endedAt: null };
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (press?.id === e.pointerId) press.endedAt = e.timeStamp;
    },
    true,
  );
  const infos = createPartInfo(THREE, {
    camera,
    anchor: world,
    dock: document.querySelector('.hud-bottom'),
    viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    reduceMotion,
    // 編集画面では、押すのは物を選ぶため
    showHint: !editor,
    // 印は写真に写さず、手に取った物にも重ねない。クリアのカードの間は押しても説明を出さないので隠す
    isShown: () => !photoWanted && !hand.item && !doneOpen(),
    hintsBehind: true,
    // 見つけるゲームでは、まだ見つけていない物の説明を読ませない
    steps: !features.findGame,
    onStep: ({ index }) => startTour(items[index]),
    pointAt: (part, cardTop) => pointArrow(part && items[part.index], cardTop),
    // 写真の「閉じる」を続けて押した 2 回目が、裏のカードのボタンに当たる
    isStray: (click) => isStrayTap(photoClosedAt, pressTime(click, press)),
  });

  // 「前へ」「次へ」で開いた物のほうへ回る（docs/specs/info-tour.md）。回すのはドラッグで見回しているときだけ
  const TOUR_SECONDS = 0.8;
  const TOUR_NEAR = 0.8;
  let tour = null; // 回っている・追っている途中の { o, from, yaw, t }
  let greeting = null; // 見える所に入ったら弾ませる物
  const tourAt = new THREE.Vector3();
  const hudTop = document.querySelector('.hud-top');
  const headBottom = () => Math.max(0, hudTop?.getBoundingClientRect().bottom ?? 0);
  function areaAbove(cardTop) {
    const top = headBottom() / window.innerHeight;
    return openArea(camera.fov * DEG, camera.aspect, top, cardTop / window.innerHeight);
  }
  // スマホの横向きでは、操作の帯が左右の端に立つ。矢印を重ねず、帯の裏にある物を見えていることにもしない
  const docks = [...document.querySelectorAll('.dock')];
  function sideEdges() {
    let left = 0;
    let right = window.innerWidth;
    for (const dock of docks) {
      const { position, visibility } = getComputedStyle(dock);
      if (position !== 'fixed' || visibility === 'hidden') continue;
      const at = dock.getBoundingClientRect();
      if (at.left < window.innerWidth / 2) left = Math.max(left, at.right);
      else right = Math.min(right, at.left);
    }
    return { left, right };
  }
  // 揺れている分は見ない（追っている間、景色まで揺れるため）
  function placeOf(o) {
    o.holder.getWorldPosition(tourAt);
    tourAt.y = o.baseY;
    return tourAt;
  }
  const arrow = document.createElement('div');
  arrow.className = 'part-info-arrow';
  arrow.hidden = true;
  arrow.setAttribute('aria-hidden', 'true');
  arrow.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12h12M13 7l5 5-5 5"/></svg>';
  document.body.append(arrow);
  let pointed = { o: null, side: 0 };
  /**
   * 説明の出ている物・ヒントで知らせる物 o（無ければ null）が見える所に無ければ、そちらを指す矢印を出す。
   * cardTop は見える所の下の端（px）。見える所にあれば true を返す
   */
  function pointArrow(o, cardTop) {
    const axis = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion);
    const pose = { right: axis(1, 0, 0), up: axis(0, 1, 0), forward: axis(0, 0, -1) };
    if (o !== pointed.o) pointed = { o, side: 0 };
    let angle = null;
    const { left, right } = o ? sideEdges() : { left: 0, right: 0 };
    if (o) {
      const place = placeOf(o).sub(camera.position);
      pointed.side = sideBehind(place, pose, pointed.side);
      const open = areaAbove(cardTop);
      const middle = window.innerWidth / 2;
      const area = {
        ...open,
        left: open.width * (1 - left / middle),
        right: open.width * (right / middle - 1),
      };
      angle = arrowTo(place, pose, area, pointed.side);
    }
    if (o && angle === null && greeting === o) {
      greeting = null;
      knock(o);
    }
    // 景色のほうが物へ回っている間は、向きを案内しない
    arrow.hidden = angle === null || tour !== null;
    if (arrow.hidden) return o !== null && angle === null;
    const spot = arrowSpot(angle, { left, right, top: headBottom(), bottom: cardTop });
    arrow.style.left = `${spot.left}px`;
    arrow.style.top = `${spot.top}px`;
    arrow.style.transform = `rotate(${-angle}rad)`;
    return false;
  }
  function startTour(o) {
    stopFling();
    greeting = o;
    // なぞっている途中なら、その指で見回しを続ける。撮ってから写真が出るまでの間も回さない
    tour = mode === 'drag' && !down && !photoBusy ? { o, from: { yaw, pitch }, yaw, t: 0 } : null;
  }
  function updateTour(dt) {
    if (!tour) return;
    if (!infos.isOpen()) {
      tour = null;
      return;
    }
    const { o, from } = tour;
    const { raise } = areaAbove(infos.cardTop());
    const place = placeOf(o).sub(camera.position);
    const to = lookTo(place, tour.yaw, raise);
    tour.yaw = to.yaw;
    tour.t = reduceMotion ? 1 : Math.min(1, tour.t + dt / TOUR_SECONDS);
    const k = tour.t * tour.t * (3 - 2 * tour.t);
    yaw = from.yaw + (to.yaw - from.yaw) * k;
    pitch = from.pitch + (to.pitch - from.pitch) * k;
    // 歩いて物のすぐそばまで来たら追わない（通り過ぎるたびに、景色が後ろへ反転するため）
    const beside = Math.hypot(place.x, place.z) < TOUR_NEAR;
    if (tour.t === 1 && (!o.orbitSpeed || beside)) tour = null;
  }
  /** 押したときと同じように、回って弾ませる */
  function knock(o) {
    o.spin = 10;
    o.bounce = 1;
  }
  function addInfo(o, i) {
    const spec = config.objects[i];
    if (!explains || !spec.info) return;
    o.explained = {
      index: i,
      spec,
      place: { holder: o.holder, body: o.body, height: 0 },
      get arrived() {
        return o.enterAt === null;
      },
      get settled() {
        // 見つけるゲームでは、答え終えるまで印を付けない（説明のある物の場所が分かってしまう）
        return this.arrived && (!features.findGame || o.found || o.missed === true);
      },
    };
    infos.add(o.explained, true);
  }

  // ---------- 向きの制御 ----------
  let mode = 'none'; // "sensor" | "drag"
  let sensorLive = false;
  // センサー・カメラを使えないときの案内（R14）。使えるようになった方だけを消す
  let cameraGuide = '';
  let sensorGuide = '';
  let orderGuide = ''; // まだ順番の来ていない物を押したときの案内
  let hintGuide = ''; // しばらく見つからないときのヒント
  // 押したことへの答えなので、出している間はほかの案内と並べない
  const guideText = () => {
    if (orderGuide) return orderGuide;
    // 矢印と一緒に読む文なので、ほかの案内（いつも出ている「ドラッグで見回せます」）と並べない
    if (hintGuide && !cameraGuide) return hintGuide;
    // 手に取っている間はなぞっても見回さないので、「ドラッグで見回せます」の代わりに出す
    const drag = hand.item ? handGuide(hand.item.labelText) : sensorGuide;
    return [loadGuide, cameraGuide, drag].filter((text) => text !== '').join(' ');
  };
  let guiding = false;
  function showGuide() {
    guiding = true;
    note.textContent = guideText();
  }
  const lookHint = createLookHint($('lookHint'), [
    'スマホをぐるっと動かして、',
    features.findGame ? 'まわりの物を探しましょう' : 'まわりを見てみましょう',
  ]);
  let needsAutoReset = true;
  const targetQ = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // 端末を立てた姿勢への補正
  const zee = new THREE.Vector3(0, 0, 1);
  let yaw = 0;
  let pitch = 0;

  function screenAngle() {
    const a = screen.orientation?.angle || window.orientation || 0;
    return a * DEG;
  }

  function onOrientation(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    euler.set(e.beta * DEG, e.alpha * DEG, -e.gamma * DEG, 'YXZ');
    targetQ.setFromEuler(euler);
    targetQ.multiply(q1);
    targetQ.multiply(q0.setFromAxisAngle(zee, -screenAngle()));
    if (!sensorLive) {
      sensorLive = true;
      mode = 'sensor';
      camera.quaternion.copy(targetQ);
      sensorGuide = '';
      showGuide();
      lookHint.show();
    }
  }

  const fwd = new THREE.Vector3();
  function cameraYaw() {
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    return Math.atan2(fwd.x, -fwd.z);
  }

  const walkTarget = new THREE.Vector3();
  function resetFront() {
    stopFling();
    tour = null;
    if (mode === 'drag') {
      yaw = 0;
      pitch = 0;
      world.rotation.y = 0;
      // 選んだ物へ回っている途中だと、次のコマで回る途中の向きに戻る
      turn = null;
      if (editor) tellView();
    } else {
      world.rotation.y = -cameraYaw();
    }
    walkTarget.set(0, 0, 0);
    camera.position.set(0, 0, 0);
  }

  // ---------- 歩いて近づく（歩数を数えて、向いている方へ進む） ----------
  const STEP_LEN = 0.6;
  const MAX_DIST = Math.max(...config.placements.map((p) => p.distance)) + 4;
  function stepForward(len) {
    // 開く前から押していたキーと、手に持った端末の歩数の分も止める
    if (foundList.isOpen()) return;
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) return; // 真上・真下を向いているときは進まない
    fwd.normalize();
    walkTarget.addScaledVector(fwd, len);
    if (walkTarget.length() > MAX_DIST) walkTarget.setLength(MAX_DIST);
  }

  // 加速度の大きさの山を1歩として数える
  let accSmooth = 9.8;
  let stepHigh = false;
  let lastStep = 0;
  function onMotion(e) {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    const m = Math.hypot(a.x, a.y, a.z);
    accSmooth += (m - accSmooth) * 0.25;
    const now = performance.now();
    if (!stepHigh && accSmooth > 11.0) stepHigh = true;
    else if (stepHigh && accSmooth < 9.9) {
      stepHigh = false;
      if (now - lastStep > 280) {
        lastStep = now;
        stepForward(STEP_LEN);
      }
    }
  }

  const MOVE_KEYS = { w: 1, arrowup: 1, s: -1, arrowdown: -1 };
  // 編集画面では歩かない（W・E・R は 3D ビューの道具の切り替えで、カメラが原点から離れるとドラッグの向きがずれる）
  const heldMove =
    features.walking && !editor
      ? trackHeldKeys(window, Object.keys(MOVE_KEYS), photoOpen)
      : new Set();
  function updateWalk(dt) {
    // 写真を撮ってからプレビューを閉じるまでは進まない（押したままのキーで、裏の景色が動き続けるため）
    if (features.walking && !photoBusy) {
      // W と ↑ を一緒に押しても、速さは変えない
      const ways = new Set([...heldMove].map((key) => MOVE_KEYS[key]));
      if (ways.size === 1) stepForward([...ways][0] * 2.5 * dt);
    }
    camera.position.lerp(walkTarget, 1 - 0.02 ** dt); // 1歩ぶんをなめらかに進む
    // 360度画像は遠くの景色なので、いつも自分を中心にする
    world.worldToLocal(sky.position.copy(camera.position));
  }
  on('reset', 'click', resetFront);

  // ---------- 撮影（R26） ----------
  // 写真は描画ループの中で、描画の直後に作る（描画し終えた後の WebGL のキャンバスは中身が消えていることがあるため）
  const photoView = $('photoView');
  const photoRow = photoView?.querySelector('.row');
  const holdPhotoButtons =
    photoRow &&
    bindPhotoButtons(photoRow, () => {
      // タイマーの間に別の所（チャット画面の入力欄など）へ移っていたら、フォーカスを奪わない
      if (document.hasFocus()) $('photoSave').focus();
    });
  let photoWanted = false;
  // 撮り始めてから（タイマーは数え終わってから）、プレビューを閉じるまで（その間に押しても 1 枚だけにする）
  let photoBusy = false;
  let photo = null; // { blob, url, name }
  function shoot() {
    // 残すと、写真のプレビューが一覧の後ろに隠れる
    foundList.close();
    photoBusy = true;
    photoWanted = true;
    holdView();
  }
  /** 写真のプレビュー・一覧の裏で景色を動かし続けないよう、始まっている動きをすべて打ち切る（決定 231） */
  function holdView() {
    // 押したままのドラッグ・ピンチも打ち切る（続けて動かした分や、離したときの慣性・タップで裏が動くため）
    stopFling();
    stopTurn();
    tour = null;
    down = null;
    pinch = null;
    // 歩いた分の残りも、裏でなめらかに進めない
    walkTarget.copy(camera.position);
  }
  // クリアのカードの「記念写真を撮る」（docs/specs/find-game-clear-photo.md）で撮り始めたか。
  // 撮り終わる・止める・失敗するのどれでも、案内を読み直せるようカードへ戻す
  let backToDone = false;
  /**
   * 撮影のボタンへフォーカスを戻す。カードが開いている間は操作の帯をしまっていて受け取れないので、カードの「閉じる」に
   * 移す（どこにも移さないと、キーボードや読み上げソフトで操作している人が、いる場所を見失う）
   */
  function focusShutter() {
    const card = '#done.card:not([hidden]) .btn-close, .part-info:not([hidden]) .btn-close';
    const shown = getComputedStyle($('photo')).visibility !== 'hidden';
    (shown ? $('photo') : document.querySelector(card))?.focus({ preventScroll: true });
  }
  let photoEndedAt = null; // 撮影を終えた（プレビューを閉じた・止めた・失敗した）時刻
  function endPhoto() {
    photoEndedAt = performance.now();
    // 数えている間にカードが開いていたら、止めた・失敗したときに帯がしまわれ、押していたボタンが消える
    if (document.activeElement === $('photo')) focusShutter();
    // 帯がしまわれた分、カードを広げ直す
    if (doneActions) fitDoneCard();
    if (!backToDone) return;
    backToDone = false;
    // 数えている間に、見つけた物の説明を開いていることがある
    // iOS 16.3 以前では、前に開いたときの part-info.js（hide が無い）が残っていることがある（ar-page-file-versions.md）
    // （close は、開いた直後だけ閉じないことがある）
    (infos.hide ?? infos.close)();
    openDoneCard();
  }
  let countAndShoot = null;
  let photoQr = null; // 写真に入れる QR コードのマス。届く前・作れないときは入れずに撮る
  if ($('photo') && config.ui.photoQr) {
    void loadPhotoQr().then((modules) => {
      photoQr = modules;
    });
  }
  if ($('photo')) {
    countAndShoot = bindPhotoTimer({
      shutter: $('photo'),
      choice: $('photoTimer'),
      count: $('photoCount'),
      isBusy: () => photoBusy,
      shoot,
      onCancel: endPhoto,
    });
  }

  function photoName(date) {
    const pad = (n) => String(n).padStart(2, '0');
    const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    return `ar-photo-${day}-${time}.jpg`;
  }

  const PHOTO_FAILED = '撮影できませんでした。';
  function photoFailed(err) {
    console.error(err);
    photoBusy = false;
    // 失敗の文は少しだけ出し、元の案内（カメラ・センサーを使えないなど。R14）に戻す（決定 158）
    const before = note.textContent === PHOTO_FAILED ? '' : note.textContent;
    // 失敗の文を出している間にカメラが使えるようになることがあるので、案内は戻すときに作り直す
    const wasGuide = before === guideText();
    note.textContent = PHOTO_FAILED;
    setTimeout(() => {
      if (note.textContent === PHOTO_FAILED) note.textContent = wasGuide ? guideText() : before;
    }, 4000);
    endPhoto();
  }

  // プレビューの間は、裏の体験中の画面の部品を押せず、キーボードでも選べないようにする（決定 160）
  function setPhotoOpen(open) {
    photoView.hidden = !open;
    // 幕は半透明なので、裏の部品を隠さないとプレビューのボタンと重なって見える
    document.body.classList.toggle('photo-open', open);
    for (const hud of document.querySelectorAll('.hud, #done.card')) hud.inert = open;
  }

  function takePhoto() {
    try {
      const src = renderer.domElement;
      const { width, height } = src;
      const shot = document.createElement('canvas');
      const g = shot.getContext('2d');
      const takenAt = new Date();
      // 書体は LP と同じ（#start は体験中も隠れているだけで残る）
      const family = getComputedStyle($('start')).fontFamily;
      const { ui, lp } = config;
      const paper = drawPhotoPaper(shot, width, height, {
        ui,
        lp,
        takenAt,
        family,
        qr: photoQr,
      });
      // 画面より大きく描くカメラの映像が、枠や文字の帯にはみ出さないようにする
      g.beginPath();
      g.rect(paper.x, paper.y, width, height);
      g.clip();
      g.translate(paper.x, paper.y);
      // JPEG は透けないので、3D の描画の透けている所（カメラの映像が見えている所）の下地を先に塗る
      g.fillStyle = '#000000';
      g.fillRect(0, 0, width, height);
      const video = $('cam');
      if (camOk && !sky.visible && video.videoWidth > 0) {
        // 画面の video（object-fit: cover）と同じ範囲を切り取る
        const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
        const w = video.videoWidth * scale;
        const h = video.videoHeight * scale;
        g.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
      }
      g.drawImage(src, 0, 0);
      const name = photoName(takenAt);
      shot.toBlob(
        (blob) => {
          if (!blob) {
            photoFailed(new Error('toBlob returned null'));
            return;
          }
          photo = { blob, url: URL.createObjectURL(blob), name };
          $('photoImg').src = photo.url;
          setPhotoOpen(true);
          holdPhotoButtons();
          // 光らせるのは写真ができてから（作れなかったときは光らせない。決定 159）
          const flash = $('flash');
          flash.classList.remove('on');
          void flash.offsetWidth; // 続けて撮ったときも光らせ直す
          flash.classList.add('on');
        },
        'image/jpeg',
        0.92,
      );
    } catch (err) {
      photoFailed(err);
    }
  }

  function savePhoto() {
    const a = document.createElement('a');
    a.href = photo.url;
    a.download = photo.name;
    document.body.append(a);
    a.click();
    a.remove();
  }

  on('photoSave', 'click', async () => {
    if (!photo) return;
    const file = new File([photo.blob], photo.name, { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: config.title });
        return;
      } catch (err) {
        // 共有シートを閉じただけなら何もしない。それ以外（iframe の中で共有を使えないなど）は保存に切り替える
        if (err?.name === 'AbortError') return;
        console.warn(err);
      }
    }
    savePhoto();
  });

  let photoClosedAt = null;
  function closePhoto() {
    if (photoView.hidden) return;
    photoClosedAt = performance.now();
    setPhotoOpen(false);
    $('photoImg').removeAttribute('src');
    URL.revokeObjectURL(photo.url);
    photo = null;
    photoBusy = false;
    focusShutter();
    endPhoto();
  }
  on('photoClose', 'click', closePhoto);
  if (photoView) {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || photoView.hidden) return;
      // 同じ Esc で裏のクリアのメッセージまで閉じないよう、処理したことを残す（R27）
      e.preventDefault();
      // 開いた直後の Esc と、そのまま押し続けた分は、タイマーを止める・メッセージを閉じるつもりで押したもの
      if (!photoRow.inert && !e.repeat) closePhoto();
    });
  }

  // ---------- ドラッグとタップ ----------
  const gl = $('gl');
  let down = null;
  let startedAt = null; // 開始ボタンの後に、体験の画面が出た時刻
  // 離すまでに動いたのがこれより短ければ、なぞったのではなく押したとみなす（px）
  const TAP_MOVE = 8;
  // 押している指の位置（ピンチの 2 本の間を測る）
  const pointers = new Map();
  let pinch = null; // { dist, fov }: ピンチを始めたときの指の間と画角
  function pinchDist() {
    const [a, b] = [...pointers.values()];
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  gl.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stopFling();
    gl.setPointerCapture(e.pointerId);
    if (!editor && pointers.size >= 2) {
      // 2 本目の指からはピンチ。すべての指を離すまで、見回し・タップ（見つけた）にしない
      down = null;
      pinch = pointers.size === 2 && canZoom() ? { dist: pinchDist(), fov: camera.fov } : null;
      return;
    }
    stopTurn();
    tour = null;
    // 編集画面の 3D では、オブジェクトを押したら選んで動かす（それ以外は見回す）
    const picked = editor?.mode === 'scene' ? pick(e.clientX, e.clientY) : null;
    // ax, ay は向きを決める起点（拡大で起点をし直す）。x, y は押した所
    const { clientX: x, clientY: y } = e;
    // 回る物は指を離すまでに指の下から外れたり入ってきたりするので、触れたときに指の下にあった物を覚えておく（tap）
    const aimed = editor ? null : aimWithMarks(x, y);
    // はずれのあるゲームは選び直せないので、開始ボタンを続けて押した 2 回目を答えにしない
    // 手に取って見る・説明を出すときも、押すたびに出し入れが切り替わるので同じ
    const onlyOnce = tapOnly || picksUp || explains;
    const justStarted = onlyOnce && elapsed * 1000 < STRAY_TAP_MS;
    // 写真の「閉じる」を続けて押した 2 回目も同じ
    const photoJustClosed = isStrayTap(photoClosedAt, e.timeStamp);
    const stray =
      justStarted ||
      (onlyOnce && photoJustClosed) ||
      infos.settling() ||
      foundList.justClosed(e) ||
      [doneClosedAt, handChangedAt].some((at) => isStrayTap(at, e.timeStamp));
    down = { id: e.pointerId, x, y, ax: x, ay: y, yaw, pitch, item: picked, aimed, stray };
    down.explaining = infos.isOpen();
    // elapsed は描くのが遅い端末では遅れて進むので、一覧を開くかは実際の時刻で見る
    down.justShown = photoJustClosed || isStrayTap(startedAt, e.timeStamp);
    track = [{ t: performance.now(), x, y }];
    if (picked !== null) selectItem(picked, true);
  });
  gl.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    const from = p && { ...p };
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
    }
    if (pinch) {
      if (pointers.size >= 2 && canZoom()) zoomTo((pinch.fov * pinch.dist) / pinchDist());
      return;
    }
    if (down && hand.item) {
      // ぐるっとなぞって始めの所で離しても、押したことにしない
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= TAP_MOVE) down.turned = true;
      if (from) hand.turn(e.clientX - from.x, e.clientY - from.y);
      return;
    }
    if (!down || mode !== 'drag') return;
    if (down.item !== null) {
      dragItem(down.item, e.clientX, e.clientY);
      return;
    }
    const turned = dragTurn(e.clientX - down.ax, e.clientY - down.ay, camera.fov);
    yaw = down.yaw + turned.yaw;
    pitch = clampPitch(down.pitch + turned.pitch);
    track.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (track.length > 16) track.shift();
  });
  function release(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
  }
  gl.addEventListener('pointercancel', (e) => {
    release(e);
    down = null;
  });
  // 端末が途中で操作を取り上げると、pointerup も pointercancel も来ずに lostpointercapture だけが届くことがある。
  // 離した指を残すと、次の 1 本の指まで 2 本目とみなされ、見回しもタップもできなくなる
  gl.addEventListener('lostpointercapture', (e) => {
    if (!pointers.has(e.pointerId)) return; // pointerup・pointercancel で片付け済み
    release(e);
    if (down?.id === e.pointerId) down = null;
  });
  // macOS の Safari はトラックパッドのピンチを Ctrl 付きのホイールではなく gesture イベントで送る。
  // 止めないとページ全体が拡大される。iPhone の 2 本指は pointer の方で拡大するので、ここでは止めるだけにする
  let gestureFov = BASE_FOV;
  gl.addEventListener('gesturestart', (e) => {
    if (!canZoom()) return;
    e.preventDefault();
    gestureFov = camera.fov;
  });
  gl.addEventListener('gesturechange', (e) => {
    if (!canZoom()) return;
    e.preventDefault();
    if (pointers.size < 2 && e.scale > 0) zoomTo(gestureFov / e.scale);
  });
  gl.addEventListener('gestureend', (e) => {
    if (canZoom()) e.preventDefault();
  });
  gl.addEventListener(
    'wheel',
    (e) => {
      if (!canZoom()) return;
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const fov = camera.fov * Math.exp(e.deltaY * scale * 0.002);
      // 上限・下限でそれ以上変わらないホイールは、チャット画面のプレビュー欄などのスクロールに渡す。
      // トラックパッドのピンチは Ctrl 付きのホイールとして届き、止めないとページ全体が拡大されるので、いつも止める
      const atLimit =
        (e.deltaY < 0 && camera.fov <= MIN_FOV) || (e.deltaY > 0 && camera.fov >= BASE_FOV);
      if (atLimit && !e.ctrlKey) return;
      e.preventDefault();
      zoomTo(fov);
    },
    { passive: false },
  );
  gl.addEventListener('pointerup', (e) => {
    release(e);
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const { item, aimed, stray, turned, explaining, justShown } = down;
    down = null;
    if (editor) {
      if (item !== null && moved >= 4) {
        const o = items[item];
        tellEditor({ type: 'move', index: item, azimuth: o.editAzimuth, height: o.baseY });
      } else if (item === null && moved >= 4) {
        tellView();
      }
      return;
    }
    if (hand.item) {
      if (moved < TAP_MOVE && !turned && !stray) putBack();
      return;
    }
    if (moved < TAP_MOVE) {
      // カードのボタンを続けて押した 2 回目で、裏の物を見つけた扱いにしない・花火を上げない
      // 押している間に説明が閉じた（Esc）・開いた（見つめて見つけた）ときは、離しても何もしない
      if (stray || explaining !== infos.isOpen()) return;
      // 見つけた数は、上から始めたドラッグでも見回せるよう指を通すので、押したかをここで見る。
      // 指で押しやすいよう少し広げるが、そこに物が見えていれば物を先にする
      if (!justShown && foundList.openAt(e.clientX, e.clientY, aimed === null ? 8 : 0)) return;
      if (aimed !== null) tellTouch(aimed);
      tap(e.clientX, e.clientY, aimed);
    } else if (mode === 'drag' && !reduceMotion) startFling();
  });

  // 指で押すと、pointerup でカードを開いた後に互換の mousedown が届き、既定の動作で × からフォーカスが外れる。
  // 横向きでは押した所にカードが出るので、mousedown の宛先は canvas とは限らない
  function keepCardFocus(e) {
    // チャット画面の入力欄にいるときは、プレビューを押したらキー操作がこちらへ届くよう、既定の動作で移す
    if (!document.hasFocus()) return;
    if (doneOpen() || infos?.isOpen() || foundList.isOpen()) e.preventDefault();
  }
  // カードを開いたまま、マウスで見回すときも × に残す
  gl.addEventListener('mousedown', keepCardFocus);
  gl.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    window.addEventListener('mousedown', keepCardFocus, { capture: true, once: true });
  });
  // mousedown が届かないこともある（長く押したとき）。次に押した分まで止めない
  window.addEventListener(
    'pointerdown',
    () => window.removeEventListener('mousedown', keepCardFocus, true),
    true,
  );

  if (picksUp && !editor) {
    window.addEventListener('keydown', (e) => {
      // 写真のプレビュー・タイマーの Esc は、そちらだけを閉じる（処理済みの印を見るので、そちらの登録より後に置く）
      // 押し続けた分は、プレビュー・タイマーが先に終わって印が付かないので働かせない
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
      if (photoOpen() || !hand.item) return;
      putBack();
      // 押したままの指の続きで、見回しが跳んだり、ほかの物を押したことになったりしないよう打ち切る
      down = null;
    });
  }

  // ---------- 慣性とキーでの見回し（R29） ----------
  // 慣性は、離す前の 0.1 秒の動きの速さ（rad/秒）で回り続け、1 秒で約 2% に落ちて止まる
  const FLING_WINDOW = 100;
  const FLING_MAX = 2 * Math.PI;
  const fling = { yaw: 0, pitch: 0 };
  // ドラッグ中の指の位置 { t, x, y }（直近の分）。キーで回した分が慣性に混ざらないよう、向きではなく指の動きを残す
  let track = [];
  function clampPitch(p) {
    return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, p));
  }
  function stopFling() {
    fling.yaw = 0;
    fling.pitch = 0;
  }
  function startFling() {
    const now = performance.now();
    const recent = track.filter((s) => now - s.t <= FLING_WINDOW);
    if (recent.length === 0) return; // 指を止めてから離した（直近 0.1 秒に動きが無い）
    let first = recent[0];
    const last = recent[recent.length - 1];
    if (recent.length === 1) {
      // 動きの届く間隔が粗い端末では 0.1 秒の中に点が 1 つしか無いことがあるので、その前の点から測る。
      // ただし前の点との間が 0.1 秒より空いていたら、止めてから少し動かして離したとみなし回さない
      const before = track[track.indexOf(last) - 1];
      if (!before || last.t - before.t > FLING_WINDOW) return;
      first = before;
    }
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0) return;
    // ドラッグと同じ割合で、指の速さ（px/秒）を回る速さ（rad/秒）にする
    const speed = dragTurn((last.x - first.x) / dt, (last.y - first.y) / dt, camera.fov);
    const clampSpeed = (v) => Math.max(-FLING_MAX, Math.min(FLING_MAX, v));
    fling.yaw = clampSpeed(speed.yaw);
    fling.pitch = clampSpeed(speed.pitch);
  }
  function updateFling(dt) {
    if (fling.yaw === 0 && fling.pitch === 0) return;
    yaw += fling.yaw * dt;
    pitch = clampPitch(pitch + fling.pitch * dt);
    const decay = 0.02 ** dt;
    fling.yaw *= decay;
    fling.pitch *= decay;
    if (Math.hypot(fling.yaw, fling.pitch) < 0.02) stopFling();
  }

  // [左右, 上下] の向き。押している間 1 秒に 90 度（拡大に合わせて遅く）回す
  const LOOK_KEYS = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] };
  const LOOK_SPEED = Math.PI / 2;
  const heldLook = editor ? new Set() : trackHeldKeys(window, Object.keys(LOOK_KEYS), photoOpen);
  if (!editor) {
    window.addEventListener('keydown', (e) => {
      // ブラウザの操作（Ctrl + − の縮小など）は邪魔しない
      if (e.ctrlKey || e.altKey || e.metaKey || photoOpen()) return;
      const key = e.key.toLowerCase();
      if (key in LOOK_KEYS) stopFling();
      else if ((key === '+' || key === '=') && canZoom()) {
        zoomTo(camera.fov - 5);
      } else if (key === '-' && canZoom()) {
        zoomTo(camera.fov + 5);
      }
    });
  }
  function lookByKeys(dt) {
    if (heldLook.size === 0 || photoOpen() || foundList.isOpen()) return;
    const step = LOOK_SPEED * (camera.fov / BASE_FOV) * dt;
    for (const key of heldLook) {
      const [dYaw, dPitch] = LOOK_KEYS[key];
      // 歩けるときの ↑・↓ は前後の移動（使い方の文にも書いてある）
      if (dPitch !== 0 && features.walking) continue;
      tour = null;
      yaw += dYaw * step;
      pitch = clampPitch(pitch + dPitch * step);
    }
    rebaseDrag();
  }

  // しばらく触らないと、景色がゆっくり回る（docs/specs/ar360-auto-look.md）
  const autoLook =
    features.autoLook === true && !features.findGame && !reduceMotion && !editor
      ? // 前に開いた端末では、advance の無い古い scenery-tour.js と混ざることがある（ar-page-file-versions.md の R5）
        createAutoLook(window, () => sceneTour?.advance?.())
      : null;
  /** 操作の途中・読んでいる・撮っている間。カメラの映像の上では、物だけが流れて見えるので回さない */
  const holdsLook = () =>
    !sky.visible ||
    // 押したままのキーは、別のキーを押すとくり返しが届かなくなる
    heldLook.size > 0 ||
    heldMove.size > 0 ||
    // 持って歩いた歩数でも進む。1 歩ごとに数え直させる（回ると、進む向きが曲がる）
    performance.now() - lastStep < 200 ||
    hand.item !== null ||
    tour !== null ||
    infos.isOpen() ||
    photoBusy ||
    document.body.classList.contains('photo-counting');

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function rayAt(x, y) {
    ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  /** 画面の (x, y) にある物を、手前から { index, distance } で返す */
  function hitsAt(x, y) {
    rayAt(x, y);
    // Raycaster は visible を見ないので、まだ登場していない物は先に外す
    const shown = items.filter((o) => o.holder.visible);
    const indexOf = new Map();
    for (const o of shown) {
      const { index } = o.mesh.userData;
      indexOf.set(o.mesh, index);
      // はずれのあるゲームでは、読んで選んだラベルを押しても、その物を押したことにする（奥に隠れた物の答えにしない）。
      // 押した後に付く ✓・× だけのラベルは、見えていた奥の物を押せなくするので入れない。始めから「？」が出ていた物は、
      // 押した後も入れたままにする（外すと、続けて押した 2 回目が奥の物の答えになる）
      if (tapOnly && !editor && o.coveredText) indexOf.set(o.label, index);
    }
    const touchable = [...indexOf.keys()];
    const cast = () =>
      ray
        .intersectObjects(touchable)
        .filter(({ object, uv }) => !object.isSprite || insideLabel(uv))
        .map(({ object, distance }) => ({ index: indexOf.get(object), distance }));
    const drawn = cast();
    // 首を振っている物は、見えている位置でも、振る前の位置でも触れたことにする（続けて押した 2 回目が、揺れた隙に奥の物の
    // 答えにならないように）。位置は次のフレームで描く前に入れ直される
    const shaking = shown.filter((o) => o.missT !== null);
    const hitsShaking = (hits) => hits.length > 0 && items[hits[0].index].missT !== null;
    if (shaking.length === 0 || hitsShaking(drawn)) return drawn;
    for (const o of shaking) {
      o.body.position.set(0, 0, 0);
      o.body.updateMatrixWorld();
    }
    const resting = cast();
    return hitsShaking(resting) ? resting : drawn;
  }
  function pick(x, y) {
    return hitsAt(x, y)[0]?.index ?? null;
  }
  // 触れた所の物。回る物・はずれのあるゲームの物・手に取って見る物は、押すしか操作が無いので、小さい・遠い・穴のある形でも押せるように、
  // 形に当たらなくても、中心から touchReach の内側なら触れたことにする
  function aimAt(x, y) {
    const exact = pick(x, y);
    if (exact !== null) return exact;
    const pxPerRadian = window.innerHeight / 2 / Math.tan((camera.fov / 2) * DEG);
    const near = [];
    items.forEach((o, i) => {
      if (!o.holder.visible) return;
      // はずれのあるゲームでは、選び直せないので、まだ小さい登場の途中の物の近くは触れたことにしない。
      // 答え終えた物は外さない（外すと、小さい物を続けて押した 2 回目が、隣の物の答えになる）
      if (tapOnly && o.enterAt !== null) return;
      o.mesh.getWorldPosition(tmpV);
      const distance = tmpV.distanceTo(camera.position);
      const radius = ((0.5 * o.size) / distance) * pxPerRadian;
      const reach = touchReach(o.orbitSpeed, tapOnly || (picksUp && !o.orbitSpeed), radius);
      if (reach === null) return;
      tmpV.project(camera);
      if (tmpV.z >= 1) return;
      const px = ((tmpV.x + 1) / 2) * window.innerWidth;
      const py = ((1 - tmpV.y) / 2) * window.innerHeight;
      const off = Math.hypot(px - x, py - y);
      if (off <= reach) near.push({ i, off, px, py, distance });
    });
    near.sort((a, b) => a.off - b.off);
    if (!tapOnly && !picksUp) return near[0]?.i ?? null;
    // ほかの物に隠れて見えない物を、横の空いた所を押しただけで選ばない
    const seen = near.find(({ i, px, py, distance }) => !isCovered(hitsAt(px, py), i, distance));
    return seen?.i ?? null;
  }
  // 説明の印を先に見る（いつも手前に見えるので）。印のまわりのゆとりは、物そのものを押したときには使わない
  function aimWithMarks(x, y) {
    const marked = infos.markAt(x, y, 0);
    // 全部見つけた後と、説明を開いている間（ほかの物を押しても閉じるだけ）は、見つける物が無い
    if (explains && features.findGame && foundCount < total && !infos.isOpen()) {
      return aimInGame({
        exact: pick(x, y),
        mark: marked?.index ?? null,
        near: () => aimAt(x, y),
        nearMark: () => infos.markAt(x, y, INFO_TOUCH_MARGIN)?.index ?? null,
        waiting: (i) => !items[i].found && !items[i].missed && isTurn(items[i]),
      });
    }
    if (marked) return marked.index;
    const exact = explains ? pick(x, y) : null;
    if (exact !== null) return exact;
    return infos.markAt(x, y, INFO_TOUCH_MARGIN)?.index ?? aimAt(x, y);
  }
  // 指の先の方角へ、同じ水平の距離のまま動かす（高さは見上げ・見下ろしの角度から決める）
  function dragItem(index, x, y) {
    rayAt(x, y);
    const d = ray.ray.direction;
    const horizontal = Math.hypot(d.x, d.z);
    if (horizontal < 0.05) return;
    const o = items[index];
    // 保存するときの距離（1〜20 m に収める）で高さを決める。ばらばらの並べ方は 1 m より近いことがある
    const dist = Math.max(1, Math.min(20, config.placements[index].distance));
    const az = (((Math.atan2(d.x, -d.z) / DEG) % 360) + 360) % 360;
    o.editAzimuth = Math.round(az * 10) / 10;
    o.baseY = Math.round(Math.max(-2, Math.min(5, (d.y / horizontal) * dist)) * 10) / 10;
    const rad = o.editAzimuth * DEG;
    o.holder.position.x = Math.sin(rad) * dist;
    o.holder.position.z = -Math.cos(rad) * dist;
    faceViewer(config.objects[index].shape, o.holder);
  }
  function selectItem(index, notify) {
    // 光らせた物は選んでいなくても強く光らせ、選ぶとさらに明るくする（3D ビューの scene-editor.js と同じ）
    items.forEach((o, i) => {
      if (o.halo) o.mat.emissiveIntensity = i === index ? 1 : GLOW_EMISSIVE;
      else o.mat.emissiveIntensity = i === index ? 0.6 : 0.15;
    });
    if (notify) tellEditor({ type: 'select', index });
  }

  // ---------- 編集画面の「体験の視点」で、選んだ物のほうを向く（editor-look-at-selected.md） ----------
  const TURN_SECONDS = 0.4;
  let turn = null; // 回っている途中の { index, from, to, t }
  const tellView = (view = { yaw, pitch }) =>
    tellEditor({ type: 'view', yaw: view.yaw / DEG, pitch: view.pitch / DEG });
  function faceItem(index, smooth) {
    const o = items[index];
    // 一覧で続けて押した 2 回目で、画面に入ったところで止めない
    if (turn?.index === index) return;
    // 前の物へ回っている途中なら、止まった向きを知らせておく（次の物が画面に入っていて、もう回らないことがある）
    stopTurn();
    if (!o) return;
    // 揺れている分は見ない（同じ物を選んでも、時機によって向いたり向かなかったりするため）
    const { x, z } = o.holder.position;
    const at = tmpV.set(x, o.baseY, z);
    camera.rotation.set(pitch, -yaw, 0);
    camera.updateMatrixWorld();
    const to = lookTo(at, yaw);
    at.project(camera);
    // 後ろにある物は、奥行きが 1 を超える
    if (Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1 && at.z <= 1) return;
    if (smooth && !reduceMotion) {
      turn = { index, from: { yaw, pitch }, to, t: 0 };
      // 回り終える前に直して組み直しても、行き先の向きから始まるようにする
      tellView(to);
      return;
    }
    ({ yaw, pitch } = to);
    tellView();
  }
  function updateTurn(dt) {
    if (turn === null) return;
    const { from, to } = turn;
    turn.t = Math.min(1, turn.t + dt / TURN_SECONDS);
    const k = turn.t * turn.t * (3 - 2 * turn.t);
    yaw = from.yaw + (to.yaw - from.yaw) * k;
    pitch = from.pitch + (to.pitch - from.pitch) * k;
    if (turn.t === 1) stopTurn();
  }
  /** 回り終えた・途中で押された向きを、組み直した後も使えるよう編集画面に知らせる */
  function stopTurn() {
    if (turn === null) return;
    turn = null;
    tellView();
  }

  function tap(x, y, aimed) {
    const explained = aimed === null ? null : items[aimed].explained;
    const opens = explained?.settled === true && !doneOpen();
    // 開いた説明の外を押したら、閉じるだけにする
    if (!opens && infos.close()) return;
    if (aimed === null) {
      rayAt(x, y);
      const d = ray.ray.direction;
      if (features.fireworks && d.y > 0.12)
        launchFirework(d.clone().normalize(), camera.quaternion);
      return;
    }
    const o = items[aimed];
    if (o.decoy) {
      markMissed(o);
      explain(o, true);
      return;
    }
    if (!isTurn(o)) {
      showTurn(o);
      return;
    }
    if (opens) infos.open(explained);
    // 登場の途中の物は、現れきってから手に取れる
    else if (picksUp && !explained && o.enterAt === null) {
      burstFrom(o);
      touchSound(o, true);
      pickUp(o);
      return;
    }
    knock(o);
    // 見つけたときは markFound が弾けさせて鳴らすので、重ねて出さない
    if (markFound(o, true)) return;
    burstFrom(o);
    touchSound(o, true);
  }

  // ---------- 「見つけた」判定 ----------
  let foundCount = 0;
  const tmpV = new THREE.Vector3();
  // 見つけた物のラベルの頭に ✓ を付ける。ラベルの無い物には ✓ だけのラベルを出す（見つけた物と残りを見分ける）
  function markLabel(o) {
    setLabel(o, o.labelText ? `✓ ${o.labelText}` : '✓');
  }
  // 物のラベルを差し替える。text が空ならラベルなしにする
  function setLabel(o, text) {
    if (o.label) {
      o.holder.remove(o.label);
      o.label.material.map.dispose();
      o.label.material.dispose();
    }
    o.label = text ? makeLabel(text) : null;
    if (!o.label) return;
    o.label.position.y = o.labelY;
    o.holder.add(o.label);
    // 次のフレームを待たずに押されても、いまの場所で当てる（足したばかりの物の行列は、原点＝カメラの所のまま）
    o.label.updateWorldMatrix(true, false);
  }
  function showCount() {
    const count = document.querySelector('#count span');
    if (count) count.textContent = countText(foundCount, total, nextItem());
  }
  const foundList = startFoundList({
    isFound: (index) => items[index].found,
    canOpen: () => !photoBusy && !editor,
    onOpen: holdView,
    heading: () => countText(foundCount, total, null),
    isStray: (changedAt, e) =>
      isStrayTap(changedAt, e.type === 'click' ? pressTime(e, press) : e.timeStamp),
  });
  // 一覧はどの部品よりも手前に出るので、残すと、後から出る「開き直す」の案内（context-lost.js）が押せない
  gl.addEventListener('webglcontextlost', foundList.close);
  // 次に見つける物。順番が無い・全部見つけたなら null
  const nextItem = () => (ordered ? nextInOrder(items) : null);
  /** いま見つけてよい物か（見つけ終えた物は、押すといままでどおり回って弾むので含む） */
  const isTurn = (o) => !ordered || o.found || o === nextItem();
  let orderGuideTimer = null;
  function setOrderGuide(text) {
    clearTimeout(orderGuideTimer);
    if (orderGuide === text) return;
    orderGuide = text;
    // 撮影の失敗の文は、出し終わるときに案内へ戻るので、途中で消さない
    if (text === '' && note.textContent === PHOTO_FAILED) return;
    showGuide();
  }
  // まだ順番の来ていない物を押した。はずれと違い、後で見つけられるので × は付けない
  function showTurn(o) {
    if (!reduceMotion) o.missT = 0;
    missSound(o);
    setOrderGuide(`先に「${nextItem().coveredText}」を見つけてください。`);
    orderGuideTimer = setTimeout(() => setOrderGuide(''), ORDER_GUIDE_MS);
  }
  // しばらく見つからないときのヒント（docs/specs/find-game-hint.md）。はずれがあると、答えが分かるので出さない
  const hudBottom = document.querySelector('.hud-bottom');
  const findHint =
    features.findGame && features.findHint === true && !tapOnly && !editor
      ? createFindHint({
          ordered,
          pick() {
            if (ordered) return nextItem();
            const left = items
              .filter((o) => !o.found)
              .map((o) => ({ o, at: placeOf(o).clone().sub(camera.position) }));
            return nearestInView(fwd, left)?.o ?? null;
          },
          point: (o) => pointArrow(o, hudBottom.getBoundingClientRect().top),
        })
      : null;
  function updateHint(dt) {
    if (!findHint) return;
    const busy =
      foundCount === total ||
      foundList.isOpen() ||
      infos.isOpen() ||
      photoBusy ||
      document.body.classList.contains('photo-counting');
    // 説明のカードに、別の物を指す矢印を重ねない
    const text = findHint.step(dt, busy, infos.isOpen());
    if (text === hintGuide) return;
    hintGuide = text;
    // 撮影の失敗の文は、出し終わるときに案内へ戻るので、途中で消さない
    if (note.textContent !== PHOTO_FAILED) showGuide();
  }
  /** 見つけた物・押したはずれの説明を出す。出したら true。クリアのカードには重ねない */
  function explain(o, pressed) {
    if (!o.explained || doneOpen()) return false;
    // 見つめる・近づくでは勝手に開くので、チャット画面の入力欄などからフォーカスを奪わない
    infos.open(o.explained, pressed || document.hasFocus());
    return true;
  }
  // 全部見つけたお祝い。最後の物の説明が閉じるまで待つ（描画のたびに見る）
  let clearWaits = false;
  // 説明が出ているのを最後に見た時刻と、説明が閉じてすぐにクリアのカードを開いた時刻
  let infoSeenAt = null;
  let doneAfterInfoAt = null;
  function celebrate(pressed) {
    const now = performance.now();
    doneAfterInfoAt = isStrayTap(infoSeenAt, now) ? now : null;
    clearWaits = false;
    sceneChange.clear();
    if (doneCard) openDoneCard();
    else {
      document.body.classList.add('complete');
      setTimeout(() => document.body.classList.remove('complete'), 3000);
    }
    ringClear(pressed);
    if (features.fireworks) finale();
  }
  function burstFrom(o) {
    o.mesh.getWorldPosition(tmpV);
    tapBurst?.burst(tmpV, o.color, o.size, camera.position);
  }
  // はずれを押した。× はラベルに 1 つだけ付ける
  function markMissed(o) {
    if (!reduceMotion) o.missT = 0;
    missSound(o);
    if (o.missed) return;
    o.missed = true;
    setLabel(o, o.labelText ? `× ${o.labelText}` : '×');
  }
  // 新しく見つけたら true
  function markFound(o, pressed = false) {
    if (!features.findGame || o.found || !isTurn(o)) return false;
    setOrderGuide('');
    findHint?.reset();
    o.found = true;
    foundCount++;
    markLabel(o);
    // 光らせた物は見つけても暗くしない
    o.mat.emissiveIntensity = Math.max(o.mat.emissiveIntensity, 0.45);
    o.bounce = 1;
    o.spin = 8;
    o.mesh.getWorldPosition(tmpV);
    sparks.spawn(tmpV, 70, 2.2, o.color, 1.0, 1.5);
    burstFrom(o);
    foundSound(o, pressed);
    showCount();
    if (navigator.vibrate) navigator.vibrate(30);
    const reading = explain(o, pressed);
    if (foundCount === total) {
      lookHint.end();
      if (reading) clearWaits = true;
      else celebrate(pressed);
    }
    return true;
  }

  // クリアのメッセージ（R27）は「閉じる」まで出し続ける。カードの外は押せる（体験を止めない。決定 166）
  const doneCard = document.querySelector('#done.card');
  const doneOpen = () => doneCard?.hidden === false;
  let focusBeforeDone = null;
  let doneOpenedAt = null;
  let doneClosedAt = null;
  // カードが出ている間、体験中の操作はしまう。残る案内の文（撮影の失敗など）には重ねない。間が狭すぎる画面では、
  // カードを読めて閉じられることを優先して重ねる。120px は、見出しとボタンの出る高さ
  const DONE_MIN_HEIGHT = 120;
  const doneBody = doneCard?.querySelector('.done-body');
  const doneActions = doneCard?.querySelector('.done-actions');
  // 文の列を選べなくすると、カードの外へフォーカスが落ちて、閉じたときに元の部品へ戻せない。Space で読み進めている人が
  // 続けて押してもカードが閉じないよう、ボタンではなくカード自体へ移す。操作していないページでは奪わない（決定 178）
  function holdDoneFocus() {
    const box = doneBody.parentElement;
    box.tabIndex = -1;
    if (document.hasFocus()) box.focus({ preventScroll: true });
    else doneBody.blur();
  }
  function fitDoneCard() {
    if (doneCard.hidden) return;
    const top = Math.max(16, document.querySelector('.hud-top').getBoundingClientRect().bottom);
    const bottom = Math.max(
      16,
      innerHeight - document.querySelector('.hud-bottom').getBoundingClientRect().top + 8,
    );
    // カードの上下の余白 40px と、ボタンの列が全部入る高さ
    const fits =
      innerHeight - top - bottom >= Math.max(DONE_MIN_HEIGHT, doneActions.offsetHeight + 40);
    doneCard.style.paddingTop = `${fits ? top : 16}px`;
    doneCard.style.paddingBottom = `${fits ? bottom : 16}px`;
    // スマホの横向きで、撮影までの秒を数えている間は、画面の端の「中止」のある帯をよける
    const dock = $('photo')?.closest('.dock');
    const side = dock ? getComputedStyle(dock) : null;
    const beside = side?.position === 'fixed' && side.visibility !== 'hidden';
    const { left, right } = beside ? dock.getBoundingClientRect() : { left: 0, right: 0 };
    const atLeft = beside && left < innerWidth / 2;
    doneCard.style.paddingLeft = atLeft ? `${right + 16}px` : '';
    doneCard.style.paddingRight = beside && !atLeft ? `${innerWidth - left + 16}px` : '';
    // 文の列だけがスクロールする。Safari は中に押せる物の無い列を Tab で選べないので、入り切らないときだけ選べるようにする
    const scrolls = doneBody.hasAttribute('tabindex');
    // 選べる間に CSS が付ける余白は、行を増やして高さも変える。余白の無い形で測らないと、全部入る大きさになっても戻らない
    const at = doneBody.scrollTop;
    doneBody.classList.add('measuring');
    const overflows = doneBody.scrollHeight > doneBody.clientHeight + 1;
    doneBody.classList.remove('measuring');
    doneBody.scrollTop = at;
    if (overflows === scrolls) return;
    if (overflows) {
      doneBody.tabIndex = 0;
      doneBody.setAttribute('role', 'group');
      doneBody.setAttribute('aria-label', 'メッセージ');
      return;
    }
    if (document.activeElement === doneBody) holdDoneFocus();
    for (const name of ['tabindex', 'role', 'aria-label']) doneBody.removeAttribute(name);
  }
  // 案内が出入りするとボタンの列が上下にずれるので、続けて押した 2 回目を、指の下に来た別のボタンに当てない
  let doneMovedAt = null;
  function noteChanged() {
    fitDoneCard();
    doneMovedAt = performance.now();
  }
  const clearDoneNotes = startDoneNotes(noteChanged);
  const scratch = startScratch(noteChanged);
  function openDoneCard() {
    clearDoneNotes();
    // 操作をしまうとフォーカスが外れるので、先に控える
    const before = document.activeElement;
    doneCard.hidden = false;
    // 段の高さが変わるので、収める前に付ける
    document.body.classList.add('done-open');
    doneOpenedAt = performance.now();
    fitDoneCard();
    // 収めると列の幅が変わることがあるので、その後に敷く
    scratch.fit();
    // 利用者がこのページを操作していない（チャット画面のプレビューの iframe など）ときはフォーカスを奪わない（決定 178）
    if (document.hasFocus()) {
      focusBeforeDone =
        before && before !== document.body && !doneCard.contains(before) ? before : null;
      // フォーカスでカードの中が一番下までスクロールし、見出しが隠れないようにする
      $('doneClose').focus({ preventScroll: true });
    }
    doneBody.scrollTop = 0;
  }
  function closeDoneCard() {
    // 隠した後の activeElement は、隠したボタンのまま残ることがあるので、隠す前に見る
    const focused = document.activeElement;
    const hadFocus = doneCard.contains(focused);
    doneCard.hidden = true;
    document.body.classList.remove('done-open');
    doneClosedAt = performance.now();
    if (hadFocus) {
      // 開く前にフォーカスのあった部品へ戻す（決定 177）。戻せなければ（隠れた・押せない部品）外す
      focusBeforeDone?.focus();
      if (document.activeElement === focused) focused.blur();
    }
    focusBeforeDone = null;
  }
  // もう一度遊ぶ（docs/specs/find-game-replay.md）。開始ボタンを押した直後と同じ状態に戻す。
  // 背景・音・拡大は体験する人が選んだものなので残す
  function replay() {
    closeDoneCard();
    scratch.cover();
    stopFinale();
    clearRing?.stop();
    sceneChange.reset();
    findHint?.reset();
    foundCount = 0;
    // 登場・周りを回る動き・音は、体験の開始からの秒数で決まる
    elapsed = 0;
    items.forEach((o, i) => {
      o.found = false;
      o.missed = false;
      o.missT = null;
      o.free = 1;
      o.body.position.set(0, 0, 0);
      setLabel(o, o.coveredText);
      o.mat.emissiveIntensity = restEmissive(o.halo !== null);
      o.spin = 0;
      o.bounce = 0;
      o.mesh.rotation.set(0, 0, 0);
      o.mesh.scale.setScalar(1);
      o.enterAt = enterStarts ? enterStarts[i] : null;
      o.nextChime = firstChime(i);
    });
    showCount();
    // 中央に戻さないと、歩いて近づいた物のそばで始まり、触らないうちに見つかる
    resetFront();
    // 別の指で押したままの見回し・タップを、遊び直した後に持ち込まない
    down = null;
  }
  if (doneCard) {
    on('doneClose', 'click', closeDoneCard);
    on('doneReplay', 'click', replay);
    on('donePhoto', 'click', () => {
      closeDoneCard();
      backToDone = true;
      countAndShoot(3);
    });
    // 続けて押した 2 回目が、指の下に開いたカードのボタン（メッセージを読む前に消える）や、カードが消えた所・
    // フォーカスの戻り先の部品（音・撮影など）に当たっても働かせない。どの部品より先に見るため capture で受ける
    // Enter を押したままにすると、押したボタンの click がくり返し届く。カードが出入りするとフォーカスが移り、
    // 続きの click が移った先のボタンに当たるので、くり返しの分は働かせない
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat && e.key === 'Enter') e.preventDefault();
      },
      true,
    );
    window.addEventListener(
      'click',
      (e) => {
        const at = pressTime(e, press);
        const justMoved =
          doneCard.contains(e.target) &&
          (isStrayTap(doneOpenedAt, at) || isStrayTap(doneMovedAt, at));
        // プレビューの「閉じる」の 2 回目が、カードの外の「撮影」に当たっても、次の写真を撮らない
        const photoJustEnded = isStrayTap(photoEndedAt, at);
        if (!justMoved && !photoJustEnded && !isStrayTap(doneClosedAt, at)) return;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    window.addEventListener('resize', fitDoneCard);
    // 案内（撮影の失敗など）が出て段の高さが変わったときも収め直す
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(fitDoneCard);
      for (const hud of document.querySelectorAll('.hud')) observer.observe(hud);
    }
    window.addEventListener('keydown', (e) => {
      // 写真のプレビューを出している間の Esc はプレビューだけを閉じる（裏のカードは隠れている。決定 170）。
      // プレビューの Esc の処理が先に走って photo-open を外すので、処理済みの印（defaultPrevented）でも見分ける
      // 押し続けた分は、タイマーを止める・プレビューを閉じるつもりで押したもの（その後にカードへ戻る）
      if (e.key !== 'Escape' || e.repeat || e.defaultPrevented || doneCard.hidden) return;
      if (document.body.classList.contains('photo-open')) return;
      // 最後の物の説明を閉じた Esc の続けて押した 2 回目で、開いたばかりのカードまで閉じない
      if (isStrayTap(doneAfterInfoAt, e.timeStamp)) return;
      // 撮影を止めた・プレビューを閉じた Esc の続けて押した 2 回目で、カードまで閉じない
      if (isStrayTap(photoEndedAt, e.timeStamp)) return;
      closeDoneCard();
    });
  }

  // ---------- 立体音響（見つけていないものが鳴っている方向が分かる） ----------
  let actx = null;
  let master = null;
  let noiseBuf = null;
  let soundOn = true;
  let soundGate = null;
  const ambientSound = features.ambientSound ?? 'none';
  const tapSound = features.tapSound ?? 'none';
  const clearSound = features.findGame ? (features.clearSound ?? 'none') : 'none';
  const useAudio =
    features.spatialAudio ||
    features.fireworks ||
    [ambientSound, tapSound, clearSound].some((sound) => sound !== 'none');
  let playTapSound = null;
  let clearRing = null;
  function initAudio() {
    if (!useAudio || actx) return;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain();
      // 体験画面のプレビューでは、音の準備（最初に画面を押したとき）より先にボタンで消せる
      master.gain.value = soundOn ? 0.7 : 0;
      master.connect(actx.destination);
      wakeSound(actx);
      keepSoundAwake(actx);
      noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
      if (tapSound !== 'none') playTapSound = createTapSound(actx, tapSound);
      if (clearSound !== 'none') clearRing = createClearSound(actx, clearSound);
      // 編集画面では、直すたびに組み直して鳴り直すので流さない
      if (ambientSound !== 'none' && !editor) {
        soundGate = createSoundGate(actx, master);
        playAmbientSound(actx, ambientSound, soundGate.node);
      }
    } catch (err) {
      console.warn(err);
      actx = null;
    }
  }
  function makePanner() {
    const p = actx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 4;
    p.rolloffFactor = 0.6;
    p.connect(master);
    return p;
  }
  function setPos(p, v3) {
    if (p.positionX) {
      p.positionX.value = v3.x;
      p.positionY.value = v3.y;
      p.positionZ.value = v3.z;
    } else p.setPosition(v3.x, v3.y, v3.z);
  }
  function tone(dest, freq, when, len, vol) {
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, when + len);
    osc.connect(g);
    g.connect(dest);
    osc.start(when);
    osc.stop(when + len + 0.05);
  }
  function objPanner(o) {
    if (!o.panner) o.panner = makePanner();
    // 手に取った物も、目の前で大きく鳴らないよう、置いてある所から鳴らす
    (o.grab ? o.holder : o.mesh).getWorldPosition(tmpV);
    setPos(o.panner, tmpV);
    return o.panner;
  }
  function chime(o) {
    if (!canSound(actx)) return;
    const p = objPanner(o);
    const t = actx.currentTime;
    tone(p, o.freq, t, 0.7, 0.45);
    tone(p, o.freq * 2, t, 0.35, 0.12);
  }
  /** 音を鳴らす。鳴らせなくても、見つけた数やクリア・手に取る動き・花火を止めない */
  function trySound(play) {
    try {
      play();
    } catch (err) {
      console.warn(err);
    }
  }
  const soundSoon = (play) => soundWhenAwake(actx, () => trySound(play));
  /** 押したときの音（docs/specs/ar360-tap-sound.md） */
  function touchSound(o, pressed) {
    if (tapSound === 'none') return;
    if (!pressed && !canSound(actx)) return;
    soundSoon(() => playTapSound(objPanner(o), items.indexOf(o)));
  }
  function foundSound(o, pressed) {
    // 立体音響の「見つけた」音と重ねると、どちらも聞き取れない
    if (!features.spatialAudio) {
      touchSound(o, pressed);
      return;
    }
    // 見つめた・近づいただけのときは、止められた音を戻さない（イヤホンを抜いた人の周りに、急に音が出る）
    if (!pressed && !canSound(actx)) return;
    soundSoon(() => {
      const p = objPanner(o);
      const t = actx.currentTime;
      [1, 1.25, 1.5, 2].forEach((m, k) => {
        tone(p, o.freq * m, t + k * 0.07, 0.5, 0.35);
      });
    });
  }
  /** 全部見つけたときの音（docs/specs/find-game-clear-sound.md）。最後の物の音と重ねると、どちらも聞き取れない */
  function ringClear(pressed) {
    if (clearSound === 'none' || (!pressed && !canSound(actx))) return;
    soundSoon(() => {
      // 音が戻るのを待つ間に、もう一度遊び始めていることがある
      if (foundCount === total) clearRing.play(master, 0.4);
    });
  }
  function missSound(o) {
    if (!features.spatialAudio) return;
    soundSoon(() => {
      const p = objPanner(o);
      const t = actx.currentTime;
      tone(p, 196, t, 0.18, 0.35);
      tone(p, 147, t + 0.16, 0.35, 0.35);
    });
  }
  /** 花火が昇る「ヒュー」。だんだん高く、開く前に消える。k は昇った割合で、音が戻るのを待った分は途中から鳴らす */
  function whistle({ dir, k }) {
    if (k === 1) return;
    const p = makePanner();
    setPos(p, tmpV.copy(dir).multiplyScalar(6));
    const osc = actx.createOscillator();
    const g = actx.createGain();
    const t = actx.currentTime;
    const rest = RISE_SECONDS * (1 - k);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(700 + 800 * k, t);
    osc.frequency.linearRampToValueAtTime(1500, t + rest);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + rest / 8);
    g.gain.linearRampToValueAtTime(0, t + rest);
    osc.connect(g);
    g.connect(p);
    osc.start(t);
    osc.stop(t + rest);
    osc.onended = () => p.disconnect();
  }
  function boom(dir) {
    if (!canSound(actx)) return;
    const p = makePanner();
    setPos(p, tmpV.copy(dir).multiplyScalar(6));
    const src = actx.createBufferSource();
    const f = actx.createBiquadFilter();
    const g = actx.createGain();
    src.buffer = noiseBuf;
    f.type = 'lowpass';
    f.frequency.value = 700;
    const t = actx.currentTime;
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
    src.connect(f);
    f.connect(g);
    g.connect(p);
    src.start(t);
    src.onended = () => p.disconnect();
  }
  const upV = new THREE.Vector3();
  function updateListener() {
    const L = actx.listener;
    const p = camera.position;
    if (L.positionX) {
      L.positionX.value = p.x;
      L.positionY.value = p.y;
      L.positionZ.value = p.z;
    } else L.setPosition(p.x, p.y, p.z);
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    upV.set(0, 1, 0).applyQuaternion(camera.quaternion);
    if (L.forwardX) {
      L.forwardX.value = fwd.x;
      L.forwardY.value = fwd.y;
      L.forwardZ.value = fwd.z;
      L.upX.value = upV.x;
      L.upY.value = upV.y;
      L.upZ.value = upV.z;
    } else L.setOrientation(fwd.x, fwd.y, fwd.z, upV.x, upV.y, upV.z);
  }
  if (useAudio) {
    on('snd', 'click', () => {
      soundOn = !soundOn;
      if (master) master.gain.value = soundOn ? 0.7 : 0;
      // 体験画面のプレビューでは、画面を押す前にキーだけで「音あり」にできる。
      // 開始画面の裏にあるボタンも Tab で選べるので、体験を始める前は鳴らさない
      if (soundOn && $('start').style.display === 'none') initAudio();
      if (actx && soundOn) wakeSound(actx);
      if (soundOn) soundGate?.reopen();
      $('snd').setAttribute('aria-pressed', String(soundOn));
      // ファイルを置き直している間などは、名前の span の無い前のページと組み合わさる
      ($('snd').querySelector('span') ?? $('snd')).textContent = soundOn ? '音あり' : '音なし';
    });
  }

  // ---------- パーティクル（花火・火花） ----------
  function particleSystem(max, size, gravity, look) {
    const points = createSparkPoints(THREE, max, size, look);
    const { pos } = points;
    const vel = new Float32Array(max * 3);
    const life = new Float32Array(max);
    const maxLife = new Float32Array(max);
    const fall = new Float32Array(max);
    scene.add(points.object);
    let next = 0;
    const c3 = new THREE.Color();
    /** c3 の色の粒を 1 つ灯す */
    function put(center, x, y, z, lifeSec, gravityScale) {
      const i = next;
      next = (next + 1) % max;
      vel.set([x, y, z], i * 3);
      // ところどころ白くきらめかせる
      points.light(i, center, c3, Math.random() < 0.15 ? 1 : 0);
      life[i] = lifeSec;
      maxLife[i] = lifeSec;
      fall[i] = gravity * gravityScale;
    }
    return {
      spawn(center, n, speed, hex, lifeSec, jitter = 1) {
        c3.setHex(hex);
        for (let k = 0; k < n; k++) {
          const u = Math.random() * 2 - 1;
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(1 - u * u);
          const sp = speed * (0.75 + Math.random() * 0.25 * jitter);
          const seconds = lifeSec * (0.7 + Math.random() * 0.6);
          put(center, r * Math.cos(a) * sp, u * sp, r * Math.sin(a) * sp, seconds, 1);
        }
      },
      /** 形の決まった粒（firework-shapes.js）を、axes の向きに開く */
      burst(center, axes, parts, speed, hex, lifeSec) {
        c3.setHex(hex);
        const v = new THREE.Vector3();
        for (const part of parts) {
          v.set(0, 0, 0)
            .addScaledVector(axes.right, part.x * speed)
            .addScaledVector(axes.up, part.y * speed)
            .addScaledVector(axes.toward, part.z * speed);
          put(center, v.x, v.y, v.z, lifeSec * part.life, part.fall);
        }
      },
      update(dt) {
        for (let i = 0; i < max; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          const j = i * 3;
          const drag = 0.35 ** dt;
          vel[j] *= drag;
          vel[j + 1] = vel[j + 1] * drag - fall[i] * dt;
          vel[j + 2] *= drag;
          pos[j] += vel[j] * dt;
          pos[j + 1] += vel[j + 1] * dt;
          pos[j + 2] += vel[j + 2] * dt;
          const f = life[i] > 0 ? (life[i] / maxLife[i]) ** 1.4 * (0.75 + Math.random() * 0.25) : 0;
          points.fade(i, f);
          if (life[i] <= 0) points.park(i);
        }
        points.commit();
      },
    };
  }
  // 周囲の演出（雪・桜・紙吹雪・きらめき・シャボン玉・ハート・落ち葉・音符・星・雨・ランタン・蝶・ホタル・流れ星）。体験する人に付いて動く
  const ambient = createAmbient(THREE, features.ambient, { reduceMotion });
  if (ambient) scene.add(ambient.object);
  // 押したときの演出（docs/specs/ar360-tap-burst.md）。items はまだ空なので、色は設定から渡す
  const tapBurst = createTapBurst(
    THREE,
    features.tap,
    config.objects.map((spec) => spec.color),
  );
  if (tapBurst) scene.add(tapBurst.object);
  // 花火は約 30 m 先なので、周囲の演出（ランタンのにじみが -3）や光の輪より先に描く。後から描くと、手前の雪などを塗りつぶす
  const fireworks = particleSystem(5000, 1.1, 2.2, { order: -4, hot: true });
  // 火花は見つけた物の所で弾けるので、ラベルや光の輪・ホタル（1）・押したときの演出（2）より後に描く
  const sparks = particleSystem(1200, 0.16, 1.2, { order: 3, hot: false });
  const FW_DISTANCE = 30;
  const TRAIL_COLOR = 0xffc36b;
  // 昇る筋を作る粒の数。コマ数が少ない端末でも途切れないよう、時間ではなく道のりで置く
  const TRAIL_SPARKS = 110;
  // 花火と同じ粒では太い数珠に見えるので、小さい粒を細かく並べる
  const trail = particleSystem(1200, 0.6, 2.2, { order: -4, hot: true });
  const shapes = createFireworks(Math.random, features.fireworkColors);
  /** 昇っている途中の花火。k は昇った割合（0〜1） */
  const rising = [];
  function launchFirework(dir, view) {
    const axes = burstAxes(THREE, dir, view);
    if (reduceMotion) {
      openFirework(dir, axes);
      return;
    }
    const rocket = { dir, axes, k: 0 };
    rising.push(rocket);
    // 押して上げたときは、電話などで止められた音を戻してから鳴らす（連発は押した結果ではないので戻さない）
    if (view) soundSoon(() => whistle(rocket));
    else if (canSound(actx)) trySound(() => whistle(rocket));
  }
  function openFirework(dir, axes) {
    const center = dir.clone().multiplyScalar(FW_DISTANCE);
    const { shape, color, sparks: parts } = shapes.next();
    fireworks.burst(center, axes, parts, 9, color, 2.0);
    // 丸い玉だけに白い芯を入れる（ほかの形は、中が空いているほうが形が分かる）
    if (shape === 'round') fireworks.spawn(center, 60, 4, 0xffffff, 1.2);
    setTimeout(() => trySound(() => boom(dir)), 250);
  }
  function updateRising(dt) {
    for (const rocket of rising) {
      const from = Math.ceil(rocket.k * TRAIL_SPARKS);
      rocket.k = Math.min(1, rocket.k + dt / RISE_SECONDS);
      for (let i = from; i < rocket.k * TRAIL_SPARKS; i++) {
        const at = riseDirection(rocket.dir, rocket.axes.up, i / TRAIL_SPARKS);
        trail.spawn(at.multiplyScalar(FW_DISTANCE), 1, 0.5, TRAIL_COLOR, 0.45);
      }
    }
    while (rising[0]?.k === 1) {
      const { dir, axes } = rising.shift();
      openFirework(dir, axes);
    }
  }
  function randomSkyDir() {
    const az = Math.random() * Math.PI * 2;
    const el = (20 + Math.random() * 35) * DEG;
    return new THREE.Vector3(
      Math.sin(az) * Math.cos(el),
      Math.sin(el),
      -Math.cos(az) * Math.cos(el),
    );
  }
  // 締めの連発。タイマーで上げると、ページが隠れて描画が止まっている間もたまり、戻ったときに全部が一度に開く
  let finaleLeft = 0;
  let finaleWait = 0;
  function finale() {
    finaleLeft = 16;
    finaleWait = 0.6;
  }
  function updateFinale(dt) {
    if (finaleLeft === 0) return;
    finaleWait -= dt;
    if (finaleWait > 0) return;
    finaleLeft--;
    finaleWait += 0.42;
    launchFirework(randomSkyDir());
  }
  function stopFinale() {
    finaleLeft = 0;
    rising.length = 0;
  }

  // ---------- 注視（見つめ続けると反応） ----------
  const GAZE_TIME = 1.2;
  const RING = 100.53;
  let gazeTarget = null;
  let gazeT = 0;
  const v = new THREE.Vector3();
  const high = new THREE.Vector3();
  /** 照準から物までの離れ具合。弾む物は速く、見つめる間に照準から出入りするので、上下の通り道のどこを見つめてもよいことにする */
  function gazeOffset(o) {
    v.setFromMatrixPosition(o.mesh.matrixWorld);
    // 見つけた後は、置いた高さの 1 点で測る（通り道のままだと、重なる奥の物を見つめても見つけられない）
    const travel = o.found ? 0 : MOTION_RISE;
    if (o.motion === 'bounce') v.y -= o.lift + travel;
    high.copy(v);
    if (o.motion === 'bounce') high.y += travel * 2;
    for (const point of [v, high]) {
      point.project(camera);
      point.x *= camera.aspect;
    }
    return offTravel(v, high);
  }
  function updateGaze(dt) {
    let best = null;
    let bd = 0.22;
    for (const o of items) {
      // 回る物は、何もしなくても照準を通り過ぎるので、見つめる判定の相手にしない（押して見つける）
      if (o.orbitSpeed || !o.holder.visible) continue;
      // 順番があるときは、重なったほかの物に邪魔されないよう、次の物だけを相手にする
      if (ordered && o !== nextItem()) continue;
      const d = gazeOffset(o);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    $('reticle').classList.toggle('on', !!best);
    if (best && !best.found) {
      if (best !== gazeTarget) {
        gazeTarget = best;
        gazeT = 0;
      }
      gazeT += dt;
      if (gazeT >= GAZE_TIME) {
        markFound(best);
        gazeTarget = null;
        gazeT = 0;
      }
    } else {
      gazeTarget = null;
      gazeT = 0;
    }
    $('prog').style.strokeDashoffset = String(RING * (1 - gazeT / GAZE_TIME));
  }

  // ---------- 目盛りテープ ----------
  const tape = $('tape');
  const tg = tape?.getContext('2d');
  let TW = 0;
  let TH = 0;
  function sizeTape() {
    if (!tape) return;
    const r = tape.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2);
    TW = r.width;
    TH = r.height;
    tape.width = TW * d;
    tape.height = TH * d;
    tg.setTransform(d, 0, 0, d, 0, 0);
  }
  // 上から、方角の字か目盛り・物の印・向いている所の三角
  const TAPE_DOT_Y = 21;
  const TAPE_LABELS = { 0: '正面', 90: '右', 180: '後ろ', 270: '左' };
  function drawTape(heading) {
    if (!tape) return;
    tg.clearRect(0, 0, TW, TH);
    const span = 60;
    const ppd = TW / (span * 2);
    const cx = TW / 2;
    tg.textAlign = 'center';
    tg.textBaseline = 'top';
    tg.font = '700 12px "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif';
    tg.fillStyle = '#FFFFFF';
    tg.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    tg.lineWidth = 1.5;
    const start = Math.ceil((heading - span) / 15) * 15;
    for (let d = start; d <= heading + span; d += 15) {
      const x = cx + (d - heading) * ppd;
      const n = ((d % 360) + 360) % 360;
      if (TAPE_LABELS[n] !== undefined) {
        tg.fillText(TAPE_LABELS[n], x, 0);
        continue;
      }
      tg.beginPath();
      tg.moveTo(x, 12);
      tg.lineTo(x, n % 45 === 0 ? 2 : 6);
      tg.stroke();
    }
    if (features.findGame) {
      for (const o of items) {
        let rel = o.deg - heading;
        rel = ((((rel + 180) % 360) + 360) % 360) - 180;
        if (Math.abs(rel) > span) continue;
        const x = cx + rel * ppd;
        // 順番があるときは、次の物を大きく、まだの物を薄くする
        const isNext = o === nextItem();
        tg.globalAlpha = isTurn(o) ? 1 : 0.45;
        tg.beginPath();
        tg.arc(x, TAPE_DOT_Y, isNext ? 7 : 4.5, 0, Math.PI * 2);
        tg.fillStyle = `#${o.color.toString(16).padStart(6, '0')}`;
        tg.strokeStyle = tg.fillStyle;
        tg.lineWidth = 2;
        if (o.missed) {
          tg.beginPath();
          tg.moveTo(x - 4, TAPE_DOT_Y - 4);
          tg.lineTo(x + 4, TAPE_DOT_Y + 4);
          tg.moveTo(x + 4, TAPE_DOT_Y - 4);
          tg.lineTo(x - 4, TAPE_DOT_Y + 4);
        }
        if (o.found) tg.fill();
        else tg.stroke();
      }
      tg.globalAlpha = 1;
    }
    tg.fillStyle = '#FFFFFF';
    tg.beginPath();
    tg.moveTo(cx - 6, TH);
    tg.lineTo(cx + 6, TH);
    tg.lineTo(cx, TH - 7);
    tg.fill();
  }

  // 体験する人の周りを回す。始めに向けていた面を中心へ向け続ける（向きを固定すると、横へ回った板が薄く見える）。
  // o.deg は方角の目盛りの印にも使う
  function orbitItem(o, t) {
    const moved = (o.orbitSpeed * t) % 360;
    o.deg = o.startDeg + moved;
    const rad = o.deg * DEG;
    o.holder.position.x = Math.sin(rad) * o.distance;
    o.holder.position.z = -Math.cos(rad) * o.distance;
    o.holder.rotation.y = o.startTurn + o.enterTurn - moved * DEG;
  }

  // 形・ラベル・光の輪をまとめて動かす（見つけたときの弾みは mesh の scale なので重ならない）
  function enterItem(o, t) {
    const place = { height: o.baseY, distance: o.distance, size: o.size };
    const { scale, y, turn } = entrancePose(entrance, t - o.enterAt, place);
    o.holder.visible = scale > 0;
    o.holder.scale.setScalar(scale);
    o.enterY = y;
    o.enterTurn = turn;
    o.holder.rotation.y = o.startTurn + turn;
    if (t - o.enterAt >= entranceSeconds(entrance)) o.enterAt = null;
  }

  // 写真は、画面の細かさを下げている間も、始めの細かさで撮る
  function shootAtFull() {
    const shoot = () => {
      renderer.render(scene, camera);
      takePhoto();
    };
    if (framePace) {
      if (framePace.atFull(shoot)) renderer.render(scene, camera);
    } else shoot();
  }

  // ---------- 描画ループ ----------
  // 最初の 1 フレームは 0 秒から数える（ページを開いてから開始ボタンを押すまでの時間を入れない）
  let last = null;
  let toldDrawn = false;
  let elapsed = 0;
  // 編集画面の「体験の視点」は直すたびに組み直すので、測っても続かない
  const framePace = editor ? null : createFramePace(renderer);
  function loop() {
    const now = performance.now();
    // 細かさを変えると画面が消えるので、同じコマの中で描き直せるよう、描くより前に呼ぶ
    framePace?.tick(now, !(photoView && !photoView.hidden));
    const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += dt;
    const t = elapsed;

    if (mode === 'sensor') {
      camera.quaternion.slerp(targetQ, 0.35); // センサーの細かな揺れをならす
      if (needsAutoReset) {
        needsAutoReset = false;
        resetFront();
      }
    } else if (mode === 'drag') {
      if (!down) updateFling(dt);
      lookByKeys(dt);
      updateTurn(dt);
      updateTour(dt);
      if (autoLook) {
        ({ yaw, pitch } = autoLook.step(dt, { yaw, pitch }, holdsLook()));
        rebaseDrag();
      }
      camera.rotation.set(pitch, -yaw, 0);
    }
    updateWalk(dt);

    for (const o of items) {
      if (o.enterAt !== null) enterItem(o, t);
      if (o.orbitSpeed) orbitItem(o, t);
      if (o.rotates && !o.grab) spinShape(o.shape, o.mesh, dt, o.spin);
      o.spin *= 0.94;
      // 押した物は、弾み・首振りが終わるまで揺れを止める（弾む物は速く、続けて押した 2 回目が、よけた隙に奥の物に当たる）
      const pressed = tapOnly && down !== null && items[down.aimed] === o;
      // 時刻は止めずに姿だけを止める（時刻を止めると、付けたずれが変わり、隣の物とそろうことがある）
      if (o.pose !== null && (o.missT !== null || o.bounce > 0 || pressed)) {
        o.held = o.pose;
        o.free = 0;
      } else o.free = Math.min(1, o.free + dt / MOTION_RESUME);
      const live = restingPose(o.motion, t, o.phase);
      const pose = o.free < 1 ? mixPose(o.held, live, o.free) : live;
      o.pose = pose;
      o.lift = pose.y;
      o.holder.position.y = o.baseY + o.enterY + pose.y;
      o.body.scale.setScalar(o.size * pose.scale);
      // 向き（rotation）を付けた物も、見る人から見て左右に傾ける
      const { x, z } = o.holder.position; // 編集画面で動かしている間も、いまの位置から向きを決める
      const right = tangentInHolder(Math.atan2(x, -z) / DEG, o.holder.rotation.y);
      o.body.quaternion
        .setFromAxisAngle(tmpV.set(right.z, 0, -right.x), pose.tilt)
        .multiply(o.turn);
      // 光の輪はおよそ 3 秒で 1 回、濃さを 0.75〜1 で明滅させる。編集画面（体験の視点）では明滅させない
      if (o.halo && !reduceMotion && !editor)
        o.halo.material.opacity = 0.875 + 0.125 * Math.sin(t * 2.1 + o.phase);
      if (o.missT !== null) {
        const offset = missShake(o.missT, o.distance);
        o.body.position.set(right.x * offset, 0, right.z * offset);
        o.missT = o.missT < MISS_SECONDS ? o.missT + dt : null;
      }
      if (o.bounce > 0) {
        o.bounce = Math.max(0, o.bounce - dt * 1.8);
        o.mesh.scale.setScalar(1 + 0.45 * Math.sin((1 - o.bounce) * Math.PI));
      }
    }
    linkLine?.update(dt);
    hand.update(dt);
    if (hand.item || photoBusy || infos.isOpen()) lookHint.end();
    lookHint.update(dt, fwd.set(0, 0, -1).applyQuaternion(camera.quaternion));
    scene.updateMatrixWorld();
    infos.update(t);
    // 編集中は見つけた扱いにしない（オブジェクトを選んで動かすため）。写真のプレビューの間も止める（決定 160）。
    // 一覧を読んでいる間に見つかると、クリアのカードが一覧の後ろに出る。説明を読んでいる間は、カードが入れ替わる
    const reading = foundList.isOpen() || infos.isOpen() || (photoView && !photoView.hidden);
    if (features.findGame && !tapOnly && !editor && !reading) {
      // 近づいて見つけるのは歩けるときだけ。開始した位置（と正面をそろえて戻った位置）より近づいたときに限る
      // （最初から近くにある物が、開始しただけで見つからないように）
      if (features.walking) {
        const next = nextItem();
        for (const o of items) {
          if (o.found || !o.holder.visible) continue;
          const at = o.mesh.getWorldPosition(tmpV);
          const wasNear = o.near;
          o.near = hasWalkedUp(at, camera.position, o.startDist);
          // 同じコマで 2 つに近づいたとき、説明を読む前に次の物で入れ替えない。
          // 近くにいることは覚えておく（順番があるとき、閉じたとたんに次の物が見つからないように）
          const finds = walkFinds({ near: o.near, wasNear, ordered, isNext: o === next });
          if (finds && !infos.isOpen()) markFound(o);
        }
      }
      if (!infos.isOpen()) updateGaze(dt);
    }
    if (infos.isOpen()) infoSeenAt = performance.now();
    // 説明を閉じるのは、いつも体験する人の操作
    else if (clearWaits) celebrate(true);
    updateHint(dt);
    sceneChange.update(dt);
    sceneTour?.update(dt);
    ambient?.update(dt, camera.position);
    updateFinale(dt);
    updateRising(dt);
    trail.update(dt);
    fireworks.update(dt);
    sparks.update(dt);
    tapBurst?.update(dt, camera.quaternion, camera.position);
    if (actx && soundOn) {
      updateListener();
      if (features.spatialAudio) {
        const cleared = features.findGame && foundCount === total;
        for (const o of items) {
          // 押していないはずれも、クリアしたら止める（全部見つけた後に音が残らないのは、はずれの無いゲームと同じ）
          if (!o.found && !o.missed && !cleared && isTurn(o) && t > o.nextChime) {
            chime(o);
            o.nextChime = t + 2.8;
          }
        }
      }
    }

    let heading = (cameraYaw() + world.rotation.y) / DEG;
    heading = ((heading % 360) + 360) % 360;
    drawTape(heading);

    if (photoWanted) {
      photoWanted = false;
      shootAtFull();
    } else renderer.render(scene, camera);
    if (editor && baseSettled && !toldDrawn) {
      // 直す前のページと入れ替える合図（docs/specs/editor-steady-view.md）
      toldDrawn = true;
      tellEditor({ type: 'drawn' });
    }
    requestAnimationFrame(loop);
  }

  // ---------- カメラ ----------
  /** カメラを開いて映す。使えれば 'live'、許可を断られたら 'refused'、ほかの理由で使えなければ 'failed' を返す */
  async function openCamera() {
    const video = $('cam');
    camOk = false;
    const result = await openCameraStream(video, () => {
      // display: none の video を再生できないブラウザがあるので、再生の前に外しておく
      document.body.classList.remove('nocam');
    });
    camOk = result === 'live';
    if (!camOk) document.body.classList.add('nocam');
    return result;
  }

  const CAMERA_REFUSED =
    'カメラを使えませんでした。ブラウザの設定でカメラを許可し、ほかのアプリがカメラを使っていないか確かめてから、もう一度押してください。';
  let refusedTimer = null;
  let wantsCam = false;
  let opening = false;
  let lostCam = false; // ほかのアプリが使っているなどで開けなかった。次に戻ったときに試し直す
  let cameBack = false; // 開くのを待つ間に、また別のアプリへ移って戻った
  const cameraStream = () => $('cam')?.srcObject ?? null;
  /** 背景の切り替えの「カメラ」。初めて押したときに許可を求め、端末に切られていたら開き直す */
  async function chooseCamera() {
    wantsCam = true;
    if (opening) return;
    if (!isLive(cameraStream())) {
      const button = $('mCam');
      opening = true;
      camOk = false;
      // 開き直す間も、真っ黒な背景を見せない・撮らせない
      setBg('pano');
      button.disabled = true;
      let result;
      do {
        cameBack = false;
        result = await openCamera();
      } while (result === 'failed' && cameBack);
      button.disabled = false;
      opening = false;
      // 許可を断られたら、「カメラ」を押すまで求め直さない
      lostCam = result === 'failed';
      cameraGuide = camOk ? '' : CAMERA_REFUSED;
      // 読み終えたら景色を隠さない。もう一度押せば、また出る
      clearTimeout(refusedTimer);
      if (!camOk) {
        refusedTimer = setTimeout(() => {
          cameraGuide = '';
          // 撮影の失敗の文は、出し終わるときに案内へ戻るので、途中で消さない
          if (note.textContent !== PHOTO_FAILED) showGuide();
        }, 12000);
      }
      showGuide();
    }
    setBg(camOk ? 'cam' : 'pano');
  }
  onReturn((pressed) => {
    if (opening) {
      if (!pressed) cameBack = true;
      return;
    }
    const next = cameraOnReturn({
      wants: wantsCam,
      stream: cameraStream(),
      lost: lostCam,
      pressed,
    });
    if (next === 'open') chooseCamera().catch((err) => console.error(err));
    const video = $('cam');
    if (next === 'play' && video.paused) video.play().catch((err) => console.warn(err));
  });

  // カメラの無い端末・HTTPS でないページでは、押しても使えないので押せなくする
  async function offerCamera() {
    const button = $('mCam');
    if (!button) return;
    button.disabled = true;
    try {
      const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
      button.disabled = !devices.some((device) => device.kind === 'videoinput');
    } catch (err) {
      console.warn(err);
    }
  }

  // ---------- 開始 ----------
  async function start() {
    const btn = $('go');
    const hadFocus = lpHasFocus();
    btn.disabled = true;
    initAudio(); // 音はボタン操作の直後に準備する必要がある
    keepScreenAwake(); // 画面を点けたままにするのも、許可の答えを待つ前に頼む

    // iPhone はボタン操作の直後にセンサーの許可を求める必要がある（カメラより先に）
    let sensorAllowed = true;
    if (
      window.DeviceOrientationEvent &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      try {
        sensorAllowed = (await DeviceOrientationEvent.requestPermission()) === 'granted';
      } catch (err) {
        console.warn(err);
        sensorAllowed = false;
      }
    }
    if (sensorAllowed) {
      window.addEventListener('deviceorientation', onOrientation);
      if (features.walking) window.addEventListener('devicemotion', onMotion);
    }

    document.body.classList.add('nocam');
    setBg('pano');
    void offerCamera();
    leaveLp(hadFocus);
    stopScenery();
    camera.rotation.set(0, 0, 0);
    startedAt = performance.now();
    // センサーの値が届くのを待つ間も、なぞって見回せるようにする。届けば onOrientation がセンサーに切り替える
    mode = 'drag';
    resize();
    loop();
    loadNextScenes('start');

    showGuide();
    setTimeout(() => {
      if (sensorLive) return;
      sensorGuide = '傾きセンサーを使えないため、ドラッグで見回せます。';
      showGuide();
    }, 1500);
  }

  buildObjects();
  buildLinkLine();

  if (editor?.mode === 'lp') {
    // 直すたびにページを組み直すので、回すとそのたびに正面へ戻って落ち着かない
    showScenery(false);
    // LP の編集は編集画面のプレビューでしか使わないので、書き出したページでは読み込まない
    import('./lp-editor.js')
      .then(({ startLpEditor }) => startLpEditor(editor))
      .catch((err) => console.error(err));
    return;
  }

  // チャット画面の「体験画面」のプレビューは LP を飛ばし、カメラ・センサーの許可を求めずに
  // 360 度背景とドラッグで始める（PC のプレビューで許可のダイアログを出さないため）
  if (
    editor?.mode === 'scene' ||
    new URLSearchParams(window.location.search).get('mode') === 'experience'
  ) {
    if (editor?.view) {
      yaw = editor.view.yaw * DEG;
      pitch = editor.view.pitch * DEG;
    }
    if (editor?.selected != null) selectItem(editor.selected, false);
    document.body.classList.add('nocam');
    const mCam = $('mCam');
    if (mCam) mCam.disabled = true;
    mode = 'drag';
    // 音は利用者の操作の後でないと鳴らせないため、最初に触れたときに準備する
    window.addEventListener('pointerdown', initAudio, { once: true });
    setBg('pano');
    showGuide();
    leaveLp();
    resize();
    if (editor) {
      if (editor.selected != null) faceItem(editor.selected, false);
      window.addEventListener('message', (e) => {
        if (e.source !== window.parent || e.origin !== window.origin) return;
        if (e.data?.source !== 'ar360-editor-host' || e.data.type !== 'select') return;
        const { index, turn: turns } = e.data;
        selectItem(index, false);
        // 3D を動かしている途中なら、指の下から物を逃がさない
        if (index !== null && turns && !down) faceItem(index, true);
      });
      tellEditor({ type: 'ready' });
    }
    loop();
    // 編集画面では全部見つけたことにならないので読まない
    if (!editor) loadNextScenes('start');
    return;
  }

  $('go').addEventListener('click', start);
  // ページの HTML では押せない状態で出し、three.js とこのスクリプトを読み終えてから押せるようにする
  $('go').disabled = false;
  keepStartInView();
  showScenery(!reduceMotion);
}
