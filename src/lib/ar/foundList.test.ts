import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startFoundList } from '../../../runtime/found-list.js';

const get = (id: string) => document.getElementById(id) as HTMLElement;
const dialog = () => get('foundList') as HTMLDialogElement;
const found = new Set<number>();
let stray: string | null = null;
let ready = true;
let tellsClose = true;
const onOpen = vi.fn();
let list: ReturnType<typeof startFoundList>;

beforeEach(() => {
  found.clear();
  stray = null;
  ready = true;
  tellsClose = true;
  onOpen.mockClear();
  document.body.innerHTML = `
    <button id="count" type="button">見つけた 0 / 2</button><button id="other" type="button">音あり</button>
    <dialog id="foundList"><div><h2 id="foundHeading"></h2><ul>
      <li data-item="0" data-name="入口"><span class="found-name">？</span><span class="found-state">まだ</span></li>
      <li data-item="2" data-name="ハート"><span class="found-name">？</span><span class="found-state">まだ</span></li>
    </ul><button id="foundClose" type="button">閉じる</button></div></dialog>`;
  // jsdom には showModal・close が無い
  Object.assign(dialog(), {
    showModal() {
      dialog().setAttribute('open', '');
    },
    close() {
      dialog().removeAttribute('open');
      if (tellsClose) dialog().dispatchEvent(new Event('close'));
    },
  });
  get('count').getBoundingClientRect = () => new DOMRect(100, 50, 120, 30);
  list = startFoundList({
    isFound: (index: number) => found.has(index),
    canOpen: () => ready,
    onOpen,
    heading: () => `見つけた ${found.size} / 2`,
    isStray: (changedAt: number | null) =>
      changedAt !== null && stray !== null && (stray === 'closed') === !dialog().open,
  });
});
afterEach(() => list.close());
const rows = () =>
  Array.from(document.querySelectorAll('li'), (li) => [
    li.className,
    li.querySelector('.found-name')?.textContent,
    li.querySelector('.found-state')?.textContent,
  ]);
