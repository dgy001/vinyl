import { randomUUID } from 'node:crypto';
import { jobPath, listJson, putJson, JOB_PREFIX } from '../_lib/blobStore.js';
import {
  handleOptions,
  methodNotAllowed,
  readJsonBody,
  requireAuthorized,
  sendError,
  sendJson,
  withHttpErrors,
} from '../_lib/http.js';

const VALID_STATUSES = new Set(['recorded', 'vinyl_ready', 'delivered']);

const normalizeJob = (raw) => {
  const now = Date.now();
  const status = VALID_STATUSES.has(raw?.status) ? raw.status : 'recorded';
  return {
    id: raw?.id || `take-${now.toString(36)}-${randomUUID()}`,
    performerName: raw?.performerName || undefined,
    signatureDataUrl: raw?.signatureDataUrl || undefined,
    audioDataUrl: raw?.audioDataUrl || '',
    audioFileName: raw?.audioFileName || 'recording.webm',
    audioMimeType: raw?.audioMimeType || 'audio/webm',
    audioSize: Number(raw?.audioSize || 0),
    status,
    createdAt: Number(raw?.createdAt || now),
    updatedAt: Number(raw?.updatedAt || now),
    recordCode: raw?.recordCode || undefined,
    vinylImageDataUrl: raw?.vinylImageDataUrl || undefined,
    vinylVariants: Array.isArray(raw?.vinylVariants) ? raw.vinylVariants : undefined,
    selectedVinylStyleId: raw?.selectedVinylStyleId || undefined,
  };
};

const sortJobs = (jobs, status) => {
  const direction = status === 'recorded' ? 1 : -1;
  return jobs.sort((a, b) => direction * ((a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0)));
};

export default withHttpErrors(async (req, res) => {
  if (handleOptions(req, res)) return;
  if (!requireAuthorized(req, res)) return;

  if (req.method === 'GET') {
    const status = new URL(req.url || '/', 'http://localhost').searchParams.get('status');
    const jobs = (await listJson(JOB_PREFIX)).map(normalizeJob);
    const filtered = status && VALID_STATUSES.has(status)
      ? jobs.filter(job => job.status === status)
      : jobs;
    sendJson(res, 200, { jobs: sortJobs(filtered, status) });
    return;
  }

  if (req.method === 'POST') {
    const payload = await readJsonBody(req);
    const job = normalizeJob(payload);
    if (!job.audioDataUrl) {
      sendError(res, 400, 'audioDataUrl is required');
      return;
    }
    await putJson(jobPath(job.id), job);
    sendJson(res, 201, job);
    return;
  }

  methodNotAllowed(res, ['GET', 'POST', 'OPTIONS']);
});
