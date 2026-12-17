import { normalizeRecordCode, readJson, vinylPath } from '../_lib/blobStore.js';
import {
  getPathSegment,
  handleOptions,
  methodNotAllowed,
  requireAuthorized,
  sendError,
  sendJson,
  withHttpErrors,
} from '../_lib/http.js';

export default withHttpErrors(async (req, res) => {
  if (handleOptions(req, res)) return;
  if (!requireAuthorized(req, res)) return;

  if (req.method !== 'GET') {
    methodNotAllowed(res, ['GET', 'OPTIONS']);
    return;
  }

  const recordCode = normalizeRecordCode(getPathSegment(req, 'recordCode'));
  if (!recordCode) {
    sendError(res, 400, 'recordCode is required');
    return;
  }

  const record = await readJson(vinylPath(recordCode));
  if (!record) {
    sendError(res, 404, 'Vinyl not found');
    return;
  }

  sendJson(res, 200, record);
});
