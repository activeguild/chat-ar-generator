import { type NextRequest, NextResponse } from 'next/server';
import type { ErrorResponse } from './lib/projects/requests';
import { FORBIDDEN_MESSAGE, isLocalRequest } from './lib/server/localOnly';

export function proxy(request: NextRequest): NextResponse {
  if (isLocalRequest(request.headers)) return NextResponse.next();
  return NextResponse.json({ error: FORBIDDEN_MESSAGE } satisfies ErrorResponse, { status: 403 });
}

export const config = { matcher: '/api/:path*' };
