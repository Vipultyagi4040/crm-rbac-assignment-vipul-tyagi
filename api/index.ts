import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app';

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url?.startsWith('/api/index')) {
    const parsed = new URL(req.url, 'http://localhost');
    const rest = parsed.searchParams.get('__path') ?? '';
    parsed.searchParams.delete('__path');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${rest}${qs ? `?${qs}` : ''}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
