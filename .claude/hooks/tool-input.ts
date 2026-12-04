/** フックの stdin（JSON 文字列）から tool_input を取り出す。読めないときは空のオブジェクト */
export function toolInput(raw: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(raw).tool_input;
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
