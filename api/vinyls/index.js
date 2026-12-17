import { normalizeRecordCode, putJson, vinylPath } from '../_lib/blobStore.js';
import {
  handleOptions,
  methodNotAllowed,
  readJsonBody,
  requireAuthorized,
  sendError,
  sendJson,
  withHttpErrors,
} from '../_lib/http.js';

export default withHttpErrors(async (req, res) => {
  if (handleOptions(req, res)) return;
  if (!requireAuthorized(req, res)) return;

  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST', 'OPTIONS']);
    return;
  }

  const payload = await readJsonBody(req);
  const recordCode = normalizeRecordCode(payload?.recordCode);
  if (!recordCode || !payload?.imageDataUrl) {
    sendError(res, 400, 'recordCode and imageDataUrl are required');
    return;
  }

  const record = {
    recordCode,
    imageDataUrl: payload.imageDataUrl,
    updatedAt: Date.now(),
  };

  await putJson(vinylPath(recordCode), record);
  sendJson(res, 201, record);
});
