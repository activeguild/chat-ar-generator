/** プレビューで流れている環境音を止める（runtime/ambient-sound.js が受け取る）。プレビューを押すと、また流れる */
export function quietPreviews() {
  for (const frame of document.querySelectorAll('iframe')) {
    frame.contentWindow?.postMessage({ type: 'ar-quiet' }, window.location.origin);
  }
}
