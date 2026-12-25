// 見つけるゲームで、しばらく見つからないとき、残りの物がどちらにあるかを知らせる（docs/specs/find-game-hint.md）
const WAIT = 20;
/** 画面の端で揺れている間、文が何度も替わって読み上げられないよう、これだけ続いてから替える（秒） */
const SETTLE = 0.5;

/**
 * 見ている向き forward（長さ 1）にいちばん近い物。items は { x, y, z } を持つ at（体験する人が原点）の並び。
 * 物が無ければ null
 */
export function nearestInView(forward, items) {
  let best = null;
  let most = -Infinity;
  for (const item of items) {
    const { x, y, z } = item.at;
    const cos = (x * forward.x + y * forward.y + z * forward.z) / (Math.hypot(x, y, z) || 1);
    if (cos > most) {
      most = cos;
      best = item;
    }
  }
  return best;
}

/**
 * pick() は知らせる物を返す（残りが無ければ null）。point(item) はその物を指す矢印を出し（null なら消す）、
 * 見える所にあるかを返す。ordered は、決めた順番で見つけるゲームか。
 * 返したもの: step(dt, busy, hidden)（毎コマ呼ぶ。出す文を返し、出さない間は ''。busy の間は、出るまでの時間を数えない。
 * hidden の間は、出ている矢印と文も隠し、終わると同じ物をまた指す）、
 * reset()（見つけた・遊び直した。消して、数え直す）
 */
export function createFindHint({ pick, point, ordered }) {
  const subject = ordered ? '次に見つける物' : 'まだ見つけていない物';
  let idle = 0;
  let target = null;
  let inside = false; // いまの文が「画面の中」か
  let changing = 0; // 文と違う所にある秒数
  let text = '';

  function write() {
    text = inside ? `${subject}は、画面の中です` : `${subject}は、矢印の先です`;
  }
  return {
    reset() {
      idle = 0;
      text = '';
      if (target) point(null);
      target = null;
    },
    step(dt, busy, hidden = false) {
      if (!target) {
        if (!busy) idle += dt;
        if (busy || idle < WAIT) return '';
        target = pick();
        if (!target) return '';
        inside = point(target);
        changing = 0;
        write();
        return text;
      }
      if (hidden) {
        point(null);
        return '';
      }
      changing = point(target) === inside ? 0 : changing + dt;
      if (changing >= SETTLE) {
        inside = !inside;
        changing = 0;
        write();
      }
      return text;
    },
  };
}
