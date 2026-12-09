// @vitest-environment node
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { connectSdkMcpServer } from '../../../test/sdkMcpClient';
import { Ar360ConfigSchema, OBJECT_SHAPES } from '../ar360/config';
import { lenientShape } from './sdkShape';
import { QuestionInput, TOOLS } from './tools';

const garble = (t: string) => new TextDecoder('windows-1252').decode(new TextEncoder().encode(t));

/** 本物の Agent SDK に shape を渡して MCP サーバーを作り、ハンドラに届いた引数を記録する */
async function serve(shapes: Record<string, z.ZodRawShape>) {
  const received: unknown[] = [];
  const server = createSdkMcpServer({
    name: 'ar',
    tools: Object.entries(shapes).map(([name, shape]) =>
      tool(name, '説明', shape, async (args) => {
        received.push(args);
        return { content: [{ type: 'text', text: 'ハンドラ' }] };
      }),
    ),
  });
  return { client: await connectSdkMcpServer(server), received };
}

type SchemaNode = {
  description?: string;
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  anyOf?: SchemaNode[];
  $ref?: string;
};

/**
 * 引数の定義のすべての項目を [項目の位置, 説明] で並べる。配列の要素は「[]」、種類ごとの形（anyOf）は
 * 同じ位置として数える（API の経路は形を分けずに 1 つの object で書くため）。$ref はたどる
 */
function describedNodes(root: SchemaNode): [string, string | undefined][] {
  const resolve = (node: SchemaNode): SchemaNode =>
    node.$ref === undefined
      ? node
      : resolve(
          node.$ref
            .split('/')
            .slice(1)
            .reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], root) as SchemaNode,
        );
  const walk = (raw: SchemaNode, path: string): [string, string | undefined][] => {
    const node = resolve(raw);
    return [
      ...(node.anyOf === undefined
        ? [[path, node.description] as [string, string | undefined]]
        : []),
      ...(node.anyOf ?? []).flatMap((variant) =>
        walk({ ...variant, description: node.description }, path),
      ),
      ...Object.entries(node.properties ?? {}).flatMap(([key, child]) =>
        walk(child, path === '' ? key : `${path}.${key}`),
      ),
      ...(node.items === undefined ? [] : walk(node.items, `${path}[]`)),
    ];
  };
  return walk(root, '');
}

const shapes = { ask_user: QuestionInput.shape, set_ar_config: Ar360ConfigSchema.shape };

