import { defineIgnorer } from '@mizchi/mutator';

const HOOKS_WITH_DEPS = new Set(['useEffect', 'useLayoutEffect', 'useCallback', 'useMemo']);

// 依存配列の過不足は Biome の useExhaustiveDependencies が検査する。
// 配列を書き換えたミュータントは「再実行の回数」しか変えず、テストから観測できない等価ミュータントになりやすい
export default defineIgnorer({
  name: 'react-hook-deps',
  shouldIgnore(node, context) {
    const parent = context.parent;
    if (
      node.type === 'ArrayExpression' &&
      parent?.type === 'CallExpression' &&
      parent.callee.type === 'Identifier' &&
      HOOKS_WITH_DEPS.has(parent.callee.name) &&
      parent.arguments[1] === node
    ) {
      return 'dependency array is checked by the linter';
    }
  },
});
