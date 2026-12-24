import { fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ignoreHeldKey } from './heldKey';

describe('ignoreHeldKey', () => {
  it('押し続けたキーの続きだけを止め、押し直してからは止めない', () => {
    ignoreHeldKey();
    // fireEvent は、既定の動きを止めたときに false を返す
    expect(fireEvent.keyDown(document.body, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'Enter', repeat: true })).toBe(true);
  });
});
