import type { createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';

type JsonRpcMessage = {
  jsonrpc: '2.0';
  id?: number;
  method?: string;
  result?: unknown;
  error?: unknown;
};
type Transport = {
  start: () => Promise<void>;
  send: (message: JsonRpcMessage) => Promise<void>;
  close: () => Promise<void>;
  onmessage?: (message: JsonRpcMessage) => void;
};
type ToolResult = { content: { type: string; text: string }[]; isError?: boolean };
type ListedTool = { name: string; description?: string; inputSchema: Record<string, unknown> };

/**
 * Agent SDK の createSdkMcpServer が作った本物の MCP サーバーに、Claude Code の代わりにつなぐ。
 * ツールの呼び出しは本物と同じく、サーバーが shape で引数を検証してからハンドラを呼ぶ
 * （@modelcontextprotocol/sdk はアプリの依存に無いので、公開の connect に渡す transport を自前で作る）
 */
export async function connectSdkMcpServer(server: ReturnType<typeof createSdkMcpServer>) {
  const pending = new Map<number, (message: JsonRpcMessage) => void>();
  const transport: Transport = {
    start: async () => {},
    close: async () => {},
    send: async (message) => {
      // サーバーから始まる要求（method を持つ）は、こちらの要求への応答ではないので無視する
      if (message.method === undefined && message.id !== undefined) {
        pending.get(message.id)?.(message);
      }
    },
  };
  await (server.instance as unknown as { connect: (t: Transport) => Promise<void> }).connect(
    transport,
  );
  let nextId = 1;
  const request = (method: string, params: object) =>
    new Promise<unknown>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, (message) => {
        pending.delete(id);
        if (message.error !== undefined) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      });
      transport.onmessage?.({ jsonrpc: '2.0', id, method, params } as JsonRpcMessage);
    });
  return {
    listTools: async () => ((await request('tools/list', {})) as { tools: ListedTool[] }).tools,
    callTool: async (name: string, args: unknown) =>
      (await request('tools/call', { name, arguments: args })) as ToolResult,
  };
}
