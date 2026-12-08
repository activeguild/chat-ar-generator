// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

const request = (headers: Record<string, string>) =>
  new NextRequest('http://localhost:3000/api/projects', { method: 'POST', headers });

describe('proxy', () => {
  it('API だけに掛ける', () => {
    expect(config).toEqual({ matcher: '/api/:path*' });
  });

  it('localhost からの依頼はそのまま通す', () => {
    const response = proxy(request({ host: 'localhost:3000', origin: 'http://localhost:3000' }));
    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('別のサイトからの依頼は 403 で断る', async () => {
    const response = proxy(request({ host: 'localhost:3000', origin: 'http://evil.example' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ error: 'このサイトからは使えません' });
  });
});
