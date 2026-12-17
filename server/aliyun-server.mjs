import http from 'node:http';
import { createReadStream } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import recordingJobsHandler from '../api/recording-jobs/index.js';
import recordingJobHandler from '../api/recording-jobs/[id].js';
import vinylsHandler from '../api/vinyls/index.js';
import vinylHandler from '../api/vinyls/[recordCode].js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(process.env.VINYL_DIST_DIR || path.join(rootDir, 'dist'));
const port = Number(process.env.PORT || 80);

process.env.VINYL_STORAGE_DRIVER ||= 'fs';
process.env.VINYL_DATA_DIR ||= path.join(rootDir, 'data');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const sendText = (res, statusCode, body) => {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(body);
};

const routeApi = async (req, res, pathname) => {
  if (pathname === '/api/recording-jobs') {
    await recordingJobsHandler(req, res);
    return true;
  }

  if (pathname.startsWith('/api/recording-jobs/')) {
    await recordingJobHandler(req, res);
    return true;
  }

  if (pathname === '/api/vinyls') {
    await vinylsHandler(req, res);
    return true;
  }

  if (pathname.startsWith('/api/vinyls/')) {
    await vinylHandler(req, res);
    return true;
  }

  return false;
};

const resolveStaticPath = async (pathname) => {
  const decoded = decodeURIComponent(pathname);
  const safePath = path.normalize(decoded).replace(/^(\.\.(\/|\\|$))+/, '');
  const candidate = path.resolve(distDir, safePath.replace(/^\/+/, ''));

  if (candidate !== distDir && !candidate.startsWith(`${distDir}${path.sep}`)) {
    return null;
  }

  try {
    const stats = await stat(candidate);
    if (stats.isFile()) return candidate;
  } catch {
    // Fall through to SPA fallback.
  }

  return path.join(distDir, 'index.html');
};

const serveStatic = async (req, res, pathname) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed');
    return;
  }

  const filePath = await resolveStaticPath(pathname);
  if (!filePath) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  try {
    await access(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.statusCode = 200;
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(filePath).pipe(res);
  } catch {
    sendText(res, 404, 'Not found');
  }
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      const handled = await routeApi(req, res, url.pathname);
      if (!handled) sendText(res, 404, 'API not found');
      return;
    }

    await serveStatic(req, res, url.pathname);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) sendText(res, 500, 'Internal server error');
    else res.end();
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Vinyl Orbit listening on http://0.0.0.0:${port}`);
  console.log(`Data directory: ${process.env.VINYL_DATA_DIR}`);
});
