/** 開いてから、この長さがたっても開始ボタンが押せなければ「時間がかかっています」を出す */
export const SLOW_MS = 8000;

/**
 * 体験のプログラムを読み込めない・時間がかかるときの案内（docs/specs/ar-load-trouble.md）。生成ページの LP の後、
 * プログラムを読む <script type="module"> の前に置く。
 * プログラムが読めないときに動くものなので、別のファイルにせずページに直接書き、ES モジュールを知らない
 * ブラウザでも読める書き方（ES5）だけを使う
 */
export const LOAD_GUARD = `<script>
(function () {
  var start = document.getElementById('start');
  var go = document.getElementById('go');
  var box = null;
  var timer;
  var observer;
  // 開始ボタンが押せるか、LP を閉じて始まっているか、3D を使えない案内（ar360.js）が出ているか
  function settled() {
    return !go.disabled || start.style.display === 'none' || start.querySelector('.lp-unsupported') !== null;
  }
  function remove() {
    if (box) box.parentNode.removeChild(box);
    box = null;
  }
  function finish() {
    clearTimeout(timer);
    window.removeEventListener('error', onError, true);
    observer.disconnect();
    start.classList.remove('lp-load-failed');
    remove();
  }
  function show(role, text) {
    remove();
    box = document.createElement('div');
    box.className = 'load-trouble';
    var message = document.createElement('p');
    message.setAttribute('role', role);
    message.textContent = text;
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = '開き直す';
    again.onclick = function () { window.location.reload(); };
    box.appendChild(message);
    box.appendChild(again);
    document.body.appendChild(box);
  }
  function fail() {
    clearTimeout(timer);
    start.classList.add('lp-load-failed');
    show('alert', 'AR を読み込めませんでした。電波の良い場所で開き直してください。直らないときは、Safari や Chrome を新しくしてから開いてください');
  }
  // 読み込めないと <script type="module"> に、書き方が読めない・途中で止まると window に届く。画像などの失敗は数えない
  function onError(event) {
    var target = event.target;
    if (target === window || (target.tagName === 'SCRIPT' && target.type === 'module')) fail();
  }
  observer = new MutationObserver(function () { if (settled()) finish(); });
  observer.observe(start, { attributes: true, attributeFilter: ['disabled', 'style'], childList: true, subtree: true });
  window.addEventListener('error', onError, true);
  timer = setTimeout(function () {
    show('status', '読み込みに時間がかかっています。このままお待ちください。進まないときは、電波の良い場所で開き直してください');
  }, ${SLOW_MS});
  if (!('noModule' in document.createElement('script'))) fail();
})();
</script>
`;
