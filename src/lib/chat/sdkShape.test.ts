// @vitest-environment node
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { connectSdkMcpServer } from '../../../test/sdkMcpClient';
import {
  describedNodes,
  expectSameDescriptions,
  type SchemaNode,
} from '../../../test/toolDescriptions';
import { Ar360ConfigSchema, OBJECT_SHAPES } from '../ar360/config';
import { CONFIG_DESCRIPTIONS } from '../ar360/configDescriptions';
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

  it('Claude に見える引数の定義の項目ごとの説明は、API の経路（TOOLS）と同じ項目に同じ文（仕様の決定 108〜110）', async () => {
    const listed = await (
      await serve({
        ask_user: lenientShape(QuestionInput.shape),
        set_ar_config: lenientShape(Ar360ConfigSchema.shape),
      })
    ).client.listTools();
    expectSameDescriptions(listed[0]?.inputSchema, TOOLS[0]?.input_schema);
    expectSameDescriptions(listed[1]?.inputSchema, TOOLS[1]?.input_schema);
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

  it('種類ごとの形そのものに説明を付けると、API の経路に無い説明として見つかる', async () => {
    const extra = {
      ...Ar360ConfigSchema.shape,
      layout: z
        .discriminatedUnion('type', [z.object({ type: z.literal('manual') }).describe('手で置く')])
        .describe(CONFIG_DESCRIPTIONS.layout),
    };
    const listed = await (await serve({ set_ar_config: lenientShape(extra) })).client.listTools();
    expect(describedNodes(listed[0]?.inputSchema as SchemaNode)).toContainEqual([
      'layout<形>',
      '手で置く',
    ]);
    expect(() => expectSameDescriptions(listed[0]?.inputSchema, TOOLS[1]?.input_schema)).toThrow(
      /API の経路と違う説明/,
    );
  });

  it('API の経路で説明のある項目の説明が無いと、足りない説明として見つかる', async () => {
    const undescribed = { ...Ar360ConfigSchema.shape, title: z.string().min(1).max(40) };
    const withoutTitle = Object.fromEntries(
      Object.entries(Ar360ConfigSchema.shape).filter(([key]) => key !== 'title'),
    );
    const listed = await (
      await serve({
        undescribed: lenientShape(undescribed),
        withoutTitle: lenientShape(withoutTitle),
      })
    ).client.listTools();
    // 項目はあるが説明が無い
    expect(() => expectSameDescriptions(listed[0]?.inputSchema, TOOLS[1]?.input_schema)).toThrow(
      /API の経路と違う説明/,
    );
    // 項目そのものが無い
    expect(() => expectSameDescriptions(listed[1]?.inputSchema, TOOLS[1]?.input_schema)).toThrow(
      /API の経路にあって Claude Code の経路に無い説明/,
    );
  });

  it('説明を比べる道具は、oneOf / allOf の形と、$ref の隣の説明・エスケープも読む', () => {
    const schema: SchemaNode = {
      properties: {
        'a/b': { description: '元', properties: {} },
        ref: { $ref: '#/properties/a~1b', description: '隣' },
        plain: { $ref: '#/properties/a~1b' },
        one: { description: '外', oneOf: [{ description: '形' }] },
        all: { allOf: [{ properties: { x: { description: '中' } } }] },
      },
    };
    expect(describedNodes(schema)).toEqual([
      ['a/b', '元'],
      ['ref', '隣'],
      ['plain', '元'],
      ['one', '外'],
      ['one<形>', '形'],
      ['all', undefined],
      ['all<形>', undefined],
      ['all.x', '中'],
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

  it('最上位の未知の項目は、SDK が取り除いてからハンドラに渡す（仕様の決定 98）', async () => {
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
