// 未定義の /api/* は、画面の HTML ではなく JSON の 404 を返す（呼び出し側が JSON として読めるように）
function notFound(): Response {
  return Response.json({ error: 'Not Found' }, { status: 404 });
}

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
