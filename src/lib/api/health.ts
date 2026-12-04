import type { HealthResponse } from '../health';

export const HEALTH_TIMEOUT_MS = 10_000;

function isHealthResponse(value: unknown): value is HealthResponse {
  // プリミティブはプロパティが undefined になり下の判定で落ちる。null だけは参照できないので先に弾く
  if (value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    body.status === 'ok' && typeof body.environment === 'string' && typeof body.version === 'string'
  );
}

// 応答が返らない場合に備えて必ず時間で打ち切る（呼び出し側が待ち状態から抜けられるように）
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const timeout = AbortSignal.timeout(HEALTH_TIMEOUT_MS);
  const response = await fetch('/api/health', {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) {
    throw new Error(`health request failed: ${response.status}`);
  }
  const body: unknown = await response.json();
  if (!isHealthResponse(body)) {
    throw new Error('health response has an unexpected shape');
  }
  return body;
}
