// 画像トラッキングの画像・文字の部品を銀色の面で隠し、指でこすると出てくるようにする（docs/specs/part-scratch.md）。
// 面を別の板にすると、描く順・影・手に取る動きのすべてで 2 枚の板をそろえることになるので、
// 中身と面を 1 枚の絵に重ねて描き、部品の材質の絵と差し替える。こすり終えたら、元の絵に戻す
import { createScratchGrid, ENOUGH, paintSilver, TEXT } from './scratch-surface.js';

/** 重ねた絵の長い辺（px） */
const LONG_SIDE = 1024;
/** 消える幅の半分の、板の大きさ（広さの平方根）に対する割合。細長い文字の板でも写真でも、同じくらいの手間でこすれる */
const RUB = 0.1;
/** 残りの面が薄くなって消える長さ（秒） */
const FADE_SECONDS = 0.3;
/** 「こすらずに見る」を続けて 2 回押したとき、消えたボタンの後ろに当たる 2 回目を受けない長さ（ミリ秒） */
const DOUBLE_TAP_MS = 400;

/**
 * canvas は指を受ける所、dock は「こすらずに見る」を置く領域（画面の下の .hud）、
 * coveredAt は画面を押した所（pointerdown）のいちばん手前にある、面の残っている部品を返す関数（無ければ null）、
 * spotOn は指の所が板のどこに当たるか（uv。外れたら null）を返す関数、
 * isSeen は部品がいま見えているか、isBusy は手に取った物・説明が出ているかを返す関数、
 * onReveal は面が消え始めたときに呼ぶ
 */
