// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DELETE, GET, PATCH, POST, PUT } from './route';

const handlers = { GET, POST, PUT, PATCH, DELETE };

describe('未定義の /api/*', () => {
  it.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const)(
    '%s は JSON の 404 を返す',
    async (method) => {
      const response = handlers[method]();

      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toContain('application/json');
      await expect(response.json()).resolves.toEqual({ error: 'Not Found' });
    },
  );
});
