import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const root = new URL(process.argv.includes('--dist') ? '../dist/' : '../', import.meta.url);
const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 5173);
const localOrigin = 'http://' + host;
const publicPath = /^(?:index\.html|(?:styles|base|tokens)\.css|(?:src|assets)\/(?:[\w-]+\/)*[\w.-]+\.[a-z0-9]+)$/i;
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
]);

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  const pathname = request.url.split('?', 1)[0];
  const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
  const contentType = contentTypes.get(extname(filename));
  if (!pathname.startsWith('/') || !publicPath.test(filename) || !contentType) {
    response.writeHead(404).end();
    return;
  }

  try {
    const file = await readFile(new URL(filename, root));
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': file.length,
      'Cache-Control': 'no-store',
    });
    response.end(request.method === 'HEAD' ? undefined : file);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

server.listen(port, host, () => {
  console.log('Pixel Empire: ' + localOrigin + ':' + server.address().port);
});
