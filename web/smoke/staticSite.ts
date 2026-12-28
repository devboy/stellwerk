// Serves a folder below a path, as GitHub Pages does with the published app.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import type { Served } from './scenario.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

/** `folder` may be asked anew for each file, so that another build can take its place under an open page. */
export async function serveFolder(folder: string | (() => string), base: string): Promise<Served> {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://site');
    const path = pathname.startsWith(base) && normalize(decodeURIComponent(pathname.slice(base.length - 1)));
    try {
      if (!path) throw new Error('outside the site');
      const content = await readFile(
        join(typeof folder === 'string' ? folder : folder(), path.endsWith('/') ? `${path}index.html` : path),
      );
      response
        .writeHead(200, {
          'content-type': TYPES[extname(path.endsWith('/') ? 'index.html' : path)] ?? 'application/octet-stream',
        })
        .end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>(listening => server.listen(0, '127.0.0.1', listening));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${base}`,
    close: () =>
      new Promise(closed => {
        server.close(() => closed());
        server.closeAllConnections();
      }),
  };
}
