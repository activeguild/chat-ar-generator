/**
 * 画面の下に隠れている部品を、スクロールして見えたときに現れさせる（docs/specs/lp-scroll-entrance.md）。
 * 360 度・画像トラッキングのどちらの生成ページも呼ぶ。HTML や CSS で始めから隠しておくと、このプログラムが
 * 届かないときに LP を読めないので、動き出したときに隠れている部品だけを待たせる
 */
export function revealOnScroll() {
  if (!window.IntersectionObserver) return;
  const start = document.getElementById('start');
  const { bottom } = start.getBoundingClientRect();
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
  for (const part of start.querySelectorAll('[data-lp-enter]')) {
    if (part.getBoundingClientRect().top < bottom) continue;
    part.classList.add('lp-wait');
    observer.observe(part);
  }
}
