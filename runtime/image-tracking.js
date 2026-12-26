// 画像トラッキングの AR のランタイム。8th Wall のオープンソースのエンジン（xr.js・xr-tracking.js）で
// かざす画像を見つけ、その上に部品（動画・画像・3D の形・文字・解説カード・キャラクター・リンクのボタン・
// ページ送り・ナレーション）を重ねる。
// 生成ページの index.html が three.js と一緒に読み込み、startImageTracking(THREE, config) を呼ぶ。
// エンジンの React の部品（activeguild/8thwall-react-three-fiber）の仕組みを、素の three.js に移したもの。
//
// 部品の座標（image フレーム）: かざす画像の中心が原点、画像の幅が 1。x は右・y は上・z は画像の面から手前。
// エンジンの画像のフレームも x・y が画像の面、z が面の法線なので、anchor（画像に合わせて毎フレーム動かす群）の
// 中にそのまま置ける。
import { createAimGuide } from './aim-guide.js';
// 名前を並べて読むと、端末に残った前の ambient.js と組み合わさったとき、足りない名前 1 つでページ全体が始まらない。
// タップの演出で使う絵と並べ替えは、無ければ使わずに動かす
import * as ambientParts from './ambient.js';
import { createPlayback } from './come-back.js';
import { createContextGuard } from './context-lost.js';
import { createFireworks } from './firework-shapes.js';
import { createFoundLight, foundLightColor } from './found-light.js';
import { followFingers } from './hand-fingers.js';
import { startLpCompare } from './lp-compare.js';
import { startLpCountdown } from './lp-countdown.js';
import { revealOnScroll } from './lp-scroll-in.js';
import { startLpShare } from './lp-share.js';
import { coverHud, keepStartInView, leaveLp } from './lp-start-button.js';
import { startOpenOnPhone } from './open-on-phone.js';
import { appearPose, appearSeconds, layerOrder, motionPose, orbitHeading } from './part-appear.js';
import { createPartInfo } from './part-info.js';
import { createPartScratch } from './part-scratch.js';
import { createPartShadow } from './part-shadow.js';
import { createPartHand, TOUCH_AROUND } from './pick-up.js';
import { createPressSound } from './press-sound.js';
import { createSceneSound } from './scene-sound.js';
import {
  addAccents,
  balloonGeometry,
  cakeGeometry,
  carGeometry,
  christmasTreeGeometry,
  darumaGeometry,
  flatGeometry,
  giftGeometry,
  houseGeometry,
  snowmanGeometry,
  treasureChestGeometry,
  trophyGeometry,
} from './shapes.js';
import { createSparkPoints, dotTexture } from './spark-points.js';
import { cameraTrouble, showTrouble } from './start-trouble.js';
import { createStartWait } from './start-wait.js';
import { keepScreenAwake } from './wake-lock.js';

const DEG = Math.PI / 180;
const FONT = '"Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif';

/** エンジン（xr.js と、それが読む xr-tracking.js）の準備を待つ長さ */
const ENGINE_TIMEOUT_MS = 10000;

// 幅がおよそ 1 の形（部品の size を掛けて使う。360 度の形と同じ種類）
const GEOMETRIES = {
  torusKnot: (T) => new T.TorusKnotGeometry(0.33, 0.12, 96, 12),
  icosahedron: (T) => new T.IcosahedronGeometry(0.5, 0),
  octahedron: (T) => new T.OctahedronGeometry(0.5, 0),
  torus: (T) => new T.TorusGeometry(0.36, 0.14, 16, 48),
  dodecahedron: (T) => new T.DodecahedronGeometry(0.5, 0),
  cone: (T) => new T.ConeGeometry(0.5, 1, 5),
  box: (T) => new T.BoxGeometry(0.7, 0.7, 0.7),
  sphere: (T) => new T.SphereGeometry(0.5, 32, 16),
  tetrahedron: (T) => new T.TetrahedronGeometry(0.6, 0),
  heart: (T) => flatGeometry(T, 'heart', 0.9),
  star: (T) => flatGeometry(T, 'star', 0.9),
  crescent: (T) => flatGeometry(T, 'crescent', 0.9),
  gem: (T) => flatGeometry(T, 'gem', 0.9),
  coin: (T) => flatGeometry(T, 'coin', 0.9),
  flower: (T) => flatGeometry(T, 'flower', 0.9),
  arrow: (T) => flatGeometry(T, 'arrow', 0.9),
  fish: (T) => flatGeometry(T, 'fish', 0.9),
  bird: (T) => flatGeometry(T, 'bird', 0.9),
  balloon: (T) => balloonGeometry(T, 1, -0.25),
  gift: (T) => giftGeometry(T, 1, -0.25),
  christmasTree: (T) => christmasTreeGeometry(T, 1, -0.25),
  daruma: (T) => darumaGeometry(T, 1, -0.25),
  cake: (T) => cakeGeometry(T, 1, -0.25),
  treasureChest: (T) => treasureChestGeometry(T, 1, -0.25),
  snowman: (T) => snowmanGeometry(T, 1, -0.25),
  trophy: (T) => trophyGeometry(T, 1, -0.25),
  house: (T) => houseGeometry(T, 1, -0.25),
  car: (T) => carGeometry(T, 1, -0.25),
};

const LINE_SECONDS = 3;
const FIREWORK_INTERVAL = 4;
/** 中心の周りを 1 周する秒数（R24） */
const ORBIT_SECONDS = { slow: 20, normal: 10, fast: 5 };
/** タップの演出の 1 回の粒の数・同時に出せる数・消えるまでの秒数（R25） */
const TAP_BURST = 80;
const TAP_MAX = 640;
const TAP_SECONDS = 2.5;
/** 粒の大きさ（画像の幅を 1 とする）と、ハート・星が透けて消える、寿命の終わりの割合（tap-hearts-stars.md） */
const TAP_SIZES = { confetti: 0.035, sparkle: 0.06, hearts: 0.07, stars: 0.07 };
const TAP_FADE = 0.3;
/** 説明の印のまわりで、押したことにする幅（px） */
const INFO_TOUCH_MARGIN = 22;
/** 押した所から、この幅を超えて動いたらドラッグとみなす（タッチの揺れはよく 8〜10 px ほどある。px） */
const DRAG_PX = 10;
/** 1 フレームで進める時間の上限（秒）。時計と、粒などの動き */
const MAX_ELAPSED = 0.5;
const MAX_STEP = 0.05;

