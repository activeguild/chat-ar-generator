/** ボタンや見出しの中の Lucide のアイコンの名前（trash-2 など）。無ければ null */
export function iconOf(element: Element): string | null {
  const names = [...(element.querySelector('svg')?.classList ?? [])];
  return names.find((name) => name.startsWith('lucide-'))?.slice('lucide-'.length) ?? null;
}

/** [読み上げの名前, 吹き出し, 出ている文字, アイコン] */
export const looks = (button: HTMLElement) => [
  button.getAttribute('aria-label'),
  button.title,
  button.textContent,
  iconOf(button),
];
