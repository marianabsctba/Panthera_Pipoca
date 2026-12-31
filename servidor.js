// Servidor local, só para desenvolvimento.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('site', import.meta.url));
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
createServer(async (req, res) => {
  try {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const arquivo = normalize(join(raiz, caminho.endsWith('/') ? caminho + 'index.html' : caminho));
    if (!arquivo.startsWith(raiz + sep)) throw new Error('fora da pasta');
    const corpo = await readFile(arquivo);
    res.writeHead(200, { 'Content-Type': tipos[extname(arquivo)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(corpo);
  } catch { res.writeHead(404).end(); }
}).listen(8351, '127.0.0.1', () => console.log('http://localhost:8351'));
