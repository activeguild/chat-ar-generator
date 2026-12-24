import { describe, expect, it } from 'vitest';
import { trackHeldKeys } from '../../../runtime/ar360.js';

function setup() {
  const target = new EventTarget();
  let paused = false;
  const held: Set<string> = trackHeldKeys(target, ['w', 'arrowup'], () => paused);
  const send = (type: string, key: string, more: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent(type, { key, ...more }));
  return {
    held,
    down: (key: string, more?: KeyboardEventInit) => send('keydown', key, more),
    up: (key: string) => send('keyup', key),
    blur: () => target.dispatchEvent(new Event('blur')),
    pause: (value: boolean) => {
      paused = value;
    },
  };
}

describe('trackHeldKeys（押している間だけ動くキー。ar-keyboard.md の R1・R2）', () => {
  it('決めたキーだけを、押してから離すまで覚える。大文字（Shift・CapsLock）でも同じキー', () => {
    const { held, down, up } = setup();
    down('W', { shiftKey: true });
    down('ArrowUp');
    down('x');
    expect([...held]).toEqual(['w', 'arrowup']);
    up('w');
    expect([...held]).toEqual(['arrowup']);
    up('ArrowUp');
    expect(held.size).toBe(0);
  });

  it('別の窓に移ると忘れ、押し直すとまた覚える', () => {
    const { held, down, blur } = setup();
    down('w');
    blur();
    expect(held.size).toBe(0);
    down('w');
    expect(held.has('w')).toBe(true);
  });

  it('⌘ を押すと忘れる（離したことが届かないため）', () => {
    const { held, down } = setup();
    down('ArrowUp');
    down('Meta', { metaKey: true });
    expect(held.size).toBe(0);
  });

  it.each(['ctrlKey', 'altKey', 'metaKey'] as const)(
    '%s と一緒に押したキーは数えない',
    (modifier) => {
      const { held, down } = setup();
      down('w', { [modifier]: true });
      expect(held.size).toBe(0);
    },
  );

  it('止めている間に押し始めたキーは数えず、離したことは受け取る', () => {
    const { held, down, up, pause } = setup();
    down('w');
    pause(true);
    down('ArrowUp');
    up('w');
    expect(held.size).toBe(0);
  });

  it('押し続けの知らせ（repeat）では、忘れたキー・数えなかったキーを覚え直さない', () => {
    const { held, down, up, blur, pause } = setup();
    down('w');
    down('w', { repeat: true });
    expect(held.has('w')).toBe(true);
    blur();
    down('w', { repeat: true });
    expect(held.size).toBe(0);
    pause(true);
    down('ArrowUp');
    pause(false);
    down('ArrowUp', { repeat: true });
    expect(held.size).toBe(0);
    up('w');
    down('w');
    expect(held.has('w')).toBe(true);
  });
});
