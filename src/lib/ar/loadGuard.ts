/** 開いてから、この長さがたっても開始ボタンが押せなければ「時間がかかっています」を出す */
export const SLOW_MS = 8000;

// ar360.css が届かなくても読めるよう、見た目もページに直接書く。env() を知らない古いブラウザは、その行だけを捨てる
const STYLE = `<style>
.load-trouble { position: fixed; left: 12px; right: 12px; bottom: 12px; bottom: calc(env(safe-area-inset-bottom, 0px) + 12px); z-index: 6; box-sizing: border-box; max-width: 416px; margin: 0 auto; padding: 20px; border-radius: 20px; background: #ffffff; color: #1a1c22; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35); font-family: "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif; text-align: center; }
.load-trouble p { margin: 0 0 16px; font-size: 1rem; line-height: 1.7; text-align: left; }
.load-trouble button { min-height: 48px; padding: 8px 20px; border: 0; border-radius: 12px; background: #1a1c22; color: #ffffff; font: inherit; font-size: 1rem; font-weight: 700; cursor: pointer; }
.load-trouble-bare { top: 0; right: 0; bottom: 0; left: 0; max-width: none; padding: 30vh 24px 0; border-radius: 0; }
.load-trouble-bare p { max-width: 384px; margin: 0 auto 10px; }
.load-bare body { visibility: hidden; }
.load-failed #start { padding-bottom: 17.5rem; padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 16.5rem); }
</style>
`;

/**
 * 体験のプログラムを読み込めない・時間がかかるときの案内（docs/specs/ar-load-trouble.md）。files は、生成ページが
 * 読む JavaScript と CSS の名前。
 * プログラムを読む script には id="ar-program" を付ける（置いた先のサイトが足した module と見分ける）。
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
  var stopped = false;
  var old = !('noModule' in document.createElement('script'));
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
  /** まだ届いていない AR の CSS。broken は、通信が失敗した <link>（Chrome は失敗しても空の sheet を付ける） */
  function missingStyles(broken) {
    var missing = [];
    var links = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) {
      if (isOurs(links[i].href) && (!links[i].sheet || links[i] === broken)) missing.push(links[i]);
    }
    return missing;
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    window.removeEventListener('error', onError, true);
    observer.disconnect();
  }
  function remove() {
    if (box) root.removeChild(box);
    box = null;
  }
  // 開始ボタンが押せるか、LP を閉じて始まっているか、3D を使えない案内（ar360.js）が出たら、見張りを終える
  function check() {
    var start = document.getElementById('start');
    var go = document.getElementById('go');
    if (!start || !go) return;
    if (go.disabled && start.style.display !== 'none' && !start.querySelector('.lp-unsupported')) return;
    // ボタンが押せても、CSS が無ければ LP を読めないので、届くかを見張り続ける
    if (missingStyles().length > 0) return;
    stop();
    root.classList.remove('load-failed');
    remove();
  }
  // role は alert にする。status は、文を入れて足したばかりの要素を読み上げないソフトが多い
  function show(text) {
    remove();
    box = document.createElement('div');
    box.className = 'load-trouble';
    var message = document.createElement('p');
    message.setAttribute('role', 'alert');
    message.textContent = text;
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = '開き直す';
    again.onclick = function () { window.location.reload(); };
    box.appendChild(message);
    box.appendChild(again);
    root.appendChild(box);
  }
  function fail(broken) {
    // 失敗は続けて届く。作り直すと、「開き直す」に合わせたフォーカスが外れる
    if (!failed) {
      failed = true;
      clearTimeout(timer);
      root.classList.add('load-failed');
      show('AR を読み込めませんでした。電波の良い場所で開き直してください。直らないときは、Safari や Chrome を新しくしてから開いてください');
    }
    // CSS を待つ間はブラウザが何も描かないので、待つのをやめる。見た目の無い LP は読めないので画面全体を覆い、
    // 開き直してもらう（後から届いた CSS で元に戻そうとすると、ブラウザごとの違いで崩れた LP が出ることがある）
    var missing = missingStyles(broken);
    if (missing.length === 0) return;
    stop();
    box.className = 'load-trouble load-trouble-bare';
    // 覆った後ろの開始ボタンを、キーボードや読み上げソフトから押せないようにする
    root.classList.add('load-bare');
    for (var i = 0; i < missing.length; i++) missing[i].parentNode.removeChild(missing[i]);
  }
  // 空・文の切れ目で途切れたファイルは、読む名前が無いという例外になる。読んだ側から出るので、このページの例外や、
  // 場所の分からない例外として届くことがある。Safari の文（binding name）には、ファイルの名前が入らない
  function lacksName(event) {
    var from = strip(event.filename);
    if (from !== page && from !== '') return false;
    var named = /module ['"]([^'"]*)['"].* export named/.exec(event.message);
    if (named) return files.indexOf(strip(named[1]).replace(/^.*[/]/, '')) >= 0;
    return /(import|export)(ing|ed) binding name/i.test(event.message);
  }
  // 通信の失敗は読み込む要素に、書き方が読めない・途中で止まった例外は window に届く
  function onError(event) {
    var target = event.target;
    if (target === window) {
      if (isOurs(event.filename) || lacksName(event)) fail();
    } else if (target.id === 'ar-program') {
      fail();
    } else if (target.tagName === 'LINK' && target.rel === 'stylesheet' && isOurs(target.href)) {
      fail(target);
    }
  }
  observer = new MutationObserver(check);
  observer.observe(root, { attributes: true, attributeFilter: ['disabled', 'style'], childList: true, subtree: true });
  window.addEventListener('error', onError, true);
  timer = setTimeout(function () {
    // CSS が届いたことは、要素の変化としては知らされない
    check();
    if (stopped) return;
    if (old || missingStyles().length > 0) return fail();
    show('読み込みに時間がかかっています。このままお待ちください。進まないときは、電波の良い場所で開き直してください');
  }, ${SLOW_MS});
  // CSS を待ってから出す（返ってこなければ上のタイマーが出す）。すぐに出すと、届く途中の CSS を無いものと数える
  function refuseOld() {
    if (missingStyles().length === 0) fail();
  }
  if (old) {
    // <link> がページにそろう前に確かめると、まだ無い CSS を届いたものと数える
    document.addEventListener('DOMContentLoaded', function () {
      document.addEventListener('load', refuseOld, true);
      refuseOld();
    });
  }
})();
</script>
`;
}
