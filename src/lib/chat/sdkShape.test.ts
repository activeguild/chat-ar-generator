// @vitest-environment node
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { connectSdkMcpServer } from '../../../test/sdkMcpClient';
import { Ar360ConfigSchema, OBJECT_SHAPES } from '../ar360/config';
import { lenientShape } from './sdkShape';
import { QuestionInput } from './tools';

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
