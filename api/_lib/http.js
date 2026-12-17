export const setCorsHeaders = (res) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.VINYL_ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
};

export const handleOptions = (req, res) => {
  setCorsHeaders(res);
  if (req.method !== 'OPTIONS') return false;
  res.statusCode = 204;
  res.end();
  return true;
};

export const sendJson = (res, status, data) => {
  setCorsHeaders(res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
};

export const sendError = (res, status, message) => {
  sendJson(res, status, { error: message });
};

export const methodNotAllowed = (res, methods) => {
  setCorsHeaders(res);
  res.setHeader('Allow', methods.join(', '));
  sendError(res, 405, 'Method not allowed');
};

export const isAuthorized = (req) => {
  const expected = process.env.VINYL_API_KEY?.trim();
  if (!expected) return true;
  const rawHeader = req.headers?.authorization;
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  return header === `Bearer ${expected}`;
};

export const requireAuthorized = (req, res) => {
  if (isAuthorized(req)) return true;
  sendError(res, 401, 'Unauthorized');
  return false;
};

export const readJsonBody = async (req) => {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return req.body ? JSON.parse(req.body) : {};
    }
    return req.body || {};
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk));
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  return rawBody ? JSON.parse(rawBody) : {};
};

export const withHttpErrors = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (error) {
    console.error(error);
    if (error instanceof SyntaxError) {
      sendError(res, 400, 'Invalid JSON');
      return;
    }
    sendError(res, error?.statusCode || 500, error?.message || 'Internal server error');
  }
};

export const getQueryParam = (req, name) => {
  const value = req.query?.[name];
  if (Array.isArray(value)) return value[0];
  if (value) return value;

  const url = new URL(req.url || '/', 'http://localhost');
  return url.searchParams.get(name) || undefined;
};

export const getPathSegment = (req, name) => {
  const value = getQueryParam(req, name);
  if (value) return decodeURIComponent(value);

  const path = new URL(req.url || '/', 'http://localhost').pathname;
  return decodeURIComponent(path.split('/').filter(Boolean).pop() || '');
};