const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe('見つけた物の一覧を開く（find-game-list.md）', () => {
  it('開くたびに、見つけた物の印と名前・件数をいまのものにする', () => {
    found.add(2);
    get('count').click();
    expect(dialog().open).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(list.isOpen()).toBe(true);
    expect(get('foundHeading').textContent).toBe('見つけた 1 / 2');
    expect(rows()).toEqual([
      ['', '？', 'まだ'],
      ['found', 'ハート', '見つけた'],
    ]);
    get('foundClose').click();
    expect(list.isOpen()).toBe(false);
    // もう一度遊ぶと、見つける前の名前に戻る
    found.clear();
    get('count').click();
    expect(rows()).toEqual([
      ['', '？', 'まだ'],
      ['', '？', 'まだ'],
    ]);
  });

  it('指が見つけた数の上なら開き、外なら開かない。margin の分だけ広げて見る', () => {
    expect(list.openAt(99, 60, 0)).toBe(false);
    expect(list.openAt(150, 81, 0)).toBe(false);
    expect(list.isOpen()).toBe(false);
    expect(list.openAt(150, 88, 8)).toBe(true);
    expect(list.isOpen()).toBe(true);
    list.close();
    expect(list.openAt(150, 89, 8)).toBe(false);
    expect(list.openAt(220, 50, 0)).toBe(true);
  });

  it('見つけた数がしまわれている間は、その場所を押しても開かない', () => {
    get('count').style.visibility = 'hidden';
    expect(list.openAt(150, 60, 0)).toBe(false);
    expect(list.isOpen()).toBe(false);
  });

  it('見つけた数の場所ごと無い間（説明のカードが出ている間）は、画面の左上の角を押しても開かない', () => {
    get('count').getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
    expect(list.openAt(4, 4, 8)).toBe(false);
    expect(list.isOpen()).toBe(false);
  });

  it('写真を撮っている間は開かない（押した指は受け止める）', () => {
    ready = false;
    expect(list.openAt(150, 60, 0)).toBe(true);
    get('count').click();
    expect(list.isOpen()).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('行が入り切らないときだけ、キーでスクロールできるよう行の並びを選べるようにする', () => {
    const ul = document.querySelector('ul') as HTMLElement;
    const height = vi.spyOn(ul, 'scrollHeight', 'get').mockReturnValue(1);
    get('count').click();
    expect(ul.tabIndex).toBe(0);
    list.close();
    height.mockReturnValue(0);
    get('count').click();
    expect(ul.hasAttribute('tabindex')).toBe(false);
  });

  it('一覧の外を押すと閉じ、中を押しても閉じない', () => {
    get('count').click();
    get('foundHeading').click();
    expect(list.isOpen()).toBe(true);
    dialog().click();
    expect(list.isOpen()).toBe(false);
  });

  it('続けて押した 2 回目では、開いた直後に閉じず、閉じた直後に裏の部品を押さない', () => {
    const sound = vi.fn();
    get('other').addEventListener('click', sound);
    get('count').click();
    stray = 'opened';
    dialog().click();
    get('foundClose').click();
    expect(list.isOpen()).toBe(true);
    stray = null;
    get('foundClose').click();
    stray = 'closed';
    get('other').click();
    expect(sound).not.toHaveBeenCalled();
    expect(list.justClosed({})).toBe(true);
    stray = null;
    get('other').click();
    expect(sound).toHaveBeenCalledTimes(1);
    expect(list.justClosed({})).toBe(false);
  });

  it('Esc では一覧だけを閉じ、開いている間のキーは裏の体験に届かない', () => {
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    get('count').click();
    expect(key({ key: 'w' }).defaultPrevented).toBe(false);
    expect(key({ key: 'Escape', repeat: true }).defaultPrevented).toBe(true);
    expect(list.isOpen()).toBe(true);
    expect(key({ key: 'Escape' }).defaultPrevented).toBe(true);
    expect(list.isOpen()).toBe(false);
    expect(behind).not.toHaveBeenCalled();
    // 続けて押した 2 回目の Esc も届けない。ほかのキーは届く
    stray = 'closed';
    expect(key({ key: 'Escape' }).defaultPrevented).toBe(true);
    expect(behind).not.toHaveBeenCalled();
    key({ key: 'w' });
    expect(behind).toHaveBeenCalledTimes(1);
    stray = null;
    expect(key({ key: 'Escape' }).defaultPrevented).toBe(false);
    expect(behind).toHaveBeenCalledTimes(2);
    window.removeEventListener('keydown', behind);
  });

  it('閉じたキーを押し続けた分は、時間がたっても裏に届けない。押し直した分は届ける', () => {
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    get('count').click();
    key({ key: 'Escape' });
    expect(key({ key: 'Escape', repeat: true }).defaultPrevented).toBe(true);
    get('count').click();
    key({ key: 'Enter' });
    get('foundClose').click();
    expect(key({ key: 'Enter', repeat: true }).defaultPrevented).toBe(true);
    expect(behind).not.toHaveBeenCalled();
    key({ key: 'w', repeat: true });
    key({ key: 'Enter' });
    key({ key: 'Enter', repeat: true });
    expect(behind).toHaveBeenCalledTimes(3);
    window.removeEventListener('keydown', behind);
  });

  it('開いている間も、⌘ を押したことは裏に届ける（押したままのキーを忘れるため）', () => {
    const behind = vi.fn();
    window.addEventListener('keydown', behind);
    get('count').click();
    key({ key: 'Meta', metaKey: true });
    expect(behind).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', behind);
  });

  it('トラックパッドのピンチでページを拡大させず、ふつうのスクロールは止めない', () => {
    const send = (event: Event) => {
      get('foundHeading').dispatchEvent(event);
      return event.defaultPrevented;
    };
    const init = { bubbles: true, cancelable: true };
    expect(send(new WheelEvent('wheel', { ...init, ctrlKey: true }))).toBe(true);
    expect(send(new WheelEvent('wheel', init))).toBe(false);
    expect(send(new Event('gesturestart', init))).toBe(true);
    expect(send(new Event('gesturechange', init))).toBe(true);
  });

  it('Enter を押したままでも、開閉をくり返さない', () => {
    expect(key({ key: 'Enter' }, get('count')).defaultPrevented).toBe(false);
    expect(key({ key: 'Enter', repeat: true }, get('count')).defaultPrevented).toBe(true);
    get('count').click();
    expect(key({ key: 'Enter', repeat: true }, get('foundClose')).defaultPrevented).toBe(true);
    expect(key({ key: 'Enter' }, get('foundClose')).defaultPrevented).toBe(false);
  });

  it('close イベントが届く前でも、閉じた直後と分かる', () => {
    tellsClose = false;
    get('count').click();
    stray = 'closed';
    expect(list.justClosed({})).toBe(false);
    list.close();
    expect(list.justClosed({})).toBe(true);
  });

  it('Android の「戻る」でブラウザが閉じたときも、閉じた直後と分かる', () => {
    get('count').click();
    dialog().removeAttribute('open');
    stray = 'closed';
    expect(list.justClosed({})).toBe(false);
    dialog().dispatchEvent(new Event('close'));
    expect(list.justClosed({})).toBe(true);
  });

  it('閉じているときに close を呼んでも何も起きない', () => {
    list.close();
    expect(list.justClosed({})).toBe(false);
  });

  it('見つけた数を出さないページでは何もしない', () => {
    document.body.innerHTML = '';
    const none = startFoundList({
      isFound: () => false,
      canOpen: () => true,
      onOpen,
      heading: () => '',
      isStray: () => true,
    });
    expect(none.isOpen()).toBe(false);
    expect(none.openAt(150, 60, 0)).toBe(false);
    expect(none.justClosed({})).toBe(false);
    none.close();
  });
});
