// 景色めぐり（docs/specs/scene-tour.md）。体験する人が押すたびに、背景の景色を順に替える

// 暗くなる・明るくなるのにかける秒数。何度も押して替えるので、全部見つけたときの切り替えより短い
const DIM_SECONDS = 0.35;
const BRIGHTEN_SECONDS = 0.5;

/**
 * count は景色の数で、0 番が始めの景色。画像は粗いもの（rough。無いこともある）と元のもの（fine）の 2 つがある。
 * load(i, kind, done, failed) で画像を頼み（failed を呼ぶのは、頼んだ後にする）、show は球に貼る画像・景色の番号・元の画像か、
 * light は背景の明るさ（0〜1）、tell は選んでいる景色の番号と、まだ見せる画像が無いかと、自動で進んだか、lost は読めなくて元の景色に戻ったことを渡して呼ぶ。
 * スマホの描画のメモリに大きな画像を何枚も載せないよう、元の画像を載せるのは見せている景色のものだけにする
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
  let prepared = false;
  const pictureOf = (i) => places[i].fine ?? places[i].rough;

  function dropFine(i) {
    const place = places[i];
    place.fine?.dispose();
    // 代わりの粗い画像が無い景色では、描画のメモリからだけ下ろす（捨てると、通信が切れたときに戻れない）
    if (place.rough) place.fine = null;
  }
  function choose(i, auto = false) {
    // 選んだだけで、まだ見せていない景色の画像は手放す
    if (chosen !== shown) dropFine(chosen);
    chosen = i;
    tell(i, i !== shown && !pictureOf(i), auto);
  }
  function swap() {
    const before = shown;
    shown = chosen;
    show(pictureOf(shown), shown, places[shown].fine !== null);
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
    const seen = i === chosen || i === shown;
    // 始めの景色には粗い画像が無いこともある。どちらも無いうちは持っておき、一巡したら戻れるようにする
    if (kind === 'fine' && !seen && (i > 0 || place.rough)) {
      tex.dispose();
      return;
    }
    place[kind] = tex;
    if (kind === 'rough' && !seen) dropFine(i);
    if (i === shown && pictureOf(i) === tex) {
      show(tex, i, kind === 'fine');
      if (kind === 'fine') place.rough?.dispose();
    }
    settle(i);
  }
  function askBoth(i) {
    ask(i, 'rough');
    ask(i, 'fine');
  }
  function prepare() {
    prepared = true;
    for (let i = 1; i < count; i++) ask(i, 'rough');
  }
  function moveTo(i, auto) {
    choose(i, auto);
    askBoth(i);
    settle(i);
  }
  return {
    /** 始めの景色を読む */
    begin() {
      askBoth(0);
    },
    /** 粗い画像だけを、先に読んでおく */
    prepare,
    /** 次（1）・前（-1）の景色へ */
    go(step) {
      moveTo((chosen + step + count) % count, false);
    },
    /**
     * だれも触っていない間に、自動で次の景色へ（docs/specs/scene-tour-auto.md）。画像の届いていない景色は飛ばす。
     * 選んでから待つと、だれも押していないのに読み込み中・失敗の文が出る
     */
    advance() {
      // 替わっている途中
      if (chosen !== shown && pictureOf(chosen)) return;
      // 読めなかった画像を頼み直す。始めの景色が読み終わるまでは、邪魔をしない
      if (prepared) {
        prepare();
        if (!pictureOf(0)) askBoth(0);
      }
      const order = places.map((_, step) => (chosen + step + 1) % count);
      const next = order.find((i) => i !== chosen && i !== shown && pictureOf(i));
      if (next !== undefined) moveTo(next, true);
      // 押した景色が届かず、ほかに行ける景色も無ければ、見えている景色に戻す
      else if (chosen !== shown) moveTo(shown, true);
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

const LOADING = '景色を読み込んでいます…';
const BASE_LOST = '360度画像を読み込めませんでした。';
const SCENE_LOST = '景色を読み込めませんでした。';
const LOST_MS = 6000;

/**
 * 景色の読み込みの案内。say に文を渡して呼ぶ（空なら案内なし。始めは読み込み中の文が出ているものとする）。
 * 文はいつも「いま見えている景色」から決める。押したことや、見えていない景色の失敗で変えると、暗いまま案内が消えたり、
 * きれいに見えている景色の上に失敗の文が出たりする
 */
export function createTourGuide(say) {
  let base = 'loading'; // 始めの景色の元の画像（loading・ok・lost）
  let shown = 0;
  let chosen = 0;
  let waiting = false;
  let timer = null;
  let said = LOADING;
  function textNow() {
    if (timer !== null) return SCENE_LOST;
    if (waiting || (shown === 0 && base === 'loading')) return LOADING;
    return shown === 0 && base === 'lost' ? BASE_LOST : '';
  }
  // 案内の欄はほかの知らせも使うので、変わったときだけ渡す
  function tellNow() {
    const text = textNow();
    if (text === said) return;
    said = text;
    say(text);
  }
  function stopTimer() {
    clearTimeout(timer);
    timer = null;
  }
  return {
    /** 始めの景色の元の画像が届いた・読めなかった */
    settleBase(ok) {
      base = ok ? 'ok' : 'lost';
      tellNow();
    },
    /** 景色を選んだ。noPicture は、まだ見せる画像が無いか */
    choose(i, noPicture) {
      stopTimer();
      chosen = i;
      waiting = noPicture;
      tellNow();
    },
    show(i, fine) {
      shown = i;
      // 待っている間に、まだ見えている元の景色の画像が届くこともある
      if (i === chosen) waiting = false;
      if (i === 0 && fine) base = 'ok';
      tellNow();
    },
    lost() {
      stopTimer();
      timer = setTimeout(() => {
        timer = null;
        tellNow();
      }, LOST_MS);
      tellNow();
    },
  };
}
