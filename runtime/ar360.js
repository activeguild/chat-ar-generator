// 360 度 AR のランタイム。activeguild/360ar の index.html を、設定（JSON）で組み立てられる形にしたもの。
// 生成ページの index.html が three.js と一緒に読み込み、startAr360(THREE, config) を呼ぶ。
// ページの DOM（開始画面・HUD・ボタン）は index.html 側にあり、ここでは id で参照する。
import { createAmbient } from './ambient.js';

const DEG = Math.PI / 180;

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
};

// ド・レ・ミ… の音階。オブジェクトごとに違う高さで鳴らし、どこにあるかを耳で区別できるようにする
const SCALE = [
  523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1396.91, 1567.98, 1760, 2093,
];

function hexToInt(hex) {
  return Number.parseInt(hex.slice(1), 16);
}

// 方向性から作る 360 度背景（正距円筒図法、横:縦 = 2:1）
function drawProceduralPano(bg) {
  const W = 2048;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, H / 2);
  sky.addColorStop(0, bg.sky.top);
  sky.addColorStop(0.55, bg.sky.middle);
  sky.addColorStop(1, bg.sky.horizon);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H / 2);

  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < bg.stars; i++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.6})`;
    g.fillRect(rnd() * W, rnd() * H * 0.3, 1.5, 1.5);
  }

  if (bg.celestial !== 'none') {
    // 画像の中央（x = W/2）が正面になるよう球を回しているため、方角 0 度は中央
    const sx = ((((bg.celestialAzimuth / 360 + 0.5) % 1) + 1) % 1) * W;
    const sy = H * 0.3;
    if (bg.celestial === 'sun') {
      const glow = g.createRadialGradient(sx, sy, 10, sx, sy, 160);
      glow.addColorStop(0, 'rgba(255,236,190,1)');
      glow.addColorStop(0.25, 'rgba(255,200,140,0.6)');
      glow.addColorStop(1, 'rgba(255,180,120,0)');
      g.fillStyle = glow;
      g.fillRect(sx - 160, sy - 160, 320, 320);
    } else {
      const glow = g.createRadialGradient(sx, sy, 20, sx, sy, 110);
      glow.addColorStop(0, 'rgba(240,244,255,0.5)');
      glow.addColorStop(1, 'rgba(240,244,255,0)');
      g.fillStyle = glow;
      g.fillRect(sx - 110, sy - 110, 220, 220);
      g.fillStyle = 'rgb(246,244,232)';
      g.beginPath();
      g.arc(sx, sy, 26, 0, Math.PI * 2);
      g.fill();
    }
  }

  const ridge = (amp, phase, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, H / 2 + 2);
    for (let x = 0; x <= W; x += 4) {
      const a = (x / W) * Math.PI * 2;
      g.lineTo(
        x,
        H / 2 -
          amp *
            (1 +
              0.6 * Math.sin(a * 3 + phase) +
              0.35 * Math.sin(a * 7 + phase * 2) +
              0.2 * Math.sin(a * 13)),
      );
    }
    g.lineTo(W, H / 2 + 2);
    g.fill();
  };
  ridge(34, 1, bg.mountains.far);
  ridge(18, 4, bg.mountains.near);

  g.fillStyle = bg.ground;
  g.fillRect(0, H / 2, W, H / 2);
  g.strokeStyle = bg.gridLine;
  g.globalAlpha = 0.35;
  g.lineWidth = 1.5;
  for (let k = 1; k < 9; k++) {
    const y = H / 2 + (H / 2) * (1 - 1 / (1 + k * 0.35));
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  for (let k = 0; k < 24; k++) {
    const x = (k / 24) * W;
    g.beginPath();
    g.moveTo(x, H / 2 + 6);
    g.lineTo(x, H);
    g.stroke();
  }
  g.globalAlpha = 1;
  return c;
}

export function startAr360(THREE, config) {
  const $ = (id) => document.getElementById(id);
  // 体験中の画面の部品は設定で出さないことがあるため、無い部品への操作は何もしない
  const on = (id, type, fn) => $(id)?.addEventListener(type, fn);
  const note = $('note');
  const features = config.features;
  const total = config.objects.length;
  // チャット画面の編集画面のプレビュー（{ mode: 'lp' | 'scene', view, selected }）。書き出したページには無い
  const editor = config.editor ?? null;
  // 編集画面へ、選んだ部品・動かしたオブジェクト・見ていた向きを知らせる
  function tellEditor(message) {
    // srcdoc のプレビューは開いたチャット画面のオリジンを引き継ぐ（window.origin）。そこにだけ送る
    window.parent.postMessage({ source: 'ar360-editor', ...message }, window.origin);
  }
  // チャット画面の LP の編集（キャンバス）。部品を押して選び、選んだ部品の文字はその場で書き換え、
  // 左のつまみをドラッグして並べ替える。変更はチャット画面に知らせるだけで、ページは組み直さない
  function startLpEditor() {
    const intro = document.querySelector('#start .intro');
    const parts = intro ? Array.from(intro.children) : [];
    const index = editor.selected ?? -1;
    const part = parts[index];
    // 押せない状態のボタンはクリックが届かないので、押せるようにしておく（体験は始めない）
    $('go').disabled = false;
    document.addEventListener(
      'click',
      (e) => {
        // 書き換え中の文字を押したときはカーソルを置くだけ（開始ボタンでも体験は始めない）
        e.stopPropagation();
        if (e.target instanceof Element && e.target.closest('[contenteditable]')) return;
        e.preventDefault();
        // つまみ（部品の外に置いている）を押しても選択は外さない
        if (e.target instanceof Element && e.target.closest('.editing-grip')) return;
        const hit = parts.findIndex((el) => el.contains(e.target));
        tellEditor({ type: 'select', index: hit < 0 ? null : hit });
      },
      true,
    );
    if (part === undefined) return;
    part.classList.add('editing-selected');

    // 文字を書き換えられる部品: 見出し・文・開始ボタンはその要素、箇条書きは各行
    const multiline = part.matches('p.lead');
    const list = part.matches('ul.lp-list');
    const editable = part.matches('h1, h2, h3, p.lead, #go')
      ? [part]
      : list
        ? Array.from(part.children)
        : [];
    for (const el of editable) {
      el.contentEditable = 'plaintext-only';
      el.spellcheck = false;
      el.addEventListener('input', () => {
        if (list) tellEditor({ type: 'items', index, items: editable.map((li) => li.textContent) });
        else tellEditor({ type: 'text', index, text: el.textContent });
      });
      el.addEventListener('keydown', (e) => {
        // 日本語入力の変換を確定する Enter（Safari は key が Enter のまま来る）では入力を終えない
        if (e.isComposing || e.keyCode === 229) return;
        // 改行できるのは文だけ（箇条書きの行は設定欄で足す）
        if (e.key === 'Enter' && !multiline) {
          e.preventDefault();
          el.blur();
        }
        // 開始ボタンの上で空白を打っても押したことにしない。ボタンは空白を押下として扱い文字を入れないので、自分で入れる
        if (e.key === ' ') {
          e.stopPropagation();
          if (el.matches('button')) {
            e.preventDefault();
            document.execCommand('insertText', false, ' ');
          }
        }
      });
    }
    if (editor.focus && editable[0]) {
      const el = editable[0];
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }

    // 並べ替えのつまみ。ドラッグすると入る場所に線を出し、離したら知らせる
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'editing-grip';
    grip.setAttribute('aria-label', 'ドラッグして並べ替え');
    grip.textContent = '⋮⋮';
    // 部品そのものが書き換えられる要素のこともあるので、文字に混ざらないよう部品の外（body）に置く
    document.body.append(grip);
    function placeGrip() {
      const r = part.getBoundingClientRect();
      grip.style.top = `${r.top + r.height / 2}px`;
      // 部品が左端まで広がっているときは、画面の外に切れないよう左端に寄せる（部品に少し重なる）
      grip.style.left = `${Math.max(2, r.left - 36)}px`;
    }
    placeGrip();
    window.addEventListener('resize', placeGrip);
    window.addEventListener('scroll', placeGrip, true);
    part.addEventListener('input', placeGrip);
    const line = document.createElement('div');
    line.className = 'editing-drop';
    document.body.append(line);
    let slot = null;
    function slotAt(y) {
      const k = parts.findIndex((el) => {
        const r = el.getBoundingClientRect();
        return y < r.top + r.height / 2;
      });
      return k < 0 ? parts.length : k;
    }
    function showLine(k) {
      const ref = parts[Math.min(k, parts.length - 1)].getBoundingClientRect();
      const y = k < parts.length ? ref.top - 4 : ref.bottom + 4;
      const box = intro.getBoundingClientRect();
      line.style.cssText = `display:block;top:${y}px;left:${box.left}px;width:${box.width}px`;
    }
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      slot = slotAt(e.clientY);
      showLine(slot);
    });
    grip.addEventListener('pointermove', (e) => {
      if (slot === null) return;
      slot = slotAt(e.clientY);
      showLine(slot);
    });
    grip.addEventListener('pointerup', () => {
      if (slot === null) return;
      const to = slot > index ? slot - 1 : slot;
      slot = null;
      line.style.display = 'none';
      if (to !== index) tellEditor({ type: 'reorder', from: index, to });
    });
  }

  // ---------- 3D の基本 ----------
  const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); // スマホカメラの縦画角に近い値
  camera.rotation.order = 'YXZ';
  const world = new THREE.Group(); // 「正面リセット」でこのグループを回す
  scene.add(world);

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x2a3a5a, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(3, 6, 2);
  scene.add(sun);

  const grid = new THREE.GridHelper(40, 40, 0xffffff, 0xffffff);
  grid.material.transparent = true;
  grid.material.opacity = 0.18;
  grid.position.y = -1.6;
  grid.visible = false;
  world.add(grid);

  // ---------- 360度画像の背景（球体の内側に貼る） ----------
  const skyGeo = new THREE.SphereGeometry(50, 64, 32);
  skyGeo.scale(-1, 1, 1); // 内側から見ても画像が鏡写しにならないように裏返す
  const skyMat = new THREE.MeshBasicMaterial();
  function setPanoTexture(tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    const old = skyMat.map;
    skyMat.map = tex;
    skyMat.needsUpdate = true;
    if (old && old !== tex) old.dispose();
  }
  let proceduralCanvas = null;
  if (config.background.type === 'image') {
    new THREE.TextureLoader().load(config.background.file, setPanoTexture, undefined, () => {
      note.textContent = '360度画像を読み込めませんでした。';
    });
  } else {
    proceduralCanvas = drawProceduralPano(config.background);
    setPanoTexture(new THREE.CanvasTexture(proceduralCanvas));
  }
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.rotation.y = -Math.PI / 2; // 画像の中央が「正面」に来るように回す
  sky.visible = false;
  world.add(sky);

  let camOk = false;
  function setBg(m) {
    document.body.classList.toggle('pano', m === 'pano');
    sky.visible = m === 'pano';
    grid.visible = m === 'cam' && !camOk;
    $('mCam')?.setAttribute('aria-pressed', String(m === 'cam'));
    $('mPano')?.setAttribute('aria-pressed', String(m === 'pano'));
    const video = $('cam');
    if (camOk) {
      if (m === 'pano') video.pause();
      else video.play().catch(() => {});
    }
  }
  on('mCam', 'click', () => setBg('cam'));
  on('mPano', 'click', () => setBg('pano'));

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
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    s.scale.set(1.3, 0.49, 1);
    return s;
  }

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
      const color = hexToInt(spec.color);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.1,
        emissive: color,
        emissiveIntensity: 0.15,
      });
      const mesh = new THREE.Mesh(GEOMETRIES[spec.shape](THREE), mat);
      // 大きさは形だけに掛け、ラベルは読める大きさのまま形の上に置く（見つけたときの弾みは mesh の scale を使う）
      const body = new THREE.Group();
      body.scale.setScalar(place.scale);
      // 向き（度）。自転するときはこの向きから回る
      const turn = spec.rotation ?? { x: 0, y: 0, z: 0 };
      body.rotation.set(turn.x * DEG, turn.y * DEG, turn.z * DEG);
      body.add(mesh);
      holder.add(body);
      if (spec.label) {
        const label = makeLabel(spec.label);
        label.position.y = 0.5 + 0.5 * place.scale;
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
        mat,
        phase: i * 0.8,
        rotates: spec.spin !== false,
        spin: 0,
        bounce: 0,
        found: false,
        startDist: Math.hypot(place.distance, place.height),
        freq: SCALE[i % SCALE.length],
        nextChime: 1.5 + i * 0.35,
        panner: null,
      });
    });
  }

  // ---------- 向きの制御 ----------
  let mode = 'none'; // "sensor" | "drag"
  let sensorLive = false;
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
      note.textContent = '';
    }
  }

  const fwd = new THREE.Vector3();
  function cameraYaw() {
    fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    return Math.atan2(fwd.x, -fwd.z);
  }

  const walkTarget = new THREE.Vector3();
  function resetFront() {
    if (mode === 'drag') {
      yaw = 0;
      pitch = 0;
      world.rotation.y = 0;
    } else {
      world.rotation.y = -cameraYaw();
    }
    walkTarget.set(0, 0, 0);
    camera.position.set(0, 0, 0);
  }

  // ---------- 歩いて近づく（歩数を数えて、向いている方へ進む） ----------
  const STEP_LEN = 0.6;
  const MAX_DIST = Math.max(...config.placements.map((p) => p.distance)) + 4;
  const NEAR_FOUND = 1.6;
  const APPROACH = 0.3; // 上下に揺れる分（0.15 m）より大きく近づいたときだけ「近づいた」とする
  function stepForward(len) {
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

  const keys = {};
  // 編集画面では歩かない（W・E・R は 3D ビューの道具の切り替えで、カメラが原点から離れるとドラッグの向きがずれる）
  if (features.walking && !editor) {
    window.addEventListener('keydown', (e) => {
      keys[e.key.toLowerCase()] = true;
    });
    window.addEventListener('keyup', (e) => {
      keys[e.key.toLowerCase()] = false;
    });
  }
  function updateWalk(dt) {
    if (features.walking) {
      const k = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0);
      if (k) stepForward(k * 2.5 * dt);
    }
    camera.position.lerp(walkTarget, 1 - 0.02 ** dt); // 1歩ぶんをなめらかに進む
    // 360度画像は遠くの景色なので、いつも自分を中心にする
    world.worldToLocal(sky.position.copy(camera.position));
  }
  on('reset', 'click', resetFront);

  // ---------- ドラッグとタップ ----------
  const gl = $('gl');
  let down = null;
  gl.addEventListener('pointerdown', (e) => {
    // 編集画面の 3D では、オブジェクトを押したら選んで動かす（それ以外は見回す）
    const picked = editor?.mode === 'scene' ? pick(e.clientX, e.clientY) : null;
    down = { x: e.clientX, y: e.clientY, yaw, pitch, item: picked };
    if (picked !== null) selectItem(picked, true);
    gl.setPointerCapture(e.pointerId);
  });
  gl.addEventListener('pointermove', (e) => {
    if (!down || mode !== 'drag') return;
    if (down.item !== null) {
      dragItem(down.item, e.clientX, e.clientY);
      return;
    }
    const k = 0.25 * DEG;
    yaw = down.yaw - (e.clientX - down.x) * k;
    pitch = Math.max(-80 * DEG, Math.min(80 * DEG, down.pitch - (e.clientY - down.y) * k));
  });
  gl.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const item = down.item;
    down = null;
    if (editor) {
      if (item !== null && moved >= 4) {
        const o = items[item];
        tellEditor({ type: 'move', index: item, azimuth: o.editAzimuth, height: o.baseY });
      } else if (item === null && moved >= 4) {
        tellEditor({ type: 'view', yaw: yaw / DEG, pitch: pitch / DEG });
      }
      return;
    }
    if (moved < 8) tap(e.clientX, e.clientY);
  });

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function rayAt(x, y) {
    ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  function pick(x, y) {
    rayAt(x, y);
    const hit = ray.intersectObjects(items.map((o) => o.mesh))[0];
    return hit ? hit.object.userData.index : null;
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
  }
  function selectItem(index, notify) {
    items.forEach((o, i) => {
      o.mat.emissiveIntensity = i === index ? 0.6 : 0.15;
    });
    if (notify) tellEditor({ type: 'select', index });
  }

  function tap(x, y) {
    rayAt(x, y);
    const hit = ray.intersectObjects(items.map((o) => o.mesh))[0];
    if (!hit) {
      const d = ray.ray.direction;
      if (features.fireworks && d.y > 0.12) launchFirework(d.clone().normalize());
      return;
    }
    const o = items[hit.object.userData.index];
    o.spin = 10;
    o.bounce = 1;
    markFound(o);
  }

  // ---------- 「見つけた」判定 ----------
  let foundCount = 0;
  const tmpV = new THREE.Vector3();
  function markFound(o) {
    if (!features.findGame || o.found) return;
    o.found = true;
    foundCount++;
    o.mat.emissiveIntensity = 0.45;
    o.bounce = 1;
    o.spin = 8;
    o.mesh.getWorldPosition(tmpV);
    sparks.spawn(tmpV, 70, 2.2, o.color, 1.0, 1.5);
    foundSound(o);
    const count = $('count');
    if (count) count.textContent = `見つけた ${foundCount} / ${total}`;
    if (navigator.vibrate) navigator.vibrate(30);
    if (foundCount === total) {
      document.body.classList.add('complete');
      setTimeout(() => document.body.classList.remove('complete'), 3000);
      if (features.fireworks) finale();
    }
  }

  // ---------- 立体音響（見つけていないものが鳴っている方向が分かる） ----------
  let actx = null;
  let master = null;
  let noiseBuf = null;
  let soundOn = true;
  const useAudio = features.spatialAudio || features.fireworks;
  function initAudio() {
    if (!useAudio) return;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain();
      master.gain.value = 0.7;
      master.connect(actx.destination);
      actx.resume();
      noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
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
    o.mesh.getWorldPosition(tmpV);
    setPos(o.panner, tmpV);
    return o.panner;
  }
  function chime(o) {
    if (!actx) return;
    const p = objPanner(o);
    const t = actx.currentTime;
    tone(p, o.freq, t, 0.7, 0.45);
    tone(p, o.freq * 2, t, 0.35, 0.12);
  }
  function foundSound(o) {
    if (!actx || !features.spatialAudio) return;
    const p = objPanner(o);
    const t = actx.currentTime;
    [1, 1.25, 1.5, 2].forEach((m, k) => {
      tone(p, o.freq * m, t + k * 0.07, 0.5, 0.35);
    });
  }
  function boom(dir) {
    if (!actx) return;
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
      if (actx && soundOn) actx.resume();
      $('snd').setAttribute('aria-pressed', String(soundOn));
      $('snd').textContent = soundOn ? '音あり' : '音なし';
    });
  }

  // ---------- パーティクル（花火・火花） ----------
  function dotTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.8)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  const DOT = dotTexture();
  function particleSystem(max, size, gravity) {
    // 使っていない粒は遠くに置く。原点のままだと、後ろに歩いて原点がカメラの直前に来たとき、
    // 色が黒（加算で見えない）でも距離で大きくなった粒が画面いっぱいに何千個も描かれて描画が止まる
    const PARK_Y = -1000;
    const pos = new Float32Array(max * 3);
    for (let i = 0; i < max; i++) pos[i * 3 + 1] = PARK_Y;
    const col = new Float32Array(max * 3);
    const vel = new Float32Array(max * 3);
    const base = new Float32Array(max * 3);
    const life = new Float32Array(max);
    const maxLife = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size,
        map: DOT,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    points.frustumCulled = false;
    scene.add(points);
    let next = 0;
    const c3 = new THREE.Color();
    return {
      spawn(center, n, speed, hex, lifeSec, jitter = 1) {
        c3.setHex(hex);
        for (let k = 0; k < n; k++) {
          const i = next;
          next = (next + 1) % max;
          const u = Math.random() * 2 - 1;
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(1 - u * u);
          const sp = speed * (0.75 + Math.random() * 0.25 * jitter);
          pos[i * 3] = center.x;
          pos[i * 3 + 1] = center.y;
          pos[i * 3 + 2] = center.z;
          vel[i * 3] = r * Math.cos(a) * sp;
          vel[i * 3 + 1] = u * sp;
          vel[i * 3 + 2] = r * Math.sin(a) * sp;
          const w = Math.random() < 0.15 ? 1 : 0; // ところどころ白くきらめかせる
          base[i * 3] = c3.r + (1 - c3.r) * w;
          base[i * 3 + 1] = c3.g + (1 - c3.g) * w;
          base[i * 3 + 2] = c3.b + (1 - c3.b) * w;
          life[i] = lifeSec * (0.7 + Math.random() * 0.6);
          maxLife[i] = life[i];
        }
      },
      update(dt) {
        for (let i = 0; i < max; i++) {
          if (life[i] <= 0) continue;
          life[i] -= dt;
          const j = i * 3;
          const drag = 0.35 ** dt;
          vel[j] *= drag;
          vel[j + 1] = vel[j + 1] * drag - gravity * dt;
          vel[j + 2] *= drag;
          pos[j] += vel[j] * dt;
          pos[j + 1] += vel[j + 1] * dt;
          pos[j + 2] += vel[j + 2] * dt;
          const f = life[i] > 0 ? (life[i] / maxLife[i]) ** 1.4 * (0.75 + Math.random() * 0.25) : 0;
          col[j] = base[j] * f;
          col[j + 1] = base[j + 1] * f;
          col[j + 2] = base[j + 2] * f;
          if (life[i] <= 0) {
            pos[j] = 0;
            pos[j + 1] = PARK_Y;
            pos[j + 2] = 0;
          }
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
      },
    };
  }
  // 周囲の演出（雪・桜・紙吹雪・きらめき）。体験する人に付いて動く
  const ambient = createAmbient(THREE, features.ambient, {
    reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  if (ambient) scene.add(ambient.object);
  const fireworks = particleSystem(5000, 1.1, 2.2);
  const sparks = particleSystem(1200, 0.16, 1.2);
  const FW_COLORS = [0xf2a541, 0x2ec4b6, 0xe85d75, 0xf4d35e, 0xc77dff, 0x7ae0ff, 0xff8c42];
  function launchFirework(dir) {
    const center = dir.clone().multiplyScalar(30);
    const hex = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)];
    fireworks.spawn(center, 220, 9, hex, 2.0);
    fireworks.spawn(center, 60, 4, 0xffffff, 1.2);
    setTimeout(() => boom(dir), 250);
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
  function finale() {
    for (let k = 0; k < 16; k++) setTimeout(() => launchFirework(randomSkyDir()), 600 + k * 420);
  }

  // ---------- 注視（見つめ続けると反応） ----------
  const GAZE_TIME = 1.2;
  const RING = 100.53;
  let gazeTarget = null;
  let gazeT = 0;
  const v = new THREE.Vector3();
  function updateGaze(dt) {
    let best = null;
    let bd = 0.22;
    for (const o of items) {
      v.setFromMatrixPosition(o.mesh.matrixWorld).project(camera);
      if (v.z >= 1) continue;
      const d = Math.hypot(v.x * camera.aspect, v.y);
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
  const TAPE_LABELS = { 0: '正面', 90: '右', 180: '後ろ', 270: '左' };
  function drawTape(heading) {
    if (!tape) return;
    tg.clearRect(0, 0, TW, TH);
    const span = 60;
    const ppd = TW / (span * 2);
    const cx = TW / 2;
    tg.textAlign = 'center';
    tg.textBaseline = 'top';
    tg.font = '700 12px "Zen Kaku Gothic New", sans-serif';
    const start = Math.ceil((heading - span) / 15) * 15;
    for (let d = start; d <= heading + span; d += 15) {
      const x = cx + (d - heading) * ppd;
      const n = ((d % 360) + 360) % 360;
      tg.strokeStyle = 'rgba(251,247,239,0.7)';
      tg.lineWidth = 1;
      tg.beginPath();
      tg.moveTo(x, TH - 4);
      tg.lineTo(x, TH - (n % 45 === 0 ? 14 : 8));
      tg.stroke();
      if (TAPE_LABELS[n] !== undefined) {
        tg.fillStyle = '#FBF7EF';
        tg.fillText(TAPE_LABELS[n], x, 3);
      }
    }
    if (features.findGame) {
      for (const o of items) {
        let rel = o.deg - heading;
        rel = ((((rel + 180) % 360) + 360) % 360) - 180;
        if (Math.abs(rel) > span) continue;
        const x = cx + rel * ppd;
        tg.beginPath();
        tg.arc(x, 21, 4.5, 0, Math.PI * 2);
        tg.fillStyle = `#${o.color.toString(16).padStart(6, '0')}`;
        tg.strokeStyle = tg.fillStyle;
        tg.lineWidth = 2;
        if (o.found) tg.fill();
        else tg.stroke();
      }
    }
    tg.fillStyle = '#F2A541';
    tg.beginPath();
    tg.moveTo(cx - 6, TH);
    tg.lineTo(cx + 6, TH);
    tg.lineTo(cx, TH - 8);
    tg.fill();
  }

  // ---------- 描画ループ ----------
  let last = performance.now();
  let elapsed = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop() {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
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
      camera.rotation.set(pitch, -yaw, 0);
    }
    updateWalk(dt);

    for (const o of items) {
      if (o.rotates) {
        o.mesh.rotation.y += dt * (0.6 + o.spin);
        o.mesh.rotation.x += dt * 0.25;
      }
      o.spin *= 0.94;
      o.holder.position.y = o.baseY + (reduceMotion ? 0 : Math.sin(t * 1.2 + o.phase) * 0.15);
      if (o.bounce > 0) {
        o.bounce = Math.max(0, o.bounce - dt * 1.8);
        o.mesh.scale.setScalar(1 + 0.45 * Math.sin((1 - o.bounce) * Math.PI));
      }
    }
    scene.updateMatrixWorld();
    // 編集中は見つけた扱いにしない（オブジェクトを選んで動かすため）
    if (features.findGame && !editor) {
      // 近づいて見つけるのは歩けるときだけ。開始した位置（と正面をそろえて戻った位置）より近づいたときに限る
      // （最初から近くにある物が、開始しただけで見つからないように）
      if (features.walking) {
        for (const o of items) {
          if (o.found) continue;
          const d = o.mesh.getWorldPosition(tmpV).distanceTo(camera.position);
          if (d < NEAR_FOUND && d < o.startDist - APPROACH) markFound(o);
        }
      }
      updateGaze(dt);
    }
    ambient?.update(dt, camera.position);
    fireworks.update(dt);
    sparks.update(dt);
    if (actx && soundOn) {
      updateListener();
      if (features.spatialAudio) {
        for (const o of items) {
          if (!o.found && t > o.nextChime) {
            chime(o);
            o.nextChime = t + 2.8;
          }
        }
      }
    }

    let heading = (cameraYaw() + world.rotation.y) / DEG;
    heading = ((heading % 360) + 360) % 360;
    drawTape(heading);

    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }

  // ---------- 開始 ----------
  async function start() {
    const btn = $('go');
    btn.disabled = true;
    initAudio(); // 音はボタン操作の直後に準備する必要がある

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

    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      const video = $('cam');
      video.srcObject = stream;
      await video.play();
      camOk = true;
    } catch (err) {
      console.warn(err);
      document.body.classList.add('nocam');
      const mCam = $('mCam');
      if (mCam) mCam.disabled = true;
    }
    setBg(camOk ? 'cam' : 'pano');

    $('start').style.display = 'none';
    resize();
    loop();

    const msgs = [];
    if (!camOk) msgs.push('カメラを使えないため、360度画像の背景で表示しています。');
    setTimeout(() => {
      if (!sensorLive) {
        mode = 'drag';
        msgs.push('傾きセンサーを使えないため、ドラッグで見回せます。');
      }
      note.textContent = msgs.join(' ');
    }, 1500);
    note.textContent = msgs.join(' ');
  }

  // LP の背景に 360 度背景をぼかして敷く（自動生成の背景は描いた絵を使う）
  const lpPano = $('lpPano');
  if (lpPano) {
    const url =
      config.background.type === 'image'
        ? config.background.file
        : proceduralCanvas.toDataURL('image/jpeg', 0.8);
    lpPano.style.backgroundImage = `url("${url}")`;
  }

  buildObjects();

  if (editor?.mode === 'lp') {
    startLpEditor();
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
    $('start').style.display = 'none';
    resize();
    loop();
    return;
  }

  $('go').addEventListener('click', start);
  // ページの HTML では押せない状態で出し、three.js とこのスクリプトを読み終えてから押せるようにする
  $('go').disabled = false;
}