describe('lenientShape', () => {
  it('Claude に見える引数の定義（tools/list）は、元の shape と同じ（型・enum・必須・上限が残る）', async () => {
    const original = await (await serve(shapes)).client.listTools();
    const lenient = await (
      await serve({
        ask_user: lenientShape(QuestionInput.shape),
        set_ar_config: lenientShape(Ar360ConfigSchema.shape),
      })
    ).client.listTools();
    expect(lenient).toEqual(original);

    const [ask, config] = lenient.map((t) => t.inputSchema) as [
      Record<string, never>,
      Record<string, never>,
    ];
    expect(ask).toMatchObject({
      type: 'object',
      required: ['text', 'options', 'multiple', 'allowText'],
      additionalProperties: false,
      properties: {
        text: { type: 'string', minLength: 1, maxLength: 200 },
        options: { type: 'array', maxItems: 8 },
        multiple: { type: 'boolean' },
        image: { type: 'boolean' },
      },
    });
    expect(config).toMatchObject({
      required: ['title', 'description', 'background', 'objects', 'layout', 'features', 'lp', 'ui'],
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 40 },
        objects: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: { properties: { shape: { type: 'string', enum: [...OBJECT_SHAPES] } } },
        },
      },
    });
  });

  it('Claude に見える引数の定義の項目ごとの説明は、API の経路（TOOLS）と同じ項目に同じ文（仕様の決定 100・101）', async () => {
    const listed = await (
      await serve({
        ask_user: lenientShape(QuestionInput.shape),
        set_ar_config: lenientShape(Ar360ConfigSchema.shape),
      })
    ).client.listTools();
    for (const [index, tool] of listed.entries()) {
      const expected = new Map(
        describedNodes(TOOLS[index]?.input_schema as SchemaNode).filter(([path]) => path !== ''),
      );
      const actual = describedNodes(tool.inputSchema as SchemaNode).filter(([path]) => path !== '');
      // 種類ごとの形のどれに出てくる項目にも、API の経路と同じ説明が付く（無い項目には付かない）
      expect(actual).toEqual(actual.map(([path]) => [path, expected.get(path)]));
      // API の経路で説明のある項目は、すべて Claude Code の経路にもある
      const described = (nodes: [string, string | undefined][]) =>
        new Set(nodes.filter(([, text]) => text !== undefined).map(([path]) => path));
      expect(described(actual)).toEqual(described([...expected]));
    }
    const config = listed[1]?.inputSchema as SchemaNode;
    expect(describedNodes(config).filter(([path]) => path === 'lp.blocks[].alt')).toEqual([
      ['lp.blocks[].alt', '画像の代わりの文（読み上げ用）'],
      ['lp.blocks[].alt', '画像の代わりの文（読み上げ用）'],
    ]);
    expect(describedNodes(config)).toContainEqual([
      'objects[].azimuth',
      '方角（度、0 以上 360 未満。0 が正面、90 が右）。layout が manual のときだけ必須、それ以外では書かない',
    ]);
    expect(describedNodes(listed[0]?.inputSchema as SchemaNode)).toContainEqual([
      'text',
      '質問文（200 文字以内）',
    ]);
  });

  it('上限・範囲・型・enum の誤りも、必須の項目が無くても、SDK では弾かずにハンドラへそのまま渡す', async () => {
    const { client, received } = await serve({
      ask_user: lenientShape(QuestionInput.shape),
      set_ar_config: lenientShape(Ar360ConfigSchema.shape),
    });
    const question = {
      text: 'あ'.repeat(201),
      options: Array.from({ length: 9 }, (_, i) => ({ label: `l${i}`, value: `v${i}` })),
      multiple: 'yes',
    };
    const config = {
      title: 'あ'.repeat(41),
      objects: [{ shape: 'pyramid', color: 'red', label: 'x', distance: 25 }],
      layout: 'ring',
    };
    expect(await client.callTool('ask_user', question)).toEqual({
      content: [{ type: 'text', text: 'ハンドラ' }],
    });
    expect(await client.callTool('set_ar_config', config)).toEqual({
      content: [{ type: 'text', text: 'ハンドラ' }],
    });
    expect(received).toEqual([question, config]);
  });

  it('文字化けは戻してからハンドラに渡す（入れ子の文字列も）', async () => {
    const { client, received } = await serve({ ask_user: lenientShape(QuestionInput.shape) });
    await client.callTool('ask_user', {
      text: garble('どれにしますか'),
      options: [{ label: garble('ツアー'), value: 'a' }],
      multiple: false,
      allowText: true,
    });
    expect(received).toEqual([
      {
        text: 'どれにしますか',
        options: [{ label: 'ツアー', value: 'a' }],
        multiple: false,
        allowText: true,
      },
    ]);
  });

  it('最上位の未知の項目は、SDK が取り除いてからハンドラに渡す（仕様の決定 97）', async () => {
    const { client, received } = await serve({ ask_user: lenientShape(QuestionInput.shape) });
    await client.callTool('ask_user', { text: '質問', extra: 1 });
    expect(received).toEqual([{ text: '質問' }]);
  });

  it('元の shape のままだと、SDK が英語の文言で弾いてハンドラを呼ばない（lenientShape が要る理由）', async () => {
    const { client, received } = await serve({ ask_user: QuestionInput.shape });
    const result = await client.callTool('ask_user', {
      text: 'あ'.repeat(201),
      options: [],
      multiple: false,
      allowText: true,
    });
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toContain('Input validation error');
    expect(received).toEqual([]);
  });
});
