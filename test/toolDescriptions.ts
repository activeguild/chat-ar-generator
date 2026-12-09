import { expect } from 'vitest';

export type SchemaNode = {
  description?: string;
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  anyOf?: SchemaNode[];
  oneOf?: SchemaNode[];
  allOf?: SchemaNode[];
  $ref?: string;
};

/**
 * 引数の定義のすべての項目を [項目の位置, 説明] で並べる。配列の要素は「[]」で表す。
 * 種類ごとの形（anyOf / oneOf / allOf）は項目の説明を外側の 1 か所で数え、形そのものは「<形>」の位置として並べる
 * （API の経路は形を分けずに 1 つの object で書くので、形そのものに説明があれば余分な説明になる）。
 * 形の中の項目は、形を分けない位置として数える。$ref はたどり、$ref の隣に説明があればそちらを使う
 */
export function describedNodes(root: SchemaNode): [string, string | undefined][] {
  const resolve = (node: SchemaNode): SchemaNode => {
    if (node.$ref === undefined) return node;
    const target = resolve(
      node.$ref
        .split('/')
        .slice(1)
        .map((key) => key.replaceAll('~1', '/').replaceAll('~0', '~'))
        .reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], root) as SchemaNode,
    );
    return node.description === undefined ? target : { ...target, description: node.description };
  };
  const walk = (raw: SchemaNode, path: string, self = path): [string, string | undefined][] => {
    const node = resolve(raw);
    return [
      [self, node.description],
      ...[...(node.anyOf ?? []), ...(node.oneOf ?? []), ...(node.allOf ?? [])].flatMap((variant) =>
        walk(variant, path, `${path}<形>`),
      ),
      ...Object.entries(node.properties ?? {}).flatMap(([key, child]) =>
        walk(child, path === '' ? key : `${path}.${key}`),
      ),
      ...(node.items === undefined ? [] : walk(node.items, `${path}[]`)),
    ];
  };
  return walk(root, '').filter(([path]) => path !== '');
}

/**
 * Claude Code の経路の引数の定義（tools/list の inputSchema）の項目ごとの説明が、API の経路の
 * ツールの定義と同じ項目に同じ文で付いていることを確かめる（仕様の決定 101〜103）
 */
export function expectSameDescriptions(listed: unknown, api: unknown) {
  const expected = new Map(describedNodes(api as SchemaNode));
  const actual = describedNodes(listed as SchemaNode);
  // 形の中に何度出てくる項目にも、API の経路と同じ説明が付く（API の経路で説明の無い項目には付かない）
  expect(
    actual.filter(([path, text]) => text !== expected.get(path)),
    'API の経路と違う説明',
  ).toEqual([]);
  // API の経路で説明のある項目は、すべて Claude Code の経路にもある
  const described = new Set(actual.filter(([, text]) => text !== undefined).map(([path]) => path));
  expect(
    [...expected].filter(([path, text]) => text !== undefined && !described.has(path)),
    'API の経路にあって Claude Code の経路に無い説明',
  ).toEqual([]);
}
