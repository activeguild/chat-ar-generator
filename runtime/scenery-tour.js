// 景色めぐり（docs/specs/scene-tour.md）。体験する人が押すたびに、背景の景色を順に替える

// 暗くなる・明るくなるのにかける秒数。何度も押して替えるので、全部見つけたときの切り替えより短い
const DIM_SECONDS = 0.35;
const BRIGHTEN_SECONDS = 0.5;

/**
 * count は景色の数で、0 番が始めの景色。画像は粗いもの（rough。無いこともある）と元のもの（fine）の 2 つがある。
 * load(i, kind, done, failed) で画像を頼み（failed を呼ぶのは、頼んだ後にする）、show は球に貼る画像、light は背景の明るさ（0〜1）、
 * tell は選んでいる景色の番号、lost は読めなくて元の景色に戻ったことを渡して呼ぶ。
 * スマホの描画のメモリに大きな画像を何枚も載せないよう、元の画像は見せている景色のものだけを持つ
 */
export function createSceneTour({ count, load, show, light, tell, lost, instant }) {
  const places = Array.from({ length: count }, () => ({
    rough: null,
    fine: null,
    asked: new Set(), // 頼んで、まだ届いていない画像の種類
  }));
  let chosen = 0; // 選んでいる景色
  let shown = 0; // 球に貼ってある景色
  let brightness = 1;
  const pictureOf = (i) => places[i].fine ?? places[i].rough;

  function dropFine(i) {
    places[i].fine?.dispose();
    places[i].fine = null;
  }
  function choose(i) {
    // 選んだだけで、まだ見せていない景色の画像は手放す
    if (chosen !== shown) dropFine(chosen);
    chosen = i;
    tell(i);
  }
  function swap() {
    const before = shown;
    shown = chosen;
    show(pictureOf(shown));
    dropFine(before);
    // 粗い画像は小さいので持っておき、描画のメモリからだけ下ろす（もう一度貼れば three.js が載せ直す）
    places[before].rough?.dispose();
  }
  /** 画像が揃ったか、もう届かないかを見て、次の動きを決める */
  function settle(i) {
    if (i !== chosen || chosen === shown) return;
    if (pictureOf(i)) {
      if (instant) swap();
    } else if (places[i].asked.size === 0) {
      choose(shown);
      lost();
    }
  }
  function ask(i, kind) {
    const place = places[i];
    if (place[kind] || place.asked.has(kind)) return;
    place.asked.add(kind);
    load(
      i,
      kind,
      (tex) => arrive(i, kind, tex),
      () => {
        place.asked.delete(kind);
        settle(i);
      },
    );
  }
  function arrive(i, kind, tex) {
    const place = places[i];
    place.asked.delete(kind);
    if (kind === 'fine' && i !== chosen && i !== shown) {
      tex.dispose();
      return;
    }
    place[kind] = tex;
    if (i === shown && pictureOf(i) === tex) {
      show(tex);
      if (kind === 'fine') place.rough?.dispose();
    }
    settle(i);
  }
  function askBoth(i) {
    ask(i, 'rough');
    ask(i, 'fine');
  }
  return {
    /** 始めの景色を読む */
    begin() {
      askBoth(0);
    },
    /** 粗い画像だけを、先に読んでおく */
    prepare() {
      for (let i = 1; i < count; i++) ask(i, 'rough');
    },
    /** 次（1）・前（-1）の景色へ */
    go(step) {
      choose((chosen + step + count) % count);
      askBoth(chosen);
      settle(chosen);
    },
    update(dt) {
      const leaving = chosen !== shown && pictureOf(chosen) !== null;
      if (leaving) {
        brightness -= dt / DIM_SECONDS;
        if (brightness <= 0) {
          brightness = 0;
          swap();
        }
      } else {
        if (brightness === 1) return;
        brightness = Math.min(1, brightness + dt / BRIGHTEN_SECONDS);
      }
      light(brightness);
    },
  };
}
