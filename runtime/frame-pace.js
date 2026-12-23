// 描くのが間に合わない端末でだけ、3D の画面の細かさ（CSS の 1 px あたりの画素の数）を下げて、動きをなめらかに保つ
// （docs/specs/ar360-smooth-on-slow-device.md）

const SLOW_MS = 40; // これより長くかかるコマは間に合っていない。省電力の端末の 1/30 秒より上に置く
const STEPS = [1.5, 1];
const GAIN = 0.9; // 下げた意味があったとみなす、始めの値と比べた長さ
const WARM_UP_MS = 3000; // 始めは登場の動き・カメラの準備で一時的に重い
const SETTLE_MS = 500; // 細かさを変えた直後は、描く場所の作り直しで重い
const WINDOW_MS = 2000;
const GAP_MS = 1000; // これ以上空いたら、画面が隠れていたとみなす
const ROUNDING_MS = 0.1; // 時計の丸めで、境目ちょうどが越えたことになるのを防ぐ

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * 返したもの: tick(now, watching)（毎フレーム呼ぶ。now はミリ秒、watching が false の間は測らない）、
 * atFull(draw)（始めの細かさで draw を呼び、いまの細かさに戻す。戻したら true。画面は消えているので描き直すこと）
 */
export function createFramePace(renderer) {
  const full = renderer.getPixelRatio();
  const steps = STEPS.filter((step) => step < full);
  let ratio = full;
  let floorPace = null; // いちばん下の値でも間に合わなかったときの、1 コマの長さ
  let interrupted = false; // 始めの値を試している間に中断したことがあるか
  let last = null;
  let from = null; // 測り始める時刻
  let gaps = [];

  function set(next) {
    ratio = next;
    renderer.setPixelRatio(next);
  }

  function judge(now) {
    const pace = median(gaps);
    gaps = [];
    from = now;
    if (floorPace !== null) {
      // 始めの値を試し終えた。描く画素の数が原因でなければ、粗くしただけになるので、このままにする
      if (floorPace <= pace * GAIN + ROUNDING_MS) set(STEPS[STEPS.length - 1]);
      done = true;
      return;
    }
    if (pace <= SLOW_MS + ROUNDING_MS) return;
    if (steps.length > 0) set(steps.shift());
    else {
      // 効果は、下げる前の記録ではなく、続けて測り直して比べる（花火などで、時間がたつと負荷そのものが変わる）
      floorPace = pace;
      set(full);
    }
    from = now + SETTLE_MS;
  }

  let done = steps.length === 0;
  return {
    tick(now, watching) {
      if (done) return;
      const gap = last === null ? 0 : now - last;
      last = now;
      from ??= now + WARM_UP_MS;
      if (!watching || gap >= GAP_MS) {
        gaps = [];
        from = Math.max(from, now);
        if (floorPace !== null) {
          // 続けて測れなかったので比べられない。いちばん下に戻し、次に間に合わなかったときに試し直す
          // （試すこと自体で止まる端末で上げ下げをくり返さないよう、試し直すのは 1 回だけ）
          floorPace = null;
          set(STEPS[STEPS.length - 1]);
          from = now + SETTLE_MS;
          done = interrupted;
          interrupted = true;
        }
        return;
      }
      if (now - gap < from) return;
      gaps.push(gap);
      if (now - from >= WINDOW_MS) judge(now);
    },
    atFull(draw) {
      if (ratio === full) {
        draw();
        return false;
      }
      renderer.setPixelRatio(full);
      try {
        draw();
      } finally {
        renderer.setPixelRatio(ratio);
      }
      return true;
    },
  };
}
