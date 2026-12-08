// @vitest-environment node
import { describe, expect, it } from 'vitest';
import ignorer from './react-hook-deps.ts';

type Node = Parameters<typeof ignorer.shouldIgnore>[0];
type Context = Parameters<typeof ignorer.shouldIgnore>[1];

const array = { type: 'ArrayExpression', elements: [] } as unknown as Node;
const callback = { type: 'ArrowFunctionExpression' } as unknown as Node;

function call(callee: unknown, args: unknown[]): Node {
  return { type: 'CallExpression', callee, arguments: args } as unknown as Node;
}

function shouldIgnore(node: Node, parent: Node | undefined) {
  return ignorer.shouldIgnore(node, { parent } as Context);
}

describe('react-hook-deps', () => {
  it('名前は react-hook-deps', () => {
    expect(ignorer.name).toBe('react-hook-deps');
  });

  it.each(['useEffect', 'useLayoutEffect', 'useCallback', 'useMemo'])(
    '%s の第2引数の配列を対象外にする',
    (name) => {
      const parent = call({ type: 'Identifier', name }, [callback, array]);

      expect(shouldIgnore(array, parent)).toBe('dependency array is checked by the linter');
    },
  );

  it('第2引数以外の配列は対象のまま', () => {
    const asFirst = call({ type: 'Identifier', name: 'useMemo' }, [array, callback]);
    const asThird = call({ type: 'Identifier', name: 'useMemo' }, [callback, callback, array]);

    expect(shouldIgnore(array, asFirst)).toBeUndefined();
    expect(shouldIgnore(array, asThird)).toBeUndefined();
  });

  it('依存配列を取らない関数の引数は対象のまま', () => {
    expect(
      shouldIgnore(array, call({ type: 'Identifier', name: 'useState' }, [callback, array])),
    ).toBeUndefined();
    expect(
      shouldIgnore(array, call({ type: 'Identifier', name: 'effect' }, [callback, array])),
    ).toBeUndefined();
  });

  it('メンバー呼び出し（obj.useEffect）は対象のまま', () => {
    const callee = { type: 'MemberExpression', name: 'useEffect' };

    expect(shouldIgnore(array, call(callee, [callback, array]))).toBeUndefined();
  });

  it('配列以外の第2引数は対象のまま', () => {
    const identifier = { type: 'Identifier', name: 'deps' } as unknown as Node;
    const parent = call({ type: 'Identifier', name: 'useEffect' }, [callback, identifier]);

    expect(shouldIgnore(identifier, parent)).toBeUndefined();
  });

  it('呼び出しの引数でない配列は対象のまま', () => {
    const declarator = {
      type: 'VariableDeclarator',
      callee: { type: 'Identifier', name: 'useEffect' },
      arguments: [callback, array],
    } as unknown as Node;

    expect(shouldIgnore(array, declarator)).toBeUndefined();
    expect(shouldIgnore(array, undefined)).toBeUndefined();
  });
});
