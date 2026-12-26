// 置いた物を押すと画面の下に出る説明（画像トラッキングは docs/specs/part-tap-info.md、360 度は ar360-tap-info.md。
// 前へ・次へは info-tour.md、見つけるゲームは find-game-info.md、写真は info-photo.md）。
// 「＋」の印は物の子にせず anchor に置く（編集画面の選択の枠と、押した物の判定に入れないため）。

/** 物が見えていて、まだ 1 度も開いていない間に出す案内 */
export const INFO_HINT = '「＋」の付いた物を押すと、説明が出ます';

/** 印の大きさ（画像の幅に対する割合）と、画面での下限・上限（px） */
const MARK_SIZE = 0.1;
const MARK_PX = [26, 52];
/** 形の印を中心から右上へずらす幅（形の大きさに対する割合） */
const SHAPE_OFFSET = 0.35;
/** 続けて 2 回押したときの 2 回目を受けない長さ（ミリ秒） */
const DOUBLE_TAP_MS = 400;
/** 同じ面に重なっているとみなす距離の差。面に寝かせた物どうしは、どちらに先に当たるかが誤差で決まる */
const SAME_PLANE = 1e-3;
/** 描いたときに奥行きの差が出ないとみなす、距離に対する差の割合（計算の誤差と、奥行きの記録の細かさの程度） */
const SAME_DEPTH = 1e-5;
/** 透明度を読む画像の大きさの上限（px）と、押せないとみなす薄さ（0〜255） */
const ALPHA_SIZE = 256;
const ALPHA_MIN = 26;
const KEY_GREEN = 0.14;

const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));

function element(tag, props) {
  return Object.assign(document.createElement(tag), props);
}

const PAPER = '#FFFFFF';
const INK = '#1A1C22';

function markTexture(THREE, ground, ink) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  // どんな色の物・映像の上でも見えるよう、丸を地と反対の色で縁取る。大きさの下限は絵の大きさで決めるので、端まで描く
  g.beginPath();
  g.arc(64, 64, 60, 0, Math.PI * 2);
  g.fillStyle = ground;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = ink;
  g.stroke();
  g.fillStyle = ink;
  g.fillRect(34, 57, 60, 14);
  g.fillRect(57, 34, 14, 60);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 画像の透明度の表。押した所が透明かを見るために使う */
function alphaTable(image) {
  const shrink = Math.min(1, ALPHA_SIZE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * shrink));
  const height = Math.max(1, Math.round(image.height * shrink));
  const g = element('canvas', { width, height }).getContext('2d');
  g.drawImage(image, 0, 0, width, height);
  return { width, height, data: g.getImageData(0, 0, width, height).data };
}

/** グリーンスクリーンの動画の、いま消えている所か（image-tracking.js のシェーダーが半分より薄くする緑） */
function keyedOut(video, uv) {
  const g = element('canvas', { width: 1, height: 1 }).getContext('2d');
  const x = Math.floor(uv.x * video.videoWidth);
  const y = Math.floor((1 - uv.y) * video.videoHeight);
  g.drawImage(video, x, y, 1, 1, 0, 0, 1, 1);
  const [red, green, blue, alpha] = g.getImageData(0, 0, 1, 1).data;
  return alpha === 0 || (green - Math.max(red, blue)) / 255 > KEY_GREEN;
}

/**
 * dock は説明と案内を出す領域（画面の下の .hud）、viewport は画面の大きさ（CSS の px）を返す関数。
 * 部品（part）は image-tracking.js のもの（360 度は ar360.js が同じ形で渡す）で、settled（登場し終えたか）と
 * place（holder・body・height）を読む。見つけるゲームのように、登場しても開けない間があるなら、登場し終えたかを arrived で渡す。isShown が false の間は印と案内を隠す。
 * hintsBehind なら、印がカメラの後ろにあっても案内を出す。
 * steps が false なら、説明のある部品が 2 つ以上でも「前へ」「次へ」と番号を出さない。
 * onStep は「前へ」「次へ」で開いた部品を受け取る。pointAt は、毎コマ、説明の出ている部品とカードの上の端の位置（px）を
 * 受け取る（説明が出ていない・説明のある部品が 1 つだけのときは、部品の代わりに null）。
 * isStray は click を受け取り、ほかの画面を閉じたときの続きなど、カードのボタンを押したつもりのない押し方かを返す
 */