/** 文字を幅に収まるよう 1 文字ずつ折り返す（日本語は単語の区切りが無いため） */
function wrapText(g, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const ch of paragraph) {
      if (line !== '' && g.measureText(line + ch).width > width) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    lines.push(line);
  }
  return lines;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像 ${src} を読み込めませんでした`));
    img.src = src;
  });
}

/** 認識の範囲（target.json の properties）から、画像の向き（体験する人が見る向き）の大きさを出す */
function imageFrame(props) {
  // 横長の画像は、縦長に回した向きで properties が書かれている（isRotated）
  const width = props.isRotated ? props.originalHeight : props.originalWidth;
  const height = props.isRotated ? props.originalWidth : props.originalHeight;
  return { width, height, aspect: height / width };
}

/** プレビューと編集画面の視点の遠さ。はじめと、手で引ける限り */
const VIEW_DISTANCE = 2.3;
const MAX_VIEW_DISTANCE = 4;
const FOV = 60;
const START_ELEVATION = 50 * DEG;

/**
 * 編集画面を開いたときの視点の遠さ。中央のビューが縦に細い窓（768px 前後）では、机に置いた画像の手前の辺まで
 * 横に収まる所へ引く（指では引けないので、はじめから収めておく）
 */
export function editorDistance(viewAspect, imageAspect, elevation) {
  // 画像の横幅 1 に、左右の余白を足した長さの半分
  const half = 0.55;
  const near = (imageAspect / 2) * Math.cos(elevation);
  const fit = half / (Math.tan((FOV / 2) * DEG) * viewAspect) + near;
  return Math.min(MAX_VIEW_DISTANCE, Math.max(VIEW_DISTANCE, fit));
}

/**
 * 押した部品をチャットの画面のプレビューへ知らせる（docs/specs/chat-point-part.md）。受け口は ar360.js と同じ。
 * ほかのファイルと分け合わないのは、前からあるファイルに export を足すと、前のファイルが残った端末で始まらなくなるため
 */
function tellTouch(index) {
  window.dispatchEvent(new CustomEvent('ar-touch-object', { detail: index }));
}

export function startImageTracking(THREE, config) {
  const $ = (id) => document.getElementById(id);
  const note = $('note');
  const aim = createAimGuide({ guide: $('guide'), tips: $('aimTips') });
  const wait = createStartWait($('startWait'));
  const editor = config.editor ?? null;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 3D の準備に失敗して体験を始められない端末でも、共有と、スマホで開くための QR コードは使えるようにする（準備より前に呼ぶ）
  if (!editor) {
    coverHud();
    revealOnScroll();
    startLpShare();
    const { file, showOnPc } = config.target;
    if (showOnPc) void startOpenOnPhone({ target: `./${file}` });
    else void startOpenOnPhone();
  }
  startLpCompare();
  startLpCountdown();

  if (editor?.mode === 'lp') {
    // LP の編集は編集画面のプレビューでしか使わないので、書き出したページでは読み込まない
    import('./lp-editor.js')
      .then(({ startLpEditor }) => startLpEditor(editor))
      .catch((err) => console.error(err));
    return;
  }

  // チャット画面の「体験画面」のプレビュー。カメラを使わず、机に置いた画像の上に中身を出す（R13）
  // parts = 3D の編集画面の中央（同じ机の表示で、部品を選んで動かす。R15）
  const partsEditor = editor?.mode === 'parts';
  // 編集画面は、組み直すたびに登場の動きを流すと見づらいので、登場し終えた姿で止めて出す（「再生」で流す。R19）
  const still = partsEditor && editor.still !== false;
  const preview =
    editor?.mode === 'scene' ||
    partsEditor ||
    new URLSearchParams(window.location.search).get('mode') === 'experience';

  // 点けたままにした画面を元に戻す。3D の準備に失敗したときの案内（showError）からも呼ぶので、その前に置く
  let letScreenSleep = () => {};
  const media = [];
  const playback = createPlayback(play);
  const sceneSound = createSceneSound({
    // 編集画面では、直すたびに組み直して鳴り直すので流さない
    sound: editor ? 'none' : (config.features.ambientSound ?? 'none'),
    media,
    isOn: () => soundOn,
  });

  // ---------- 3D の基本 ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true });
  } catch (err) {
    // WebGL（three.js は WebGL2 が要る）を作れないと例外になる。開始ボタンの準備より前なので、
    // ここで受け取らないとボタンが押せないまま何も出ない。押したら（プレビューはすぐに）理由を出す
    console.error(err);
    const refuse = () => {
      leaveLp();
      showError('unsupported');
    };
    if (preview) {
      // プレビューは LP を出さない（LP は画面全体を覆い、理由の文を隠す）
      document.body.classList.add('desk');
      refuse();
      return;
    }
    $('go').addEventListener('click', refuse);
    $('go').disabled = false;
    keepStartInView();
    return;
  }
  if (!editor) {
    const context = createContextGuard();
    context.watch($('gl'));
    // カメラの映像を描くエンジンは、描画の準備を始めに 1 回しかしない
    context.watch($('xr'), { heals: false });
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1000);
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x2a3a5a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1, 3, 2);
  scene.add(sun);

  // 画像に合わせて動かす群。中は image フレーム
  const anchor = new THREE.Group();
  anchor.visible = false;
  scene.add(anchor);
  const partShadow = createPartShadow(THREE, anchor);

  // ---------- 音・動画 ----------
  let soundOn = true;
  // three.js の読み込み（TextureLoader）を通らない画像・動画も、読み終わるまで編集画面への知らせ（drawn）を待たせる
  function countLoading(name, done) {
    THREE.DefaultLoadingManager.itemStart(name);
    done.finally(() => THREE.DefaultLoadingManager.itemEnd(name));
  }
  // 流せない動画は、コマの知らせが来ない。待たせ続けないよう、断られたときに待つのをやめる
  const withoutFrame = new WeakMap();
  function makeVideo(file, loop) {
    const video = document.createElement('video');
    video.src = file;
    video.loop = loop;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.muted = preview;
    if (partsEditor) {
      const firstFrame = new Promise((resolve) => {
        // THREE.VideoTexture は、使えるブラウザではこの知らせで絵を貼る。loadeddata では、まだ貼られていないことがある
        if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(resolve);
        else video.addEventListener('loadeddata', resolve, { once: true });
        video.addEventListener('error', resolve, { once: true });
        withoutFrame.set(video, () => {
          // 大きさが分かって板が置かれるまでは待つ
          if (video.readyState >= HTMLMediaElement.HAVE_METADATA) resolve();
          else video.addEventListener('loadedmetadata', resolve, { once: true });
        });
      });
      countLoading(file, firstFrame);
    }
    media.push(video);
    playback.watch(video);
    return video;
  }
  function makeAudio(file) {
    const audio = new Audio(file);
    audio.preload = 'auto';
    audio.muted = preview;
    media.push(audio);
    playback.watch(audio);
    return audio;
  }
  // 動画の後に出す部品を出す処理（setupAfterVideo が入れる）
  let revealAfterVideo = null;
  function play(el) {
    el.play().catch((err) => {
      console.warn(err);
      // 動画を流せない（自動再生を断られた・形式に対応していない）と ended が来ない。動画の後に出すリンクなどが
      // 出ないままにならないよう、すぐに出す。AbortError は見失って止めただけなので出さない
      const cannotPlay = err?.name === 'NotAllowedError' || err?.name === 'NotSupportedError';
      if (cannotPlay) withoutFrame.get(el)?.();
      if (!cannotPlay || el !== videoPart?.media) return;
      // 後に出す声と、押して流し直した動画の音が重ならないようにする
      if (parts.some((part) => part.waiting && part.media)) playback.drop(el);
      revealAfterVideo?.();
    });
  }
  const pressSound = createPressSound({
    sound: config.features.tapSound ?? 'none',
    media,
    isOn: () => soundOn,
  });
  // プレビューには開始ボタンが無い
  if (preview) window.addEventListener('pointerup', () => sceneSound.start(), { once: true });
  $('snd')?.addEventListener('click', () => {
    soundOn = !soundOn;
    for (const el of media) el.muted = preview || !soundOn;
    pressSound.update();
    if (preview) sceneSound.start();
    sceneSound.switched();
    $('snd').setAttribute('aria-pressed', String(soundOn));
    // ファイルを置き直している間などは、名前の span の無い前のページと組み合わさる
    ($('snd').querySelector('span') ?? $('snd')).textContent = soundOn ? '音あり' : '音なし';
  });

  // ---------- 手に取って見る・押すと出る説明 ----------
  const dock = document.querySelector('.hud-bottom');
  // 編集画面では、押すのは部品を選ぶため
  const hand =
    config.features.pickUp && !partsEditor
      ? createPartHand(THREE, { camera, anchor, dock, instant: reduceMotion })
      : null;
  const infos = createPartInfo(THREE, {
    camera,
    anchor,
    dock,
    viewport: () => ({ width: window.innerWidth, height: window.innerHeight }),
    reduceMotion,
    // 編集画面では、押すのは部品を選ぶため
    showHint: !partsEditor,
    isShown: () => anchor.visible && !hand?.isHolding(),
  });

  // ---------- 部品 ----------
  const parts = [];
  const clickable = [];
  let videoPart = null;

  function canvasTexture(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  /** 板（幅 1・高さ aspect）を作る */
  function board(material, aspect) {
    return new THREE.Mesh(new THREE.PlaneGeometry(1, aspect), material);
  }

  /** 透ける所を除いて、奥行きだけを書く板。塗り重ねる板そのものに書かせると、重ねた板の透明な所が下の板に穴を開ける */
  function seal(mesh) {
    const { material } = mesh;
    const { side } = material;
    // 透ける物の列に入れて、色を塗った後に描く
    const common = { side, transparent: true, colorWrite: false };
    const twin = new THREE.Mesh(
      mesh.geometry,
      material.isShaderMaterial
        ? new THREE.ShaderMaterial({
            ...common,
            uniforms: material.uniforms,
            vertexShader: CHROMA_VERTEX,
            fragmentShader: CHROMA_FRAGMENT,
          })
        : new THREE.MeshBasicMaterial({ ...common, map: material.map, alphaTest: 0.1 }),
    );
    // 押した所の判定は、元の板だけで見る
    twin.raycast = () => {};
    mesh.add(twin);
    return { mesh, twin };
  }

  const inAnchor = new THREE.Matrix4();
  const sortPoint = new THREE.Vector3();
  const sight = new THREE.Vector3();
  /** 描く順を、anchor の中の点 (x, y, z) の遠近で決めさせる（透ける物は boundingSphere の中心の遠い順に描かれる） */
  function sortAt(mesh, x, y, z) {
    const { center, radius } = mesh.geometry.boundingSphere;
    inAnchor.copy(mesh.matrixWorld).invert().multiply(anchor.matrixWorld);
    sortPoint.set(x, y, z).applyMatrix4(inAnchor);
    mesh.boundingSphere ??= new THREE.Sphere();
    // 画面の外かどうかもこの球で決まるので、ずらした分だけ広げて、見えている部品が消えないようにする
    mesh.boundingSphere.set(sortPoint, radius + sortPoint.distanceTo(center));
  }

  /** 板の高さは読み込むまで分からないので、決まるたびに、重なりと塗る順を決め直す。
   * 編集画面の止めた表示や、動きを減らす設定の端末でも、重なりの上下は動くときと同じにする */
  function layAgain() {
    const placed = parts.map(({ spec, place }) => ({ ...spec, span: place.span ?? place.height }));
    parts.forEach(({ place }, i) => {
      place.layer = layerOrder(placed, placed[i]);
      if (place.layer && place.seals.length === 0) place.seals = place.meshes.map(seal);
    });
  }

  /** 塗り重ねる板の描く順を決める。laid でなければ、ほかの部品と同じに描く */
  function layBoards({ holder, layer, seals }, laid) {
    let toCamera = 1;
    if (laid && layer.at) {
      holder.updateWorldMatrix(true, true);
      // 遠近はカメラの向く方向で比べられるので、低い所から見上げるように向けると、画像から離れるほど奥になる
      camera
        .getWorldDirection(sight)
        .transformDirection(inAnchor.copy(anchor.matrixWorld).invert());
      toCamera = sight.z > 0 ? -1 : 1;
    }
    for (const { mesh, twin } of seals) {
      mesh.material.depthWrite = !laid;
      mesh.renderOrder = 0;
      twin.visible = laid;
      twin.material.map = mesh.material.map;
      if (!laid) continue;
      const { at, color, depth } = layer;
      if (at) {
        sortAt(mesh, at.x, at.y, at.z + color * toCamera);
        sortAt(twin, at.x, at.y, at.z + depth * toCamera);
        twin.renderOrder = 0;
      } else {
        mesh.renderOrder = color;
        twin.renderOrder = depth;
      }
    }
  }

  /**
   * 部品の置き場所を作る。holder（位置）→ entrance（登場の動き）→ tilt（起こす角度）→ body（大きさ）の順に入れる。
   * 部品は中心を置き場所に合わせ、起こした分だけ浮かせて、いちばん低い所が画像の面に着くようにする
   * （起こした板の下半分が画像の裏に沈むと、画像に重ねた動画に隠れる）
   */
  function placement(spec) {
    const holder = new THREE.Group();
    holder.position.set(spec.x, spec.y, spec.z);
    const tilt = new THREE.Group();
    // 板の向き（法線 +z）を x 軸まわりに起こす。90 度で法線が -y（画像を下の辺から見る人の方）を向く
    tilt.rotation.x = spec.tilt * DEG;
    // 登場の動きは別の群で動かす（編集画面のギズモは holder・tilt・body の値を設定として読む）
    const entrance = new THREE.Group();
    entrance.add(tilt);
    holder.add(entrance);
    const body = new THREE.Group();
    body.scale.setScalar(spec.size);
    tilt.add(body);
    anchor.add(holder);
    const place = {
      holder,
      entrance,
      tilt,
      body,
      /** 立体の中心の高さと頂点（幅 1 の単位。part-appear.js の solid）。板は null */
      solid: null,
      /** 中身の高さ（幅 1 の単位）。画像などは読み込むまで決まらない */
      height: undefined,
      /** 重なりを見るときの縦の広がり。中身の高さと違うときだけ入れる */
      span: undefined,
      meshes: [],
      /** 寝かせて重ねた板を塗る順（part-appear.js の layerOrder）と、その奥行きだけを書く板 */
      layer: null,
      seals: [],
      /** 中身（幅 1 の単位で高さ height）を置く。solid は立体（寝かせられないので、いつも高さの半分を浮かせる）の寸法（low は下の端の高さ） */
      put(object, height, solid = null) {
        const lift = solid ? 0.5 : Math.sin(spec.tilt * DEG);
        tilt.position.z = (height / 2) * lift * spec.size;
        body.add(object);
        object.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry.computeBoundingSphere();
          place.meshes.push(o);
        });
        place.height = height;
        place.solid = solid;
        partShadow.add(spec, place);
        layAgain();
      },
    };
    return place;
  }

  function addPart(spec, build) {
    const place = placement(spec);
    const part = {
      spec,
      place,
      shown: false,
      // 登場の動きが終わったか
      settled: false,
      // 銀色の面で隠れているか（part-scratch.js）
      // 画像を読み終えて面を敷くまでの間に、説明を出さないよう、始めから隠れたことにする
      covered: scratch !== null && spec.scratch === true,
      // 待ち時間のあと、出す時刻（待っていなければ null）
      dueAt: null,
      // 声・動画を流し始めたか（終わったものは、見つけ直しても流し直さない）
      mediaStarted: false,
      appearAt: 0,
      update: null,
      materials: [],
      // 同じ動きの部品の中での番号（動きをずらすため）
      motionOrder: parts.filter((other) => other.spec.motion === spec.motion).length,
    };
    // 動画が終わるまで出さない部品は、見つけても動画の ended まで隠しておく
    part.waiting = spec.afterVideo === true && !still;
    place.holder.visible = false;
    build(part, place);
    parts.push(part);
    layAgain();
    return part;
  }

  /** 登場の仕方のため、透明度を持たせる */
  function track(part, material) {
    material.transparent = true;
    material.userData.baseOpacity = material.opacity;
    // 先に描かれたとき、透明な所の奥行きが、後ろに見える部品へ穴を開けないようにする
    material.alphaTest = 0.01;
    part.materials.push(material);
    return material;
  }

  function buildVideo(spec, part, place, aspectOfImage) {
    const video = makeVideo(spec.file, preview || spec.loop);
    const tex = new THREE.VideoTexture(video);
    tex.colorSpace = THREE.SRGBColorSpace;
    const material = track(part, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    // 回りながら現れる間は裏も向く。表だけだと途中で消える
    if (spec.appear === 'spin') material.side = THREE.DoubleSide;
    part.media = video;
    videoPart = part;
    if (spec.fitImage) {
      // 画像全体にぴったり重ねる（置き場所は使わない）
      place.holder.position.set(0, 0, 0);
      place.tilt.rotation.x = 0;
      place.body.scale.setScalar(1);
      // 画像の面に貼る。面に寝かせたほかの部品と同じ高さでも隠さないよう、奥行きだけを少し奥にずらす
      // （奥行きは残すので、画像の裏にある紙吹雪などは隠れたまま）
      material.polygonOffset = true;
      material.polygonOffsetFactor = 1;
      // 正面から見ると傾きの分が 0 になるので、units で数段ずらす（1 段だと同じ面の部品とちらつく）
      material.polygonOffsetUnits = 4;
      // 部品の材質はどれも半透明として後から描かれ、中心の遠い順に並ぶ。面に寝かせた部品が先に描かれると、
      // その透明な所（文字の板の地・角丸の外）が奥行きを残して動画に穴を開けるので、動画を先に描く
      const screen = board(material, aspectOfImage());
      screen.renderOrder = -5;
      place.body.add(screen);
      return;
    }
    video.addEventListener(
      'loadedmetadata',
      () => {
        const aspect = video.videoHeight / video.videoWidth || 9 / 16;
        place.put(board(material, aspect), aspect);
      },
      { once: true },
    );
  }

  function buildImage(spec, part, place) {
    new THREE.TextureLoader().load(
      spec.file,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const aspect = tex.image.height / tex.image.width;
        const material = track(part, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        material.side = THREE.DoubleSide;
        if (spec.scratch) scratch?.lay(part, material);
        place.put(board(material, aspect), aspect);
      },
      undefined,
      (err) => {
        console.warn(err);
        part.covered = false;
      },
    );
  }

  /** 起き上がる動きに使う、立体の中心の高さと頂点（飾りも含む） */
  function solidShape(mesh) {
    const box = new THREE.Box3().setFromObject(mesh);
    const center = (box.max.y + box.min.y) / 2;
    const points = [];
    const at = new THREE.Vector3();
    mesh.traverse((o) => {
      const position = o.geometry?.attributes.position;
      for (let i = 0; i < (position?.count ?? 0); i++) {
        at.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld);
        points.push(at.y - center, at.z);
      }
    });
    return { center, low: box.min.y, points };
  }

  function buildShape(spec, part, place) {
    const color = new THREE.Color(spec.color);
    const material = track(
      part,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.1,
        emissive: color,
        emissiveIntensity: 0.15,
      }),
    );
    const mesh = new THREE.Mesh(GEOMETRIES[spec.shape](THREE), material);
    for (const accent of addAccents(THREE, mesh, spec.color)) track(part, accent.material);
    const solid = solidShape(mesh);
    // 形は画像の面に立てて見せる（形の上は image フレームの z）
    const holder = new THREE.Group();
    holder.rotation.x = Math.PI / 2 - spec.tilt * DEG;
    holder.add(mesh);
    place.put(holder, 1, solid);
    if (spec.spin) {
      part.update = (dt) => {
        if (reduceMotion) return;
        // 見つけ直したとき、横を向いたまま寝た姿から起きると画像に沈むので、起き終えるまで正面を向ける
        if (spec.appear === 'stand' && !part.settled) mesh.rotation.y = 0;
        else mesh.rotation.y += dt * 0.9;
      };
    } else if (spec.orbit && !reduceMotion) {
      // 止めた表示では、ギズモで動かしている間も、いまの位置に合わせる
      const speed = still ? 0 : (Math.PI * 2) / ORBIT_SECONDS[spec.orbit];
      part.update = (_, now) => {
        const { x, y } = still ? place.holder.position : spec;
        mesh.rotation.y = orbitHeading(spec, { x, y, speed, shownFor: now - part.appearAt });
      };
    }
  }

  function textCanvas(text, color) {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const size = 96;
    g.font = `700 ${size}px ${FONT}`;
    const w = Math.ceil(g.measureText(text).width) + 48;
    c.width = w;
    c.height = size + 48;
    g.font = `700 ${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // カメラの映像の上でも読めるよう、縁取りを付ける
    g.lineWidth = 14;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.strokeText(text, w / 2, c.height / 2);
    g.fillStyle = color;
    g.fillText(text, w / 2, c.height / 2);
    return c;
  }

  function buildText(spec, part, place) {
    const draw = () => textCanvas(spec.text, spec.color);
    const c = draw();
    const aspect = c.height / c.width;
    const material = track(
      part,
      new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false }),
    );
    material.side = THREE.DoubleSide;
    if (spec.scratch) scratch?.lay(part, material, draw);
    place.put(board(material, aspect), aspect);
  }

  /**
   * 押せる板。buttons は板の上の範囲（0〜1 の割合、上が 0・左が 0。left・right を省くと横いっぱい）と、
   * 押したときに開く URL か、行う処理（action）
   */
  function makeClickable(mesh, buttons) {
    mesh.userData.buttons = buttons;
    clickable.push(mesh);
  }

  async function buildCard(spec, part, place) {
    const W = 1024;
    const pad = 56;
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const image = spec.file ? await loadImage(spec.file).catch(() => null) : null;
    g.font = `700 64px ${FONT}`;
    const heading = wrapText(g, spec.heading, W - pad * 2);
    g.font = `400 40px ${FONT}`;
    const text = spec.text === '' ? [] : wrapText(g, spec.text, W - pad * 2);
    const imageH = image ? Math.round(((W - pad * 2) * image.height) / image.width) : 0;
    const buttonH = 96;
    const H =
      pad +
      heading.length * 80 +
      (text.length > 0 ? 16 + text.length * 56 : 0) +
      (image ? 32 + imageH : 0) +
      spec.links.length * (buttonH + 20) +
      (spec.links.length > 0 ? 24 : 0) +
      pad;
    c.width = W;
    c.height = H;
    g.fillStyle = spec.color;
    roundRect(g, 0, 0, W, H, 48);
    g.fill();
    let y = pad;
    g.fillStyle = spec.textColor;
    g.textBaseline = 'top';
    g.font = `700 64px ${FONT}`;
    for (const line of heading) {
      g.fillText(line, pad, y);
      y += 80;
    }
    if (text.length > 0) {
      y += 16;
      g.font = `400 40px ${FONT}`;
      for (const line of text) {
        g.fillText(line, pad, y);
        y += 56;
      }
    }
    if (image) {
      y += 32;
      g.save();
      roundRect(g, pad, y, W - pad * 2, imageH, 24);
      g.clip();
      g.drawImage(image, pad, y, W - pad * 2, imageH);
      g.restore();
      y += imageH;
    }
    if (spec.links.length > 0) y += 24;
    const buttons = [];
    for (const link of spec.links) {
      roundRect(g, pad, y, W - pad * 2, buttonH, buttonH / 2);
      g.fillStyle = spec.textColor;
      g.fill();
      g.fillStyle = spec.color;
      g.font = `700 40px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(link.label, W / 2, y + buttonH / 2);
      g.textAlign = 'left';
      g.textBaseline = 'top';
      buttons.push({ top: y / H, bottom: (y + buttonH) / H, url: link.url });
      y += buttonH + 20;
    }
    const aspect = H / W;
    const material = track(
      part,
      new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false }),
    );
    material.side = THREE.DoubleSide;
    const mesh = board(material, aspect);
    makeClickable(mesh, buttons);
    place.put(mesh, aspect);
  }

  function buildLink(spec, part, place) {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    c.width = 768;
    c.height = 192;
    roundRect(g, 8, 8, 752, 176, 88);
    g.fillStyle = spec.color;
    g.fill();
    g.fillStyle = spec.textColor;
    g.font = `700 72px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(spec.label, 384, 100, 680);
    const aspect = c.height / c.width;
    const material = track(
      part,
      new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false }),
    );
    material.side = THREE.DoubleSide;
    const mesh = board(material, aspect);
    makeClickable(mesh, [{ top: 0, bottom: 1, url: spec.url }]);
    place.put(mesh, aspect);
  }

  /** ページ送り（R22）。板の形は 1 枚目の比で決め、ほかの画像は白い地に全体が入るよう縮めて出す */
  async function buildSlides(spec, part, place) {
    const images = await Promise.all(
      spec.files.map((file) =>
        loadImage(file).catch((err) => {
          console.warn(err);
          return null;
        }),
      ),
    );
    const first = images[0];
    const W = 1024;
    // 極端に細長い画像でもボタンと番号が収まる形にする
    const ratio = first ? Math.min(2, Math.max(0.5, first.height / first.width)) : 1;
    const H = Math.round(W * ratio);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d');
    const tex = canvasTexture(c);
    const R = 60;
    const edge = 20;
    let index = 0;
    const last = images.length - 1;
    function arrow(cx, dir, enabled) {
      g.globalAlpha = enabled ? 1 : 0.3;
      g.beginPath();
      g.arc(cx, H / 2, R, 0, Math.PI * 2);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fill();
      g.beginPath();
      g.moveTo(cx + dir * 24, H / 2);
      g.lineTo(cx - dir * 16, H / 2 - 26);
      g.lineTo(cx - dir * 16, H / 2 + 26);
      g.closePath();
      g.fillStyle = '#FFFFFF';
      g.fill();
      g.globalAlpha = 1;
    }
    function draw() {
      g.fillStyle = '#FFFFFF';
      g.fillRect(0, 0, W, H);
      const image = images[index];
      if (image) {
        const scale = Math.min(W / image.width, H / image.height);
        const w = image.width * scale;
        const h = image.height * scale;
        g.drawImage(image, (W - w) / 2, (H - h) / 2, w, h);
      }
      arrow(edge + R, -1, index > 0);
      arrow(W - edge - R, 1, index < last);
      const label = `${index + 1} / ${images.length}`;
      // 板を小さく置いても（大きさ 0.5・スマホの幅）数字を読める大きさにする
      g.font = `700 64px ${FONT}`;
      const lw = g.measureText(label).width + 72;
      roundRect(g, (W - lw) / 2, H - 116, lw, 96, 48);
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, W / 2, H - 66);
      tex.needsUpdate = true;
    }
    // 端では送らない（R22。見失っても開いていたページのまま）
    const turn = (step) => {
      const next = index + step;
      if (next < 0 || next > last) return;
      index = next;
      draw();
    };
    draw();
    const material = track(part, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    material.side = THREE.DoubleSide;
    const mesh = board(material, ratio);
    const span = (2 * R + 2 * edge) / W;
    const rows = { top: (H / 2 - R - edge) / H, bottom: (H / 2 + R + edge) / H };
    makeClickable(mesh, [
      { ...rows, left: 0, right: span, action: () => turn(-1) },
      { ...rows, left: 1 - span, right: 1, action: () => turn(1) },
    ]);
    place.put(mesh, ratio);
  }

  /** ナレーション（R21）。声だけで、画面には何も出さない */
  function buildNarration(spec, part) {
    part.media = makeAudio(spec.file);
  }

  function bubbleCanvas(text) {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const W = 768;
    g.font = `700 52px ${FONT}`;
    const lines = wrapText(g, text, W - 96);
    const H = 48 + lines.length * 68 + 48 + 40;
    c.width = W;
    c.height = H;
    g.fillStyle = 'rgba(251,247,239,0.96)';
    roundRect(g, 4, 4, W - 8, H - 48, 48);
    g.fill();
    // 吹き出しのしっぽ
    g.beginPath();
    g.moveTo(W / 2 - 36, H - 46);
    g.lineTo(W / 2, H - 6);
    g.lineTo(W / 2 + 36, H - 46);
    g.fill();
    g.fillStyle = '#14213D';
    g.font = `700 52px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    lines.forEach((line, i) => {
      g.fillText(line, W / 2, 48 + i * 68);
    });
    return c;
  }

  // グリーンバックの緑を抜く。テクスチャは色空間を変えずに読み、そのまま出す（変換すると二重になる）
  const CHROMA_VERTEX = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const CHROMA_FRAGMENT = `uniform sampler2D map; uniform float opacity; varying vec2 vUv;
void main() {
  vec4 c = texture2D(map, vUv);
  float green = c.g - max(c.r, c.b);
  float alpha = 1.0 - smoothstep(0.06, 0.22, green);
  c.g = min(c.g, max(c.r, c.b) + 0.02);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(c.rgb, alpha * opacity);
}`;

  function buildCharacter(spec, part, place) {
    if (spec.media === 'greenScreen') {
      const video = makeVideo(spec.file, true);
      const material = new THREE.ShaderMaterial({
        uniforms: { map: { value: new THREE.VideoTexture(video) }, opacity: { value: 1 } },
        vertexShader: CHROMA_VERTEX,
        fragmentShader: CHROMA_FRAGMENT,
        transparent: true,
        side: THREE.DoubleSide,
      });
      // 押した所が緑で消えているかを見るため（part-info.js）
      material.userData.greenScreen = video;
      // ShaderMaterial の透明度は uniform で持つ
      Object.defineProperty(material, 'opacity', {
        get: () => material.uniforms.opacity.value,
        set: (v) => {
          material.uniforms.opacity.value = v;
        },
      });
      track(part, material);
      part.media = video;
      video.addEventListener(
        'loadedmetadata',
        () => {
          const aspect = video.videoHeight / video.videoWidth || 16 / 9;
          place.put(board(material, aspect), aspect);
        },
        { once: true },
      );
      return;
    }
    const voice = spec.voice ? makeAudio(spec.voice) : null;
    part.media = voice;
    const figure = new THREE.Group();
    const bubbles = spec.lines.map((line) => {
      const c = bubbleCanvas(line);
      const material = track(
        part,
        new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false }),
      );
      material.side = THREE.DoubleSide;
      const mesh = board(material, c.height / c.width);
      mesh.scale.setScalar(0.9);
      mesh.userData.noShadow = true;
      mesh.visible = false;
      return { mesh, aspect: (c.height / c.width) * 0.9 };
    });
    new THREE.TextureLoader().load(
      spec.file,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const aspect = tex.image.height / tex.image.width;
        const material = track(part, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        material.side = THREE.DoubleSide;
        const mesh = board(material, aspect);
        figure.add(mesh);
        for (const b of bubbles) {
          b.mesh.position.y = aspect / 2 + b.aspect / 2 + 0.05;
          figure.add(b.mesh);
        }
        // 吹き出しは頭の上に出る。中心から上下に同じだけ広がるとみなす
        place.span = aspect + 2 * Math.max(0, ...bubbles.map((b) => b.aspect + 0.05));
        place.put(figure, aspect);
        part.figure = mesh;
      },
      undefined,
      (err) => console.warn(err),
    );
    let talking = 0;
    part.update = (dt, time) => {
      if (part.figure && !reduceMotion) {
        // 弾むように動く（上下と、着地の少しのつぶれ）
        const hop = Math.abs(Math.sin(time * 3.2));
        part.figure.position.y = hop * 0.06;
        part.figure.scale.set(1 + (1 - hop) * 0.04, 1 - (1 - hop) * 0.04, 1);
      }
      if (bubbles.length === 0) return;
      // 見失っている間は進めない（見つけ直したら止めた所から続ける。動画・声と同じ）
      if (found) talking += dt;
      // 声があれば声の長さを吹き出しの数で分け、無ければ 1 つ 3 秒ずつ出す（最後の吹き出しは出したまま）
      const per =
        voice && Number.isFinite(voice.duration) && voice.duration > 0
          ? voice.duration / bubbles.length
          : LINE_SECONDS;
      // 声が流れ始めたら声の位置に合わせる（見失って止めている間も、止めた位置のまま）
      const at = voice && voice.currentTime > 0 ? voice.currentTime : talking;
      const index = Math.min(bubbles.length - 1, Math.floor(at / per));
      bubbles.forEach((b, i) => {
        b.mesh.visible = i === index;
      });
    };
  }

  function aspectOfImage() {
    return frame ? frame.aspect : 1;
  }

  // ---------- 周囲の演出・花火 ----------
  /**
   * 光る粒（足して明るくする粒）を、キャンバスの透明度を変えずに足す。キャンバスは透明で、後ろのカメラの映像に
   * 重ねて見せるため、普通の足し方だと消えかけの暗い粒が不透明な黒い点になる
   */
  function keepAlpha(material) {
    material.blending = THREE.CustomBlending;
    material.blendEquation = THREE.AddEquation;
    material.blendSrc = THREE.SrcAlphaFactor;
    material.blendDst = THREE.OneFactor;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
  }

  // 周囲の演出は人の周り（半径 2〜12 m・高さ -1.6〜8 m）を満たす作りなので、縮めて画像の周りに置く
  const AMBIENT_SCALE = 0.08;
  const ambient = ambientParts.createAmbient(THREE, config.features.ambient, {
    reduceMotion,
    place: 'image',
  });
  const ambientHolder = new THREE.Group();
  const {
    lift,
    stretch,
    spread = 1,
  } = ambientParts.placeAroundImage?.(config.features.ambient?.type) ?? {
    lift: -0.2,
    stretch: 1,
  };
  const wide = AMBIENT_SCALE * spread;
  ambientHolder.scale.set(wide, AMBIENT_SCALE * stretch, wide);
  ambientHolder.position.set(0, lift, 0);
  anchor.add(ambientHolder);
  const pointMaterials = [];
  if (ambient) {
    ambientHolder.add(ambient.object);
    // 粒（Points）の大きさは群の縮尺が掛からないので、画像の写る大きさに合わせて毎フレーム直す
    ambient.object.traverse((o) => {
      if (o.material?.blending === THREE.AdditiveBlending) keepAlpha(o.material);
      if (o.isPoints) {
        pointMaterials.push({ material: o.material, base: o.material.size, scale: AMBIENT_SCALE });
      }
    });
  }

  // 画像は壁にも机にもあり、どちらが空かは分からない。粒の演出は画面に正対して、いつも画面の上を向いて見えるので、
  // 立体のランタンの頭・蝶の背中も画面の上へ向ける（画像の上の辺へ向けると、机に置いた画像で横倒しに見える）
  // 上の向きだけでなくカメラの向きをそのまま渡す（上だけから姿勢を作ると、上がちょうど逆を向く所で向きが定まらず、
  // 少しの揺れで蝶の群れが一斉に回る）
  const facing = new THREE.Quaternion();
  const seen = new THREE.Quaternion();
  function viewFacing() {
    ambientHolder.getWorldQuaternion(facing).invert();
    return facing.multiply(camera.getWorldQuaternion(seen));
  }

  // 花火の粒（image フレーム）
  const FW_MAX = 1600;
  const FW_SIZE = 0.05;
  const FW_SPEED = 0.45;
  const PARK = -1000;
  // 画像にぴったり重ねた動画（-5）の後、周囲の演出（ランタンのにじみが -3）とほかの部品の前に描く。
  // 文字やカード、手前の演出を塗りつぶさないようにする
  const FW_ORDER = -4;
  const fwPoints = createSparkPoints(THREE, FW_MAX, FW_SIZE, { order: FW_ORDER, hot: true });
  const { pos: fwPos } = fwPoints;
  const fwVel = new Float32Array(FW_MAX * 3);
  const fwLife = new Float32Array(FW_MAX);
  const fwMax = new Float32Array(FW_MAX);
  const fwFall = new Float32Array(FW_MAX);
  const nextShape = createFireworks(Math.random, config.features.fireworkColors);
  anchor.add(fwPoints.object);
  pointMaterials.push({ material: fwPoints.object.material, base: FW_SIZE, scale: 1 });
  let fwNext = 0;
  const fwColor = new THREE.Color();

  function firework() {
    // 画像の上（手前に浮かせた所）で開く
    const center = {
      x: (Math.random() - 0.5) * 0.8,
      y: 0.1 + Math.random() * 0.5,
      z: 0.3 + Math.random() * 0.3,
    };
    const { color, sparks } = nextShape.next();
    fwColor.setHex(color);
    for (const spark of sparks) {
      const i = fwNext;
      fwNext = (fwNext + 1) % FW_MAX;
      fwVel.set([spark.x * FW_SPEED, spark.y * FW_SPEED, spark.z * FW_SPEED], i * 3);
      // ところどころ白くきらめかせる
      fwPoints.light(i, center, fwColor, Math.random() < 0.15 ? 1 : 0);
      fwLife[i] = 1.6 * spark.life;
      fwMax[i] = fwLife[i];
      fwFall[i] = 0.25 * spark.fall;
    }
  }
  function updateFireworks(dt) {
    const drag = 0.35 ** dt;
    for (let i = 0; i < FW_MAX; i++) {
      if (fwLife[i] <= 0) continue;
      fwLife[i] -= dt;
      const j = i * 3;
      fwVel[j] *= drag;
      // 画像の下（-y）へ落ちる
      fwVel[j + 1] = fwVel[j + 1] * drag - fwFall[i] * dt;
      fwVel[j + 2] *= drag;
      fwPos[j] += fwVel[j] * dt;
      fwPos[j + 1] += fwVel[j + 1] * dt;
      fwPos[j + 2] += fwVel[j + 2] * dt;
      fwPoints.fade(i, fwLife[i] > 0 ? (fwLife[i] / fwMax[i]) ** 1.4 : 0);
      if (fwLife[i] <= 0) fwPoints.park(i);
    }
    fwPoints.commit();
  }
  const fireworkTimers = [];
  let nextFirework = 0;
  // 編集画面の止めた表示では上げない（打つたびに組み直して上がると見づらい。「再生」で流す。決定 58）
  const fireworksOn = config.features.fireworks && !still;
  /** lead は、見つけたときの光が出てから上げ始めるまでの秒数 */
  function startFireworks(time, lead) {
    if (!fireworksOn) return;
    // 見つけたときに 3 発、見えている間は 4 秒ごとに 1 発（決定 28）
    for (let k = 0; k < 3; k++)
      fireworkTimers.push(setTimeout(firework, lead * 1000 + 200 + k * 450));
    nextFirework = time + lead + FIREWORK_INTERVAL;
  }
  function stopFireworks() {
    for (const t of fireworkTimers.splice(0)) clearTimeout(t);
  }

  // ---------- タップの演出（R25） ----------
  const tap =
    config.features.tap && config.features.tap.type !== 'none' ? config.features.tap : null;
  let burst = () => {};
  let updateTap = () => {};
  if (tap) {
    const sparkle = tap.type === 'sparkle';
    // 絵の粒（ハート・星）は、色の 4 つ目（不透明度）で消す。三つ組で渡すと three.js は不透明度を読まない
    const picture = tap.type === 'hearts' || tap.type === 'stars';
    const stride = picture ? 4 : 3;
    const size = TAP_SIZES[tap.type];
    const pos = new Float32Array(TAP_MAX * 3);
    for (let i = 0; i < TAP_MAX; i++) pos[i * 3 + 2] = PARK;
    const col = new Float32Array(TAP_MAX * stride);
    const base = new Float32Array(TAP_MAX * 3);
    const vel = new Float32Array(TAP_MAX * 3);
    const life = new Float32Array(TAP_MAX);
    const span = new Float32Array(TAP_MAX);
    const phase = new Float32Array(TAP_MAX);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, stride));
    // きらめきは光る丸い粒、紙吹雪は色のままの四角い粒、ハート・星は色のままの絵
    const material = new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: sparkle || picture,
      depthWrite: !(sparkle || picture),
      ...(sparkle ? { map: dotTexture(THREE) } : {}),
      ...(picture ? { map: ambientParts.POINT_TEXTURES?.[tap.type]?.(THREE) ?? null } : {}),
    });
    if (sparkle) keepAlpha(material);
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    if (picture) ambientParts.sortBeforeRender?.(THREE, points, TAP_MAX);
    if (!material.depthWrite) {
      // 奥行きを書かないので、部品（0 以下）と周囲の演出のホタル（1）の後に描く。先だと、手前を降る粒が
      // 後から描く部品に塗りつぶされ、奥のホタルの光が粒の上に重なる
      points.renderOrder = 2;
    }
    anchor.add(points);
    pointMaterials.push({ material, base: size, scale: 1 });
    const colors = tap.colors.map((c) => new THREE.Color(c));
    let next = 0;
    burst = () => {
      // 画像の上の辺の少し上から、画像の下の辺の方へ降らせる（花火が落ちる向きと同じ）
      const top = aspectOfImage() / 2;
      for (let k = 0; k < TAP_BURST; k++) {
        const i = next;
        next = (next + 1) % TAP_MAX;
        const j = i * 3;
        pos[j] = (Math.random() - 0.5) * 1.2;
        pos[j + 1] = top + 0.05 + Math.random() * 0.35;
        pos[j + 2] = 0.05 + Math.random() * 0.5;
        vel[j] = (Math.random() - 0.5) * 0.2;
        vel[j + 1] = -(0.3 + Math.random() * 0.35);
        vel[j + 2] = (Math.random() - 0.5) * 0.1;
        const color = colors[Math.floor(Math.random() * colors.length)];
        base[j] = color.r;
        base[j + 1] = color.g;
        base[j + 2] = color.b;
        life[i] = TAP_SECONDS * (0.8 + Math.random() * 0.2);
        span[i] = life[i];
        phase[i] = Math.random() * Math.PI * 2;
      }
    };
    updateTap = (dt, time) => {
      for (let i = 0; i < TAP_MAX; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const j = i * 3;
        vel[j + 1] -= 0.3 * dt;
        // ひらひらと左右に揺れながら落ちる
        pos[j] += (vel[j] + Math.sin(time * 6 + phase[i]) * 0.12) * dt;
        pos[j + 1] += vel[j + 1] * dt;
        pos[j + 2] += vel[j + 2] * dt;
        // きらめきは光を弱めて消す。紙吹雪は色を保ち、終わりに消す（暗くすると黒い粒になる）。ハート・星は透かして消す
        const rest = Math.max(0, life[i] / span[i]);
        const f = sparkle ? rest ** 0.8 : 1;
        const c = i * stride;
        col[c] = base[j] * f;
        col[c + 1] = base[j + 1] * f;
        col[c + 2] = base[j + 2] * f;
        if (picture) col[c + 3] = Math.min(1, rest / TAP_FADE);
        if (life[i] <= 0) pos[j + 2] = PARK;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    };
  }

  // ---------- 見つけた・見失った ----------
  let found = false;
  let clock = 0;
  /** 見つけたときの光（image-tracking-found-light.md）。画像の縦横の比が分かってから作る（buildParts） */
  let foundLight = null;

  /**
   * 部品を出す。声・動画は出すときに流す（待ち時間や動画の後で隠れている間に流すと、出たときには終わっている）。
   * 初めて出すときは頭から、見失った後は止めた所から流す（終わったものは流し直さない）
   */
  function showPart(part, time) {
    part.shown = true;
    part.dueAt = null;
    part.appearAt = time;
    part.place.holder.visible = true;
    const el = part.media;
    if (!el) return;
    if (!part.mediaStarted || el.dataset.resume === '1') playback.start(el);
    part.mediaStarted = true;
    el.dataset.resume = '';
  }

  /** 待ち時間（R23）のあとに出す。待ち時間が無ければすぐ出す。lead は、その前に足す秒数。編集画面の止めた表示では待たない */
  function schedule(part, lead = 0) {
    const delay = still ? 0 : lead + (part.spec.delay ?? 0);
    if (delay <= 0) showPart(part, clock);
    else part.dueAt = clock + delay;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) foundLight?.pageHidden(performance.now() / 1000);
  });

  function onFound() {
    if (found) return;
    found = true;
    anchor.visible = true;
    aim.hide();
    const lead = foundLight?.found(clock, performance.now() / 1000) ?? 0;
    for (const part of parts) {
      part.place.holder.visible = false;
      if (!part.waiting) schedule(part, lead);
    }
    startFireworks(clock, lead);
  }

  function onLost() {
    if (!found) return;
    found = false;
    anchor.visible = false;
    foundLight?.lost(performance.now() / 1000);
    aim.show();
    // 待っている部品は待ちをやめ、見つけ直したときに待ち直す（決定 75）
    for (const part of parts) {
      part.shown = false;
      part.settled = false;
      part.dueAt = null;
    }
    for (const el of playback.cut()) el.dataset.resume = '1';
    stopFireworks();
  }

  function setupAfterVideo() {
    if (!videoPart) return;
    const waiting = parts.filter((p) => p.waiting);
    if (waiting.length === 0) return;
    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      for (const part of waiting) {
        part.waiting = false;
        // 見失っている間に出すことになったら、次に見つけたときに出す（onFound）
        if (found) schedule(part);
      }
    };
    if (preview) {
      // プレビューは動画をくり返すので ended が来ない。流れ始めてから 1 回流し終えたころに出す
      // （動画に待ち時間があると、読み込んだ時から数えたのでは動画の終わりより早く出る）
      videoPart.media.addEventListener(
        'playing',
        () => setTimeout(reveal, (videoPart.media.duration || 0) * 1000),
        { once: true },
      );
    } else videoPart.media.addEventListener('ended', reveal, { once: true });
    // 動画を読めない・流せないときは ended が来ないので、そのときも出す
    videoPart.media.addEventListener('error', reveal, { once: true });
    revealAfterVideo = reveal;
  }

  // ---------- 毎フレーム ----------
  const worldScale = new THREE.Vector3();
  const motionAxis = new THREE.Vector3();
  const restCenter = new THREE.Vector3();
  const inEntrance = new THREE.Matrix4();
  /**
   * 部品を描く順を、出た後の動きで変えない。そのままだと、重ねた部品の一方が動いて遠近が入れ替わるたびに、
   * 上の部品が消えたり、下の部品に穴が開いたりする。動いていないときの中心の遠近で決めさせる
   */
  function keepDrawOrder({ holder, entrance, meshes }) {
    holder.updateWorldMatrix(true, true);
    for (const mesh of meshes) {
      // 動きは entrance だけに付くので、entrance の中での位置を、holder の中の位置とみなす
      inEntrance.copy(entrance.matrixWorld).invert().multiply(mesh.matrixWorld);
      restCenter.copy(mesh.geometry.boundingSphere.center).applyMatrix4(inEntrance);
      restCenter.applyMatrix4(holder.matrix);
      sortAt(mesh, restCenter.x, restCenter.y, restCenter.z);
    }
  }
  function animate(elapsed) {
    // 待ち時間と回る速さは実際の秒で数える（描画が遅い端末で、待ち時間や 1 周が長くならないように）。
    // 粒の動きは 1 フレームの進みを小さく抑える（タブを戻した直後などに粒が飛ばないように）
    clock += elapsed;
    const dt = Math.min(MAX_STEP, elapsed);
    for (const part of parts) {
      if (!part.shown) {
        if (!found || part.dueAt === null || clock < part.dueAt) continue;
        showPart(part, clock);
      }
      const { orbit, motion } = part.spec;
      const appear = reduceMotion ? 'instant' : part.spec.appear;
      const { place } = part;
      const { holder, entrance, tilt, body, height, solid } = place;
      const shownFor = clock - part.appearAt;
      part.settled = shownFor >= appearSeconds(appear);
      // 中心の周りを回る（R24）。編集画面の止めた表示では、ギズモで動かせるよう置いた所に止める
      if (orbit && !reduceMotion && !still) {
        const angle = ((clock - part.appearAt) / ORBIT_SECONDS[orbit]) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        holder.position.x = part.spec.x * cos - part.spec.y * sin;
        holder.position.y = part.spec.x * sin + part.spec.y * cos;
      }
      const z = part.spec.fitImage ? 0 : part.spec.z;
      const pose = appearPose(appear, shownFor, {
        angle: solid ? Math.PI / 2 : tilt.rotation.x,
        height: height === undefined ? undefined : height * body.scale.x,
        solid: solid && {
          center: tilt.position.z + solid.center * body.scale.x,
          size: body.scale.x,
          points: solid.points,
        },
      });
      holder.position.z = z * pose.raise;
      entrance.scale.setScalar(pose.scale);
      entrance.rotation.set(pose.lean, 0, pose.turn);
      entrance.position.set(0, pose.y, pose.z);
      // 出た後の動き（part-motion.md）。登場し終えてから始めるので、登場の姿には重ならない
      const moving = part.settled && motion && !reduceMotion && !still;
      if (moving) {
        const angle = solid ? Math.PI / 2 : tilt.rotation.x;
        const since = shownFor - appearSeconds(appear);
        const size = body.scale.x;
        const sink = solid ? Math.max(0, -(tilt.position.z + solid.low * size)) : 0;
        const moved = motionPose(
          motion,
          { since, clock, order: part.motionOrder },
          { angle, size, sink },
        );
        entrance.scale.setScalar(moved.scale);
        entrance.quaternion.setFromAxisAngle(
          motionAxis.set(0, -Math.sin(angle), Math.cos(angle)),
          moved.roll,
        );
        entrance.position.set(0, moved.y, moved.z);
      }
      for (const m of part.materials) m.opacity = m.userData.baseOpacity * pose.opacity;
      part.update?.(dt, clock);
      // 描く順は、part.update が中身（弾むキャラクターなど）を動かした後に決める。
      // 前のフレームの中心は、見つけ直して登場し直す間などに残さない
      for (const mesh of place.meshes) mesh.boundingSphere = undefined;
      if (moving) keepDrawOrder(place);
      // 落ちてくる・起き上がる間は面から離れるので、塗り重ねない
      const flat = pose.lean === 0 && pose.z === 0 && (pose.raise === 1 || z === 0);
      layBoards(place, place.layer !== null && flat);
    }
    if (found && fireworksOn && clock >= nextFirework) {
      firework();
      nextFirework = clock + FIREWORK_INTERVAL;
    }
    foundLight?.update(clock);
    updateFireworks(dt);
    updateTap(dt, clock);
    if (ambient && anchor.visible) ambient.update(dt, undefined, viewFacing());
    hand?.update(dt);
    scratch?.update(elapsed);
    infos.update(clock);
    sceneSound.update(anchor.visible || (hand?.isHolding() ?? false));
    anchor.getWorldScale(worldScale);
    for (const { material, base, scale } of pointMaterials)
      material.size = base * scale * worldScale.x;
  }

  function draw() {
    partShadow.update(renderer);
    renderer.render(scene, camera);
    hand?.render(renderer);
  }

  // ---------- タップ（リンク） ----------
  function shownInScene(object) {
    for (let o = object; o; o = o.parent) if (!o.visible) return false;
    return true;
  }
  /** 押せる板に当たった所のボタン。板のほかの所・押せない物は undefined */
  function buttonAt({ object, uv }) {
    const u = uv?.x ?? 0;
    const v = 1 - (uv?.y ?? 0);
    return object.userData.buttons?.find(
      (b) => v >= b.top && v <= b.bottom && u >= (b.left ?? 0) && u <= (b.right ?? 1),
    );
  }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  // プレビューで回り込むドラッグを離したときにも click が来る。ドラッグだったらリンクを開かない
  let dragged = false;

  /** 画面の (x, y)（px）にある物を、手前から並べる */
  function hitsAt(x, y, objects = parts.map((part) => part.place.holder)) {
    const { width, height } = $('gl').getBoundingClientRect();
    pointer.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    // Raycaster は visible を見ないので、まだ出ていない部品（動画の後に出すリンクなど）を除く
    return raycaster.intersectObjects(objects, true).filter((h) => shownInScene(h.object));
  }
  const spotOf = (e) => {
    const r = $('gl').getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // 指を受ける順のため、手に取る動きとプレビューの回り込みより先に作る。編集画面では、直せるよう中身を見せておく
  const scratch =
    !partsEditor && config.parts.some((spec) => spec.scratch)
      ? createPartScratch(THREE, {
          canvas: $('gl'),
          dock,
          reduceMotion,
          dragPx: DRAG_PX,
          coveredAt: (e) => {
            if (!anchor.visible || hand?.isHolding()) return null;
            const { x, y } = spotOf(e);
            const front = infos.touchedPart?.({ hits: hitsAt(x, y), parts, x, y, margin: 0 });
            return front?.covered ? front : null;
          },
          spotOn: (e, part) => {
            const { x, y } = spotOf(e);
            return hitsAt(x, y, part.place.meshes)[0]?.uv ?? null;
          },
          isSeen: ({ place }) => place.meshes.length > 0 && shownInScene(place.meshes[0]),
          isBusy: () => infos.isOpen() || (hand?.isHolding() ?? false),
          onReveal: () => {
            burst();
            pressSound.ring();
          },
        })
      : null;

  // 面はなぞって消すので、その音の準備を、先に押す開始ボタン（プレビューでは最初に離したとき）で済ませておく。
  // 端末に残った前の press-sound.js には prepare が無い
  if (scratch) {
    const [from, type] = preview ? [window, 'pointerup'] : [$('go'), 'click'];
    from.addEventListener(type, () => pressSound.prepare?.(), { once: true });
  }

  if (hand) {
    followFingers($('gl'), hand, {
      dragPx: DRAG_PX,
      onDrag: (isDrag) => {
        dragged = isDrag;
      },
    });
  }

  /** 押した所（hits）にある、手に取れる部品。around（まわりの少し離れた所に当てる関数）は、何も無い所を押したときだけ渡す */
  function takeableAt(hits, around) {
    const takeable = (found) => {
      const part = infos.frontPart(found, parts);
      return part && hand.canTake(part) ? part : null;
    };
    let part = takeable(hits);
    for (const [dx, dy] of around ? TOUCH_AROUND : []) part ??= takeable(around(dx, dy));
    return part;
  }

  const tell = (part) => part && tellTouch(config.parts.indexOf(part.spec));

  $('gl').addEventListener('click', (e) => {
    const rubbed = scratch?.endPress();
    if (rubbed?.taken) {
      infos.close();
      tell(rubbed.part);
      return;
    }
    if (dragged) {
      dragged = false;
      return;
    }
    // 編集画面では、押すのは部品を選ぶため（リンクを開かない）
    if (partsEditor) return;
    if (hand?.press()) return;
    // 見失っている間は、開いたままの説明を閉じるだけ
    if (!anchor.visible) {
      infos.close();
      return;
    }
    // 説明を開いた・閉じた直後は、続けて押した 2 回目とみなす
    if (infos.settling()) return;
    const { x, y } = spotOf(e);
    const all = hitsAt(x, y);
    const at = { parts, x, y, margin: INFO_TOUCH_MARGIN };
    // 古い iPhone は版の付いた名前を読めず、手元に残った前の part-info.js と組み合わさることがある（そのときは知らせない）
    const touched = infos.touchedPart?.({ hits: all, ...at });
    const looksAtAll = hand !== null || parts.some((part) => part.spec.info);
    const hits = looksAtAll ? all : hitsAt(x, y, clickable);
    const pressed = looksAtAll
      ? infos.pressed({
          hits,
          ...at,
          isButton: buttonAt,
        })
      : { part: null, button: hits[0], plain: false };
    // 説明を開いている間に別の物を押したら、閉じるだけにする（その後ろのボタンは押さない）
    if (pressed.plain && infos.close()) {
      tell(touched);
      return;
    }
    const button = pressed.button && buttonAt(pressed.button);
    // 手前がボタン・説明のある物でなければ、手に取る。後ろのボタンより手前の物を優先する（part-pick-up.md の R6）
    const reaches = hand !== null && !pressed.part && !infos.isOpen();
    const around = pressed.plain ? null : (dx, dy) => hitsAt(x + dx, y + dy);
    const taken = reaches && (pressed.plain || !pressed.button) ? takeableAt(hits, around) : null;
    // 部品の少し外を押して手に取ったときは、後ろの動画ではなく、手に取った部品を知らせる
    tell(touched && !touched.spec.fitImage ? touched : (taken ?? touched));
    // ボタン・説明のある物・手に取る物を押したときは、その動きだけにする（タップの演出は降らせない。R25・part-tap-info.md の R7）
    if (pressed.part) {
      infos.open(pressed.part);
      pressSound.ring();
    } else if (taken) {
      hand.take(taken);
      pressSound.ring();
    } else if (button?.action) button.action();
    else if (button) window.open(button.url, '_blank', 'noopener');
    else if (!infos.close()) {
      burst();
      pressSound.ring();
    }
  });

  // ---------- 組み立て ----------
  let frame = null;
  let props = null;
  function buildParts() {
    foundLight = createFoundLight(THREE, {
      // 編集画面の止めた表示では光らせない（「再生」で流す）
      type: still ? 'none' : config.features.foundLight,
      color: foundLightColor(config.lp),
      aspect: aspectOfImage(),
      reduceMotion,
    });
    if (foundLight.object) anchor.add(foundLight.object);
    for (const spec of config.parts) {
      const added = addPart(spec, (part, place) => {
        if (spec.type === 'video') buildVideo(spec, part, place, aspectOfImage);
        else if (spec.type === 'image') buildImage(spec, part, place);
        else if (spec.type === 'shape') buildShape(spec, part, place);
        else if (spec.type === 'text') buildText(spec, part, place);
        else if (spec.type === 'card')
          countLoading(
            'card',
            buildCard(spec, part, place).catch((err) => console.warn(err)),
          );
        else if (spec.type === 'character') buildCharacter(spec, part, place);
        else if (spec.type === 'link') buildLink(spec, part, place);
        else if (spec.type === 'slides')
          countLoading(
            'slides',
            buildSlides(spec, part, place).catch((err) => console.warn(err)),
          );
        else if (spec.type === 'narration') buildNarration(spec, part);
      });
      if (spec.info) infos.add(added, spec.type === 'shape');
    }
    setupAfterVideo();
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const xr = $('xr');
    if (xr) {
      xr.width = Math.round(w * (window.devicePixelRatio || 1));
      xr.height = Math.round(h * (window.devicePixelRatio || 1));
    }
  }
  window.addEventListener('resize', resize);

  function showError(kind) {
    letScreenSleep();
    document.body.classList.add('it-error');
    // 案内の裏で流し続けない。音のボタンも隠れるので、消す手段が無くなる
    playback.cut();
    playback.stop();
    sceneSound.stop();
    aim.hide();
    wait.end();
    showTrouble(note, kind, { preview });
  }

  let targetData = null;
  async function loadTarget() {
    // 名前がいつも同じなので、置き直す前の画像の情報を使わないよう、保存した分が新しいかを確かめて読む
    const res = await fetch('./target.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`target.json: ${res.status}`);
    targetData = await res.json();
    props = targetData.properties;
    frame = imageFrame(props);
  }

  // ---------- プレビュー（机に置いた画像） ----------
  async function startPreview() {
    document.body.classList.add('desk');
    leaveLp();
    resize();
    // 編集画面には、画像と動画の 1 コマ目を読み終えて描いてから知らせる（途中で見せると、部品が欠けて見える）
    let loading = false;
    THREE.DefaultLoadingManager.onStart = () => {
      loading = true;
    };
    THREE.DefaultLoadingManager.onLoad = () => {
      loading = false;
    };
    try {
      await loadTarget();
    } catch (err) {
      console.error(err);
      showError('load');
      return;
    }
    // 画像の面（image フレームの xy）を机（水平）に寝かせる。画像の下の辺が手前
    anchor.rotation.x = -Math.PI / 2;
    anchor.visible = true;
    // 元の画像ではなく案内用の縮小画像を貼る。スマホの写真は EXIF で向きを表し、WebGL がそれを当てるかは
    // ブラウザによって違う（案内用の画像はサーバーが向きを当てて作っている）
    new THREE.TextureLoader().load(targetData.resources.thumbnailImage, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      const paper = board(
        new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }),
        frame.aspect,
      );
      paper.position.z = -0.001;
      // 画像に貼る動画も奥行きを奥にずらすので、机の画像はそれより大きくずらして必ず下にする
      // （z の差だけでは、描く大きさ・遠さによって机が透けて縞になる）
      paper.material.polygonOffset = true;
      paper.material.polygonOffsetFactor = 4;
      paper.material.polygonOffsetUnits = 16;
      anchor.add(paper);
    });
    buildParts();
    onFound();
    if (still) {
      for (const part of parts) part.appearAt = Number.NEGATIVE_INFINITY;
    } else if (partsEditor) {
      // 編集画面の「再生」では押して確かめられない（押すのは選ぶため）ので、1 回降らせて見せる（R26）
      setTimeout(burst, 600);
    }

    // ドラッグで回り込む（画像の中心のまわりを回る）。編集画面では組み直す前の視点から始める
    const orbit = editor?.orbit ?? null;
    let azimuth = orbit?.azimuth ?? 0;
    let elevation = orbit?.elevation ?? START_ELEVATION;
    let distance = orbit?.distance ?? VIEW_DISTANCE;
    // 遠さを自分で決めた後は、窓の大きさが変わっても動かさない
    let ownDistance = (orbit?.distance ?? null) !== null;
    function fitDistance() {
      if (!partsEditor || ownDistance) return;
      // 回り込んだ高さでは決めない（部品を直して組み直すたびに、遠さが少しずつ跳ねるため）
      distance = editorDistance(camera.aspect, frame.aspect, START_ELEVATION);
    }
    fitDistance();
    function place() {
      camera.position.set(
        distance * Math.cos(elevation) * Math.sin(azimuth),
        distance * Math.sin(elevation),
        distance * Math.cos(elevation) * Math.cos(azimuth),
      );
      camera.lookAt(0, 0.15, 0);
    }
    function tellOrbit() {
      if (partsEditor) {
        partsHost?.orbit({ azimuth, elevation, distance: ownDistance ? distance : null });
      }
    }
    place();
    window.addEventListener('resize', () => {
      fitDistance();
      place();
    });
    const gl = $('gl');
    let drag = null;
    let downAt = null;
    let moved = 0;
    // 編集画面の操作（部品を押した・ギズモを掴んだ）は回り込みより先に受け取る
    let partsHost = null;
    if (partsEditor) {
      import('./image-tracking-editor.js')
        .then(({ startPartsEditor }) => {
          partsHost = startPartsEditor({ THREE, editor, scene, camera, canvas: gl, anchor, parts });
        })
        .catch((err) => console.error(err));
    }
    gl.addEventListener('pointerdown', (e) => {
      if (partsHost?.pointerdown(e)) return;
      // 手に取った物を回している間は、回り込まない
      if (hand?.isHolding()) return;
      drag = { x: e.clientX, y: e.clientY };
      downAt = { x: e.clientX, y: e.clientY };
      moved = 0;
      dragged = false;
      gl.setPointerCapture(e.pointerId);
    });
    gl.addEventListener('pointermove', (e) => {
      if (!drag) return;
      // 押した位置からいちばん離れた距離（指の揺れは行き来するので、足し合わせない）
      moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
      azimuth -= (e.clientX - drag.x) * 0.008;
      elevation = Math.min(85 * DEG, Math.max(8 * DEG, elevation + (e.clientY - drag.y) * 0.006));
      drag = { x: e.clientX, y: e.clientY };
      place();
    });
    gl.addEventListener('pointerup', () => {
      if (!drag) return;
      tellOrbit();
      drag = null;
      // 指の小さな揺れはタップとして扱う
      dragged = moved > DRAG_PX;
    });
    // 端末が操作を取り上げると pointerup が来ない。残すと、銀色の面をこすったときに回り込む
    for (const type of ['pointercancel', 'lostpointercapture']) {
      gl.addEventListener(type, () => {
        if (!drag) return;
        tellOrbit();
        drag = null;
      });
    }
    gl.addEventListener(
      'wheel',
      (e) => {
        // 手に取った物を大きくしている間は、遠さを変えない（hand-fingers.js）
        if (hand?.isHolding()) return;
        e.preventDefault();
        // 横へのスクロールだけでは、遠さを決めたことにしない
        if (e.deltaY === 0) return;
        ownDistance = true;
        distance = Math.min(MAX_VIEW_DISTANCE, Math.max(0.8, distance * (1 + e.deltaY * 0.001)));
        place();
        tellOrbit();
      },
      { passive: false },
    );
    let last = performance.now();
    function loop(now) {
      animate(Math.min(MAX_ELAPSED, (now - last) / 1000));
      last = now;
      partsHost?.update();
      draw();
      if (!loading) partsHost?.drawn();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  if (preview) {
    startPreview().catch((err) => console.error(err));
    return;
  }

  // ---------- AR（エンジン） ----------
  function loadEngine() {
    return new Promise((resolve, reject) => {
      // xr.js は XR8 を作り、data-preload-chunks の slam で xr-tracking.js（画像の認識）を読み終えてから
      // xrloaded を出す
      window.addEventListener('xrloaded', () => resolve(window.XR8), { once: true });
      const script = document.createElement('script');
      script.src = './xr.js';
      script.setAttribute('data-preload-chunks', 'slam');
      script.onerror = () => reject(new Error('xr.js を読み込めませんでした'));
      document.head.append(script);
    });
  }

  /** 通信が切れるなどして準備が終わらないまま待ち続けないよう、押してから待つ長さを区切る */
  function withinTimeout(promise) {
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        setTimeout(
          () => reject(new Error('エンジンの準備が終わりませんでした')),
          ENGINE_TIMEOUT_MS,
        );
      }),
    ]);
  }

  /** 動画・声は、ボタンを押した操作の中で一度再生して止め、認識したときに音つきで流せるようにする */
  function unlockMedia() {
    for (const el of media) {
      el.muted = !soundOn;
      el.play()
        .then(() => {
          // 再生の許可を取るために流しただけなので止める。先に画像を見つけていても、
          // まだ出ていない部品（動画の後・待ち時間）の声・動画は、出すときまで止めておく
          const owner = parts.find((part) => part.media === el);
          if (!found || !owner?.shown) {
            el.pause();
            el.currentTime = 0;
          }
        })
        .catch((err) => console.warn(err));
    }
  }

  /** 画像の写り（エンジンの位置・向き・縮尺）から、image フレームを画像全体に合わせる */
  const poseMatrix = new THREE.Matrix4();
  const posePosition = new THREE.Vector3();
  const poseRotation = new THREE.Quaternion();
  const poseScale = new THREE.Vector3();
  const offset = new THREE.Vector3();
  function placeAnchor(detail) {
    const { left, top, width: cw, height: ch, originalWidth, originalHeight, isRotated } = props;
    const s = detail.scale;
    posePosition.set(detail.position.x, detail.position.y, detail.position.z);
    poseRotation.set(detail.rotation.x, detail.rotation.y, detail.rotation.z, detail.rotation.w);
    poseMatrix.compose(posePosition, poseRotation, poseScale.set(s, s, s));
    // エンジンの縮尺は認識の範囲の高さが 1。範囲の中心から画像全体の中心へずらす（エンジンの three.js 用の
    // 処理と同じ計算）
    const dx = (originalWidth / 2 - (left + cw / 2)) / ch;
    const dy = (-originalHeight / 2 - (-top - ch / 2)) / ch;
    offset.set(isRotated ? -dy : dx, isRotated ? dx : dy, 0).applyMatrix4(poseMatrix);
    anchor.position.copy(offset);
    anchor.quaternion.copy(poseRotation);
    anchor.scale.setScalar((s * (isRotated ? originalHeight : originalWidth)) / ch);
  }

  /**
   * エンジンに描く大きさとカメラの初めの位置を渡す。渡さないとエンジンのカメラの内部パラメータが決まらず
   * （intrinsics が NaN）、画像の向きを誤って求める
   */
  function tellCamera(XR8, width, height) {
    XR8.XrController.updateCameraProjectionMatrix({
      origin: camera.position,
      facing: camera.quaternion,
      cam: {
        pixelRectWidth: width,
        pixelRectHeight: height,
        nearClipPlane: camera.near,
        farClipPlane: camera.far,
      },
    });
  }

  /** 動画の大きさから縦の画角を見積もる（エンジンが内部パラメータを返さないとき） */
  function estimateFov(videoWidth, videoHeight) {
    const w = Math.max(videoWidth, videoHeight);
    const h = Math.min(videoWidth, videoHeight);
    const diagonal = Math.hypot(w, h);
    return (2 * Math.atan((w / diagonal) * Math.tan((73 * DEG) / 2))) / DEG;
  }

  async function start() {
    const btn = $('go');
    btn.disabled = true;
    unlockMedia();
    sceneSound.start();
    letScreenSleep = keepScreenAwake();
    leaveLp();
    resize();
    if (targetData === null) {
      showError('load');
      return;
    }
    // アプリの中のブラウザなどには、カメラを使う機能が無いことがある。エンジンを待っても使えるようにならない
    if (!navigator.mediaDevices?.getUserMedia) {
      showError('noApi');
      return;
    }
    wait.show('engine');
    let XR8;
    try {
      XR8 = await withinTimeout(engine);
    } catch (err) {
      // エンジンのファイルを読めない・準備が終わらないのは、多くは通信の問題（開き直せば直ることが多い）
      console.error(err);
      showError('load');
      return;
    }
    // 傾きセンサーは使わない（画像だけを追う）。エンジンがカメラの準備の中で求める許可を、出さずに通す
    for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) {
      if (E && typeof E.requestPermission === 'function') {
        E.requestPermission = () => Promise.resolve('granted');
      }
    }
    let cameraReady = false;
    try {
      XR8.XrController.configure({ imageTargetData: [targetData], disableWorldTracking: true });
      XR8.addCameraPipelineModules([
        XR8.GlTextureRenderer.pipelineModule(),
        XR8.XrController.pipelineModule(),
        {
          name: 'image-tracking',
          onStart: ({ videoWidth, videoHeight, canvasWidth, canvasHeight }) => {
            camera.fov = estimateFov(videoWidth, videoHeight);
            camera.updateProjectionMatrix();
            tellCamera(XR8, canvasWidth, canvasHeight);
          },
          onCanvasSizeChange: ({ canvasWidth, canvasHeight }) => {
            tellCamera(XR8, canvasWidth, canvasHeight);
          },
          onCameraStatusChange: ({ status, reason }) => {
            if (status === 'requesting') wait.show('allow');
            if (status === 'hasStream') wait.show('camera');
            if (status === 'hasVideo') {
              cameraReady = true;
              wait.end();
              // iPhone で戻ってきたときなど、見つけている間にカメラを開き直すことがある
              if (!found) aim.show();
            }
            if (status === 'failed' || status === 'denied') showError(cameraTrouble(reason));
          },
          onException: (err) => {
            console.error(err);
            if (!cameraReady) showError('unsupported');
          },
          onUpdate: ({ processCpuResult }) => {
            const reality = processCpuResult?.reality;
            if (!reality?.position || !reality?.rotation) return;
            camera.position.set(reality.position.x, reality.position.y, reality.position.z);
            camera.quaternion.set(
              reality.rotation.x,
              reality.rotation.y,
              reality.rotation.z,
              reality.rotation.w,
            );
            const m = reality.intrinsics;
            if (Array.isArray(m) && m.length === 16 && m.every(Number.isFinite) && m[5] > 0) {
              camera.projectionMatrix.fromArray(m);
              camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
            }
          },
          onRender: () => {
            const now = performance.now();
            const elapsed = Math.min(MAX_ELAPSED, (now - lastRender) / 1000);
            animate(elapsed);
            aim.update(elapsed);
            lastRender = now;
            draw();
          },
          listeners: [
            {
              event: 'reality.imagefound',
              process: ({ detail }) => {
                placeAnchor(detail);
                onFound();
              },
            },
            {
              event: 'reality.imageupdated',
              process: ({ detail }) => {
                placeAnchor(detail);
                if (!document.hidden) foundLight?.seen();
              },
            },
            { event: 'reality.imagelost', process: () => onLost() },
          ],
        },
      ]);
      // エンジンはスマホ・ヘッドセットだけで動く（PC では、このエンジンが外せない位置の追跡が使えず断られ、
      // onException から「使えません」を出す）
      XR8.run({ canvas: $('xr') });
    } catch (err) {
      console.error(err);
      showError('unsupported');
    }
  }
  let lastRender = performance.now();

  // エンジン（約 5 MB）は LP を見ている間に読み始める。押してから読むと、遅い回線では読み終わる前に
  // 待つ長さを過ぎてしまう。失敗は押したときに start() が受け取って案内する
  const engine = loadEngine();
  engine.catch((err) => console.warn(err));

  $('go').addEventListener('click', () => {
    start().catch((err) => {
      console.error(err);
      showError('unsupported');
    });
  });
  // ページの HTML では押せない状態で出し、認識用のデータと部品の準備ができてから押せるようにする
  // （画像全体に重ねる動画は、画像の縦横の比を知ってから作る）
  loadTarget()
    .then(() => {
      buildParts();
      $('go').disabled = false;
      keepStartInView();
    })
    .catch((err) => {
      // 開始ボタンを押したときに理由を出す（LP の上には案内を出す場所が無い）
      console.error(err);
      $('go').disabled = false;
      keepStartInView();
    });
}
