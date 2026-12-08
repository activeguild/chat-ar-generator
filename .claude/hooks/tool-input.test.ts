// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { toolInput } from './tool-input.ts';

describe('toolInput', () => {
  it('tool_input をそのまま返す', () => {
    expect(toolInput('{"tool_input":{"command":"ls","timeout":1}}')).toEqual({
      command: 'ls',
      timeout: 1,
    });
  });

  it.each([
    ['JSON でない', 'not json'],
    ['空文字', ''],
    ['null', 'null'],
    ['tool_input が無い', '{}'],
    ['tool_input が null', '{"tool_input":null}'],
    ['tool_input が文字列', '{"tool_input":"ls"}'],
    ['tool_input が数値', '{"tool_input":1}'],
  ])('読めない入力（%s）は空のオブジェクトにする', (_name, raw) => {
    expect(toolInput(raw)).toEqual({});
  });
});
