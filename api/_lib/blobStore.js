import { get, list, put } from '@vercel/blob';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const JOB_PREFIX = 'recording-jobs/';
export const VINYL_PREFIX = 'vinyls/';

const blobTokenOptions = () => (
  process.env.BLOB_READ_WRITE_TOKEN ? { token: process.env.BLOB_READ_WRITE_TOKEN } : {}
);

const blobAccess = () => (
  process.env.VINYL_BLOB_ACCESS === 'private' ? 'private' : 'public'
);

const storageDriver = () => (
  process.env.VINYL_STORAGE_DRIVER || (process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : 'fs')
);

const fsDataDir = () => path.resolve(process.env.VINYL_DATA_DIR || path.join(process.cwd(), 'data'));

export const safeSegment = (value) => {
  const segment = String(value || '').trim().replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 140);
  return segment || 'item';
};

export const normalizeRecordCode = (value) =>
  String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 48);

const fsPathFor = (pathname) => {
  const normalized = path.normalize(String(pathname || '')).replace(/^(\.\.(\/|\\|$))+/, '');
  if (!normalized || path.isAbsolute(normalized)) {
    throw new Error('Invalid storage path');
  }

  const root = fsDataDir();
  const filePath = path.resolve(root, normalized);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    throw new Error('Invalid storage path');
  }
  return filePath;
};

const listFiles = async (directory) => {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(entries.map(async entry => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return listFiles(fullPath);
      return entry.isFile() && entry.name.endsWith('.json') ? [fullPath] : [];
    }));
    return nested.flat();
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
};

const streamToText = async (stream) => {
  if (!stream) return '';
  if (typeof Response !== 'undefined') {
    return new Response(stream).text();
  }

  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
};

export const putJson = async (pathname, value) => {
  if (storageDriver() === 'fs') {
    const filePath = fsPathFor(pathname);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, JSON.stringify(value), 'utf8');
    return value;
  }

  await put(pathname, JSON.stringify(value), {
    access: blobAccess(),
    allowOverwrite: true,
    contentType: 'application/json',
    cacheControlMaxAge: 0,
    ...blobTokenOptions(),
  });
  return value;
};

export const readJson = async (pathname) => {
  if (storageDriver() === 'fs') {
    try {
      const text = await readFile(fsPathFor(pathname), 'utf8');
      return text ? JSON.parse(text) : null;
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
  }

  try {
    const blob = await get(pathname, {
      access: blobAccess(),
      headers: {
        'cache-control': 'no-cache',
        pragma: 'no-cache',
      },
      ...blobTokenOptions(),
    });
    if (!blob?.stream) return null;
    const text = await streamToText(blob.stream);
    return text ? JSON.parse(text) : null;
  } catch (error) {
    const status = error?.status || error?.statusCode;
    if (status === 404 || /not found/i.test(error?.message || '')) return null;
    throw error;
  }
};

export const listJson = async (prefix) => {
  if (storageDriver() === 'fs') {
    const directory = fsPathFor(prefix);
    const files = await listFiles(directory);
    const items = await Promise.all(files.map(async file => {
      const text = await readFile(file, 'utf8');
      return text ? JSON.parse(text) : null;
    }));
    return items.filter(Boolean);
  }

  const items = [];
  let cursor;

  do {
    const result = await list({
      prefix,
      limit: 1000,
      cursor,
      ...blobTokenOptions(),
    });
    const pageItems = await Promise.all(
      result.blobs.map(blob => readJson(blob.pathname))
    );
    pageItems.forEach(item => {
      if (item) items.push(item);
    });
    cursor = result.cursor;
  } while (cursor);

  return items;
};

export const jobPath = (id) => `${JOB_PREFIX}${safeSegment(id)}.json`;
export const vinylPath = (recordCode) => `${VINYL_PREFIX}${safeSegment(normalizeRecordCode(recordCode))}.json`;
