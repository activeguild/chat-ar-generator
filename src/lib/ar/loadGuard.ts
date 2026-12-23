/** 開いてから、この長さがたっても開始ボタンが押せなければ「時間がかかっています」を出す */
export const SLOW_MS = 8000;

// ar360.css が届かなくても読めるよう、見た目もページに直接書く。env() を知らない古いブラウザは、その行だけを捨てる
const STYLE = `<style>
.load-trouble { position: fixed; left: 12px; right: 12px; bottom: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 12px); z-index: 6; box-sizing: border-box; max-width: 416px; margin: 0 auto; padding: 14px 16px; border-radius: 12px; background: #fbf7ef; color: #14213d; box-shadow: 0 4px 18px rgba(0, 0, 0, 0.4); font-family: "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif; text-align: center; }
.load-trouble p { margin: 0 0 10px; font-size: 0.9rem; line-height: 1.6; text-align: left; }
.load-trouble button { padding: 12px 22px; border: 0; border-radius: 999px; background: #14213d; color: #fbf7ef; font: inherit; font-size: 1rem; font-weight: 700; cursor: pointer; }
.load-trouble-bare { top: 0; right: 0; bottom: 0; left: 0; max-width: none; padding: 30vh 24px 0; border-radius: 0; }
.load-trouble-bare p { max-width: 384px; margin: 0 auto 10px; }
.load-failed #start { padding-bottom: 14rem; padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 13rem); }
</style>
`;

/**
 * 体験のプログラムを読み込めない・時間がかかるときの案内（docs/specs/ar-load-trouble.md）。files は、生成ページが
 * 読む JavaScript と CSS の名前。
 * CSS を待つ間は後ろの script が動かないので、<head> の CSS より前に置く。プログラムが読めないときに動くものなので、
 * 別のファイルにせずページに直接書き、ES モジュールを知らないブラウザでも読める書き方（ES5）だけを使う
 */
export function loadGuard(files: string[]): string {
  return `${STYLE}<script>
(function () {
  var files = ${JSON.stringify(files)};
  var root = document.documentElement;
  var page = strip(window.location.href);
  var folder = page.replace(/[^/]*$/, '');
  var failed = false;
  var box = null;
  var timer;
  var observer;
  function strip(url) {
    return String(url).replace(/[?#].*$/, '');
  }
  // 置いた先のサイトやアプリが足した script・CSS の失敗は、AR の読み込みの失敗ではないので数えない
  function isOurs(url) {
    var name = strip(url);
    return name.indexOf(folder) === 0 && files.indexOf(name.slice(folder.length)) >= 0;
  }
  // Chrome は、通信が失敗した CSS にも空の sheet を付ける
  function pendingStyles() {
    var pending = [];
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      if (isOurs(links[i].href) && (!links[i].sheet || links[i].loadFailed)) pending.push(links[i]);
    }
    return pending;
  }
  // 見た目がそろい、開始ボタンが押せるか、LP を閉じて始まっているか、3D を使えない案内（ar360.js）が出ているか
  function settled() {
    var start = document.getElementById('start');
    var go = document.getElementById('go');
    if (!start || !go || pendingStyles().length > 0) return false;
    return !go.disabled || start.style.display === 'none' || start.querySelector('.lp-unsupported') !== null;
  }
  // 見た目の無い LP は読めないので、CSS が届くまでは画面全体を覆う
  function fit() {
    var bare = !document.getElementById('start') || pendingStyles().length > 0;
    if (box) box.className = bare ? 'load-trouble load-trouble-bare' : 'load-trouble';
  }
  function remove() {
    if (box) root.removeChild(box);
    box = null;
  }
  function check() {
    if (!settled()) return fit();
    clearTimeout(timer);
    window.removeEventListener('error', onError, true);
    document.removeEventListener('load', check, true);
    observer.disconnect();
    root.classList.remove('load-failed');
    remove();
  }
  // CSS を待つ間はブラウザが何も描かない。待たせない形（media="print"）で読み直し、届いたら使う
  function paintWithoutStyles() {
    pendingStyles().forEach(function (link) {
      if (link.media === 'print') return;
      var again = document.createElement('link');
      again.rel = 'stylesheet';
      again.media = 'print';
      again.onload = function () { again.media = 'all'; };
      again.href = link.href;
      link.parentNode.replaceChild(again, link);
    });
  }
  function show(role, text) {
    remove();
    box = document.createElement('div');
    var message = document.createElement('p');
    message.setAttribute('role', role);
    message.textContent = text;
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = '開き直す';
    again.onclick = function () { window.location.reload(); };
    box.appendChild(message);
    box.appendChild(again);
    paintWithoutStyles();
    fit();
    root.appendChild(box);
  }
  function fail() {
    // 失敗は続けて届く。作り直すと、「開き直す」に合わせたフォーカスが外れる
    if (failed) return;
    failed = true;
    clearTimeout(timer);
    root.classList.add('load-failed');
    show('alert', 'AR を読み込めませんでした。電波の良い場所で開き直してください。直らないときは、Safari や Chrome を新しくしてから開いてください');
  }
  // 通信の失敗は読み込む要素に、書き方が読めない・途中で止まった例外は window に届く
  function onError(event) {
    var target = event.target;
    if (target === window) {
      // 文の切れ目で途切れたファイルは、始める関数が無いという例外になり、読んだ側（このページ）から出る
      var missing = strip(event.filename) === page && /start(Ar360|ImageTracking)/.test(event.message);
      if (missing || isOurs(event.filename)) fail();
    } else if (target.tagName === 'SCRIPT' && target.type === 'module' && !target.src) {
      fail();
    } else if (target.tagName === 'LINK' && target.rel === 'stylesheet' && isOurs(target.href)) {
      target.loadFailed = true;
      fail();
    }
  }
  observer = new MutationObserver(check);
  observer.observe(root, { attributes: true, attributeFilter: ['disabled', 'style'], childList: true, subtree: true });
  window.addEventListener('error', onError, true);
  // 読み込んだ要素の load は window までは届かない
  document.addEventListener('load', check, true);
  timer = setTimeout(function () {
    show('status', '読み込みに時間がかかっています。このままお待ちください。進まないときは、電波の良い場所で開き直してください');
  }, ${SLOW_MS});
  if (!('noModule' in document.createElement('script'))) fail();
})();
</script>
`;
}