export function createPartScratch(
  THREE,
  { canvas, dock, reduceMotion, dragPx, coveredAt, spotOn, isSeen, isBusy, onReveal },
) {
  const covers = new Map(); // 部品 → 面。消え終わったら外す
  let button = null;
  /** なぞっている指（id）と、その部品の面（cover）、前の位置（at。板から外れていたら null） */
  let finger = null;
  /** いまの押し方が、面への操作だったか。その後に届く click を、押したことにしないため */
  let press = null;
  let buttonAt = Number.NEGATIVE_INFINITY;
  /** いまの押し方が、「こすらずに見る」を続けて押した 2 回目か。離した時刻で決めると、少し長く置いた指がすり抜ける */
  let again = false;

  function makeCanvas(width, height) {
    const made = document.createElement('canvas');
    made.width = width;
    made.height = height;
    return made;
  }

  function buildButton() {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-line scratch-reveal';
    button.textContent = 'こすらずに見る';
    button.hidden = true;
    button.addEventListener('click', (e) => {
      const seen = [...covers.values()].filter(
        (cover) => cover.fading === null && isSeen(cover.part),
      );
      for (const cover of seen) reveal(cover);
      buttonAt = e.timeStamp;
      if (seen.length > 0) onReveal();
    });
    dock.prepend(button);
  }

  /** 中身の上に、残っている面を重ねて描く */
  function compose({ width, height, content, silver, ctx, texture, fading }) {
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(content, 0, 0, width, height);
    ctx.globalAlpha = 1 - Math.min(1, (fading ?? 0) / FADE_SECONDS);
    ctx.drawImage(silver, 0, 0);
    texture.needsUpdate = true;
  }

  function reveal(cover) {
    // なぞったまま「こすらずに見る」を押したときに、続きでもう 1 度出さない
    if (finger?.cover === cover) finger = null;
    cover.fading = reduceMotion ? FADE_SECONDS : 0;
  }

  /** 面を外し、元の絵に戻す */
  function finish({ part, material, plain, texture }) {
    material.map = plain;
    texture.dispose();
    covers.delete(part);
    part.covered = false;
  }

  function rubTo(e) {
    const { cover } = finger;
    const uv = isSeen(cover.part) ? spotOn(e, cover.part) : null;
    if (!uv) {
      finger.at = null;
      return;
    }
    const x = uv.x * cover.width;
    const y = (1 - uv.y) * cover.height;
    // 長さ 0 の線は描かれないので、押しただけの 1 点にもわずかな長さを付ける
    const from = finger.at ?? { x: x - 0.01, y };
    finger.at = { x, y };
    cover.pen.beginPath();
    cover.pen.moveTo(from.x, from.y);
    cover.pen.lineTo(x, y);
    cover.pen.stroke();
    cover.changed = true;
    if (cover.rub(from.x, from.y, x, y) < ENOUGH) return;
    reveal(cover);
    onReveal();
  }

  canvas.addEventListener('pointerdown', (e) => {
    again = e.timeStamp - buttonAt < DOUBLE_TAP_MS;
    // 離した知らせが届かないことがある。新しく触れた 1 本目で、前の指を忘れる
    if (e.isPrimary) {
      finger = null;
      press = null;
    }
    // なぞっている間の 2 本目の指で、視点を回り込ませない
    if (finger) {
      e.stopImmediatePropagation();
      return;
    }
    if (!e.isPrimary || e.button !== 0) return;
    const part = coveredAt(e);
    if (!part) return;
    // 手に取る動き・プレビューの回り込みを始めさせない（それらより先に登録している）
    e.stopImmediatePropagation();
    press = { part, x: e.clientX, y: e.clientY, moved: false };
    const cover = covers.get(part);
    if (cover.fading !== null) return;
    canvas.setPointerCapture(e.pointerId);
    finger = { id: e.pointerId, cover, at: null };
    rubTo(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > dragPx) press.moved = true;
    if (finger?.id === e.pointerId) rubTo(e);
  });
  // 端末が操作を取り上げると、pointerup も pointercancel も来ずに lostpointercapture だけが届くことがある
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => {
      if (finger?.id === e.pointerId) finger = null;
    });
  }

  return {
    /**
     * 部品の中身（絵のある材質）を面で隠す。描けない端末では、始めから見せる。
     * 中身が canvas なら、描いた物を失ったときに描き直すため、同じ絵の canvas を作る関数を redrawn で渡す
     */
    lay(part, material, redrawn) {
      const plain = material.map;
      const content = plain.image;
      const scale = LONG_SIDE / Math.max(content.width, content.height);
      const width = Math.max(1, Math.round(content.width * scale));
      const height = Math.max(1, Math.round(content.height * scale));
      const drawn = makeCanvas(width, height);
      const silver = makeCanvas(width, height);
      const [ctx, pen] = [drawn.getContext('2d'), silver.getContext('2d')];
      part.covered = ctx !== null && pen !== null;
      if (!part.covered) return;
      const radius = Math.sqrt(width * height) * RUB;
      // 1 行の文が、板の幅にも高さにも収まる大きさにする
      const size = Math.min((width * 0.9) / TEXT.length, height * 0.5);
      const coat = () => {
        paintSilver(pen, width, height, { size, radius });
        return createScratchGrid(width, height, radius, radius / 2);
      };
      const texture = new THREE.CanvasTexture(drawn);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const cover = {
        part,
        material,
        plain,
        width,
        height,
        content,
        silver,
        pen,
        ctx,
        texture,
        rub: coat(),
        /** 薄くなり始めてからの秒数。まだなら null */
        fading: null,
        changed: false,
      };
      compose(cover);
      material.map = texture;
      covers.set(part, cover);
      // 別のアプリから戻ったときなどに、ブラウザが描いた物を捨てて作り直すと、絵は透明に、線の描き方は元に戻る
      const onRestored = (made, redraw) =>
        made.addEventListener('contextrestored', () => {
          redraw();
          cover.changed = true;
        });
      onRestored(drawn, () => undefined);
      onRestored(silver, () => {
        cover.rub = coat();
      });
      if (redrawn) {
        onRestored(content, () => {
          content.getContext('2d').drawImage(redrawn(), 0, 0);
          plain.needsUpdate = true;
        });
      }
      if (!button) buildButton();
    },
    /** click が、面への操作（「こすらずに見る」を含む）の続きか。面を押しただけ（なぞっていない）なら、その部品を返す */
    endPress() {
      const last = press;
      press = null;
      return { taken: again || last !== null, part: last && !last.moved ? last.part : null };
    },
    /** 毎フレーム（描く前）に呼ぶ。elapsed は前からの秒数 */
    update(elapsed) {
      if (!button) return;
      for (const cover of covers.values()) {
        if (cover.fading === null) {
          if (cover.changed) compose(cover);
          cover.changed = false;
          continue;
        }
        cover.fading += elapsed;
        if (cover.fading >= FADE_SECONDS) finish(cover);
        else compose(cover);
      }
      const waits = (cover) => cover.fading === null && isSeen(cover.part);
      button.hidden = isBusy() || ![...covers.values()].some(waits);
    },
  };
}
