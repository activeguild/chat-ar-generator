/**
 * いま押しているキーの続き（キーリピート）を、次に押し直すまで働かせない。
 * 押したボタンから入力欄へフォーカスを移すときに、押し続けた Enter の続きがその欄に届くのを防ぐ
 */
export function ignoreHeldKey() {
  const onKey = (event: KeyboardEvent) => {
    if (event.repeat) event.preventDefault();
    else window.removeEventListener('keydown', onKey, true);
  };
  window.addEventListener('keydown', onKey, true);
}