export function createPartInfo(
  THREE,
  {
    camera,
    anchor,
    dock,
    viewport,
    reduceMotion,
    showHint,
    isShown = () => anchor.visible,
    hintsBehind = false,
    steps = true,
    onStep = (_part) => {},
    pointAt = (_part, _cardTop) => {},
    isStray = (_click) => false,
  },
) {
  const items = [];
  let textures = null;
  let hint = null;
  let card = null;
  let place = null; // 何番目か（number）の行（row）と、「閉じる」（close）、「前へ」「次へ」の行（steps）
  let current = null; // 説明が出ている物（items の 1 つ）
  let openedAt = null;
  let closedAt = Number.NEGATIVE_INFINITY;
  let used = false;
  const at = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const depthAt = new THREE.Vector3();
  const scale = new THREE.Vector3();

  function buildDom() {
    hint = element('p', { className: 'note part-info-hint', textContent: INFO_HINT, hidden: true });
    card = element('div', { className: 'panel part-info', hidden: true });
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-labelledby', 'part-info-title');
    const heading = element('h2', { id: 'part-info-title' });
    const body = element('div', { className: 'part-info-body' });
    // 「前へ」「次へ」で替わっても、選ばれている所はボタンのままなので、替わったことを読み上げさせる
    body.setAttribute('aria-live', 'polite');
    place = {
      row: element('div', { className: 'part-info-where' }),
      number: element('span', {}),
    };
    place.row.append(place.number);
    place.steps = element('div', { className: 'part-info-buttons' });
    const button = (className, innerHTML, press) => {
      const made = element('button', { type: 'button', className, innerHTML });
      made.addEventListener('click', (e) => {
        if (!isStray(e)) press();
      });
      return made;
    };
    const icon = (name) => `<i class="icon icon-${name}" aria-hidden="true"></i>`;
    place.close = button('btn-close', icon('close'), () => {
      close();
    });
    place.close.setAttribute('aria-label', '閉じる');
    place.steps.append(
      button('btn btn-line', `${icon('prev')}<span>前へ</span>`, () => step(-1)),
      button('btn btn-main', `<span>次へ</span>${icon('next')}`, () => step(1)),
    );
    card.append(place.close, body, place.steps);
    body.append(place.row, heading);
    dock.prepend(card, hint);
    window.addEventListener('keydown', (e) => {
      // 写真のプレビューなど、先に働いた Esc（処理済みの印が付く）と、それを押し続けた分では閉じない
      if (e.key === 'Escape' && !e.repeat && !e.defaultPrevented) hide();
    });
  }

  function hide() {
    if (openedAt === null) return;
    openedAt = null;
    current = null;
    closedAt = performance.now();
    card.hidden = true;
    document.body.classList.remove('info-open');
  }

  /** 開いていれば閉じて true を返す。出た直後は、続けて押した 2 回目とみなして閉じない（true は返す） */
  function close() {
    if (openedAt === null) return false;
    if (performance.now() - openedAt >= DOUBLE_TAP_MS) hide();
    return true;
  }

  /**
   * 説明の写真（docs/specs/info-photo.md）を読み始める。押したときに待たせないよう、登場したら先に読んでおく。
   * 読めなければ外し、次に開いたときに読み直す（毎コマは読み直さない）
   */
  function loadPhoto(item) {
    const { heading, photo } = item.part.spec.info;
    if (!photo || item.photo) return;
    const img = element('img', { className: 'part-info-photo', alt: `${heading}の写真` });
    img.draggable = false;
    img.addEventListener('error', () => {
      if (img.isConnected) card.classList.remove('with-photo');
      img.remove();
      item.photo = null;
    });
    img.src = `./${photo}`;
    item.photo = img;
  }

  function show(item) {
    current = item;
    const several = steps && items.length > 1;
    for (const part of [place.row, place.steps]) part.hidden = !several;
    place.number.textContent = `${items.indexOf(item) + 1} / ${items.length}`;
    const { heading, text } = item.part.spec.info;
    card.querySelector('h2').textContent = heading;
    for (const old of card.querySelectorAll('.part-info-photo, p')) old.remove();
    const body = card.querySelector('.part-info-body');
    loadPhoto(item);
    card.classList.toggle('with-photo', Boolean(item.photo));
    if (item.photo) body.append(item.photo);
    if (text !== '') body.append(element('p', { textContent: text }));
    card.hidden = false;
    // 見出しが折り返した分だけ写真を縮め、文が見えるようにする（ar360.css の .part-info-photo）
    card.style.setProperty('--heading', `${card.querySelector('h2').offsetHeight}px`);
    body.scrollTop = 0;
  }

  /** takeFocus が false なら、開いてもフォーカスを移さない */
  function open(part, takeFocus = true) {
    show(items.find((item) => item.part === part));
    openedAt = performance.now();
    used = true;
    hint.hidden = true;
    document.body.classList.add('info-open');
    if (takeFocus) place.close.focus({ preventScroll: true });
  }

  /** となりの説明に替える。まだ登場していない物は飛ばす */
  function step(direction) {
    // 物を続けて押した 2 回目が、出たばかりのボタンに当たることがある
    if (performance.now() - openedAt < DOUBLE_TAP_MS) return;
    const count = items.length;
    let index = items.indexOf(current);
    do index = (index + direction + count) % count;
    while (!items[index].appeared && items[index] !== current);
    if (items[index] === current) return;
    show(items[index]);
    onStep(current.part);
  }

  function add(part, solid) {
    if (items.length === 0) {
      textures = {
        plain: markTexture(THREE, PAPER, INK),
        current: markTexture(THREE, INK, PAPER),
      };
      buildDom();
    }
    const mark = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.plain,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    // ほかの部品に隠れないよう、最後に重ねて描く
    mark.renderOrder = 100;
    mark.visible = false;
    anchor.add(mark);
    items.push({
      part,
      solid,
      mark,
      x: 0,
      y: 0,
      radius: 0,
      appeared: false,
      preloaded: false,
      photo: null,
    });
  }

  /** 印の置き場所と大きさを、物とカメラに合わせる。画面での位置（px）も控える（押した所との比較に使う） */
  function placeMark(item, time) {
    const { part, solid, mark } = item;
    const { body, height } = part.place;
    mark.visible = false;
    // 画像などは読み込むまで高さが決まらない
    // 銀色の面で隠れている間（part-scratch.js）は、説明も出さない
    if (!part.settled || part.covered || height === undefined) return;
    at.set(solid ? 0 : 0.5, solid ? 0 : height / 2, 0);
    body.localToWorld(at);
    seen.copy(at).applyMatrix4(camera.matrixWorldInverse);
    if (seen.z >= 0) return;
    const view = viewport();
    const pxPerMeter = ((camera.projectionMatrix.elements[5] / -seen.z) * view.height) / 2;
    const unit = anchor.getWorldScale(scale).x * pxPerMeter;
    const pulse = reduceMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 3);
    const px = clamp(MARK_SIZE * unit * pulse, MARK_PX);
    // 見る向きが変わっても右上に出るよう、画面の上でずらす
    const offset = solid ? SHAPE_OFFSET * body.getWorldScale(scale).x * pxPerMeter : 0;
    mark.center.setScalar(0.5 - offset / px);
    mark.scale.setScalar(px / unit);
    seen.copy(at).project(camera);
    item.x = ((seen.x + 1) / 2) * view.width + offset;
    item.y = ((1 - seen.y) / 2) * view.height - offset;
    item.radius = px / 2;
    mark.position.copy(anchor.worldToLocal(at));
    mark.visible = true;
  }

  const alphas = new WeakMap();
  /** 透明な所に当たったか。文字の板は、字のすき間も押せるように、板の全体を物とみなす */
  function transparent({ object, uv }, { type }) {
    const { map, userData } = object.material ?? {};
    if (!uv || type === 'text') return false;
    if (userData?.greenScreen) return keyedOut(userData.greenScreen, uv);
    const image = map?.image;
    if (!(image instanceof HTMLImageElement || image instanceof HTMLCanvasElement)) return false;
    if (!alphas.has(image)) alphas.set(image, alphaTable(image));
    const { width, height, data } = alphas.get(image);
    const column = Math.min(width - 1, Math.floor(uv.x * width));
    const row = Math.min(height - 1, Math.floor((1 - uv.y) * height));
    return data[(row * width + column) * 4 + 3] < ALPHA_MIN;
  }

  /** 画面の (x, y) に印がある物。margin は印のまわりで当たりとみなす幅（px）。重なったら近いほう */
  function markAt(x, y, margin) {
    let nearest = null;
    let best = Number.POSITIVE_INFINITY;
    for (const item of items) {
      const distance = Math.hypot(item.x - x, item.y - y);
      if (!item.mark.visible || distance > item.radius + margin || distance >= best) continue;
      nearest = item.part;
      best = distance;
    }
    return nearest;
  }

  /** 当たった物（three.js の物）の部品 */
  function ownerOf(object, parts) {
    for (let o = object; o; o = o.parent) {
      const found = parts.find((part) => part.place.holder === o);
      if (found) return found;
    }
    return null;
  }

  /** 押した所にある物を、手前から並べる（かざした画像と同じ地・透明な所は除く） */
  function solidAt(hits, parts) {
    const solid = [];
    for (const hit of hits) {
      // 奥行きだけを書く、見えない板（image-tracking.js の seal）は、元の板と同じ所にある
      if (hit.object.material?.colorWrite === false) continue;
      const part = ownerOf(hit.object, parts);
      // 画像全体に重ねた動画は、かざした画像と同じ地とみなす
      if (part && !part.spec.fitImage && !transparent(hit, part.spec)) solid.push({ hit, part });
    }
    return solid;
  }

  /** 板 a が、b より後に描かれるか。three.js が透ける物を並べる順（renderOrder → 遠い順 → id）と同じに比べる */
  function drawnAfter(a, b) {
    if (a.renderOrder !== b.renderOrder) return a.renderOrder > b.renderOrder;
    const [mine, other] = [a, b].map((mesh) => {
      const { center } = mesh.boundingSphere ?? mesh.geometry.boundingSphere;
      depthAt.copy(center).applyMatrix4(mesh.matrixWorld);
      return depthAt.applyMatrix4(camera.matrixWorldInverse).z;
    });
    return mine === other ? a.id > b.id : mine > other;
  }

  /** 奥の当たり b が、手前の当たり a の上に見えるか。ふつうは手前が見え、奥行きに差の無い板は後に描いたほうが見える */
  function coversFront(b, a) {
    const [upper, lower] = [b, a].map(({ part }) => part.place.layer);
    // 塗り重ねる板（image-tracking.js の layBoards）は、動いて奥行きが入れ替わっても、決めた順に見える
    const painted =
      upper &&
      lower &&
      [a, b].every(({ hit }) => hit.object.material.depthWrite === false) &&
      (a.part.spec.z === b.part.spec.z || (!upper.at && !lower.at));
    const level = b.hit.distance - a.hit.distance <= SAME_DEPTH * a.hit.distance;
    return (painted || level) && drawnAfter(b.hit.object, a.hit.object);
  }

  const frontOf = (solid) => solid.reduce((a, b) => (coversFront(b, a) ? b : a)).part;

  return {
    add,
    open,
    close,
    /** 開いていれば、出た直後でも閉じる（ほかのカードを出す前に使う） */
    hide,
    isOpen: () => openedAt !== null,
    /** カードの上の端の位置（px） */
    cardTop: () => card.getBoundingClientRect().top,
    /** 開いた・閉じた直後か。続けて押した 2 回目で、別の物が開いたり演出が出たりしないようにする */
    settling: () => performance.now() - (openedAt ?? closedAt) < DOUBLE_TAP_MS,
    markAt,
    /** 押した所のいちばん手前の部品。文字は数えない（写真に重ねた見出しの上を押しても、写真を取れるように） */
    frontPart(hits, parts) {
      const solid = solidAt(hits, parts).filter(({ part }) => part.spec.type !== 'text');
      if (solid.length === 0) return null;
      return frontOf(solid);
    },
    /**
     * チャットの画面で直す部品（docs/specs/chat-point-part.md）。押した所の「＋」の印の部品か、いちばん上に見える部品。
     * 文字も数える。ほかに無ければ、印のまわりのゆとり（margin）、画像全体に重ねた動画の順に見る
     */
    touchedPart({ hits, parts, x, y, margin }) {
      const marked = markAt(x, y, 0);
      if (marked) return marked;
      const solid = solidAt(hits, parts);
      if (solid.length > 0) return frontOf(solid);
      const owners = hits.map(({ object }) => ownerOf(object, parts));
      return markAt(x, y, margin) ?? owners.find((part) => part?.spec.fitImage) ?? null;
    },
    /**
     * 押した所にあるもの。part は説明のある物、button は押せるボタンに当たったもの（どちらも無ければ null。
     * 両方になることは無い）。plain は、いちばん手前がボタンでも説明のある物でもない物か。
     * hits は全部品（parts）に当てた結果の手前からの並びで、isButton は押せるボタンに当たったものかを返す
     */
    pressed({ hits, parts, x, y, margin, isButton }) {
      // 印はいつも手前に見えるので先に見る
      const marked = markAt(x, y, 0);
      if (marked) return { part: marked, button: null, plain: false };
      const solid = solidAt(hits, parts);
      // 印のまわりのゆとりは、別の物を押したときには使わない
      if (solid.length === 0) return { part: markAt(x, y, margin), button: null, plain: false };
      const front = solid.filter(({ hit }) => hit.distance - solid[0].hit.distance <= SAME_PLANE);
      const isPressed = ({ hit }) => isButton(hit);
      const button = front.find(isPressed);
      if (button) return { part: null, button: button.hit, plain: false };
      const explained = front.find(({ part }) => part.spec.info && !part.covered);
      if (explained) return { part: explained.part, button: null, plain: false };
      // 後ろのボタンは、いちばん手前の押せる板のものだけ（板のボタンでない所は、その後ろへ通さない）
      const board = solid.find(({ hit }) => hit.object.userData.buttons)?.hit;
      const behind = solid.find(
        (item) => isPressed(item) && item.hit.distance - board.distance <= SAME_PLANE,
      );
      return { part: null, button: behind?.hit ?? null, plain: true };
    },
    /** 毎フレーム（描く前）に呼ぶ。time は秒 */
    update(time) {
      if (items.length === 0) return;
      camera.updateMatrixWorld();
      anchor.updateMatrixWorld();
      const shown = isShown();
      for (const item of items) {
        // かざす画像を見失うと、登場は始めに戻る。スマホを下ろして読んでいる間も移れるよう、別に覚える
        item.appeared ||= item.part.settled && !item.part.covered;
        if (!item.preloaded && (item.part.arrived ?? item.part.settled)) {
          item.preloaded = true;
          loadPhoto(item);
        }
        if (shown) placeMark(item, time);
        else item.mark.visible = false;
        item.mark.material.map = item === current ? textures.current : textures.plain;
      }
      const inView = ({ part, mark }) => mark.visible || (hintsBehind && part.settled);
      hint.hidden = !showHint || used || !shown || !items.some(inView);
      if (!steps) return;
      if (current && items.length > 1) pointAt(current.part, card.getBoundingClientRect().top);
      else pointAt(null, 0);
    },
  };
}
