/**
 * 画面の下に隠れている部品を、スクロールして見えたときに現れさせる（docs/specs/lp-scroll-entrance.md）。
 * 360 度・画像トラッキングのどちらの生成ページも呼ぶ。HTML や CSS で始めから隠しておくと、このプログラムが
 * 届かないときに LP を読めないので、動き出したときに隠れている部品だけを待たせる
 */
export function revealOnScroll() {
  if (!window.IntersectionObserver) return;
  const start = document.getElementById('start');
  const observer = new IntersectionObserver(
    (entries) => {
      const { top } = start.getBoundingClientRect();
      let order = 0;
      for (const { target, isIntersecting, boundingClientRect } of entries) {
        if (!isIntersecting) continue;
        const passed = boundingClientRect.bottom <= top;
        target.style.setProperty('--lp-order', passed ? 0 : order++);
        target.classList.remove('lp-wait');
        observer.unobserve(target);
      }
    },
    // 一気に動かすと、画面に 1 度も入らずに通り過ぎる部品がある。上に広げて、それも入ったことにする
    { root: start, rootMargin: '1000000px 0px 0px 0px' },
  );
  const intro = start.querySelector('.intro');
  const hideBelow = () => {
    const { bottom } = start.getBoundingClientRect();
    const { top } = intro.getBoundingClientRect();
    for (const part of intro.querySelectorAll('[data-lp-enter]')) {
      // 「下から浮かび上がる」部品は、現れるまで本来より下に描かれている。並びの場所（offsetTop）で比べる
      if (top + part.offsetTop < bottom) continue;
      part.classList.add('lp-wait');
      observer.observe(part);
    }
  };
  hideBelow();
  // 画像の場所は届くまで空かないので、届くと後ろの部品が画面の下へ押し出される。読み進めた後は、もう見た部品を隠さない
  start.addEventListener('load', () => start.scrollTop === 0 && hideBelow(), true);
}
