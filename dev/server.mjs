// Try the app without Google: node dev/server.mjs, then open http://localhost:8123
// Web app address: http://localhost:8123/api   Secret key: test
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadScript } from './fake-google.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const script = loadScript();
script.props.KEY = 'test';
script.api.setup();

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/api') {
    let body = '';
    for await (const chunk of req) body += chunk;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify(script.post(body)));
  }
  try {
    const file = join(root, normalize(path === '/' ? '/index.html' : path));
    const data = await readFile(file);
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(8123, '127.0.0.1', () => console.log('http://localhost:8123'));
