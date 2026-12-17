import { jobPath, readJson, putJson } from '../_lib/blobStore.js';
import {
  getPathSegment,
  handleOptions,
  methodNotAllowed,
  readJsonBody,
  requireAuthorized,
  sendError,
  sendJson,
  withHttpErrors,
} from '../_lib/http.js';

const VALID_STATUSES = new Set(['recorded', 'vinyl_ready', 'delivered']);

export default withHttpErrors(async (req, res) => {
  if (handleOptions(req, res)) return;
  if (!requireAuthorized(req, res)) return;

  if (req.method !== 'PATCH') {
    methodNotAllowed(res, ['PATCH', 'OPTIONS']);
    return;
  }

  const id = getPathSegment(req, 'id');
  if (!id) {
    sendError(res, 400, 'id is required');
    return;
  }

  const existing = await readJson(jobPath(id));
  if (!existing) {
    sendError(res, 404, 'Recording job not found');
    return;
  }

  const payload = await readJsonBody(req);
  const next = {
    ...existing,
    ...payload,
    id: existing.id,
    status: VALID_STATUSES.has(payload?.status) ? payload.status : existing.status,
    createdAt: existing.createdAt,
    updatedAt: Number(payload?.updatedAt || Date.now()),
  };

  await putJson(jobPath(id), next);
  sendJson(res, 200, next);
});
