/** 選んだ行の、名前が action のボタン（押せない・無いときは行の名前）にフォーカスを移す */
export function focusSelectedRow(list: HTMLElement, action: string) {
  const next =
    list.querySelector<HTMLElement>(`[data-action="${action}"]:enabled`) ??
    list.querySelector<HTMLElement>('[data-row][aria-pressed="true"]');
  next?.focus();
}
