import type { VinylStyleId } from '../types';

const API_BASE = import.meta.env.VITE_VINYL_API_BASE as string | undefined;
const API_KEY = import.meta.env.VITE_VINYL_API_KEY as string | undefined;

const LOCAL_QUEUE_KEY = 'vinyl-orbit-recording-jobs';
const LOCAL_QUEUE_SIGNAL_KEY = 'vinyl-orbit-recording-jobs-signal';
const LOCAL_QUEUE_CHANNEL = 'vinyl-orbit-recording-jobs-updated';
const DB_NAME = 'vinyl-orbit-collaboration';
const DB_VERSION = 1;
const JOB_STORE = 'recording-jobs';

export interface RecordingJob {
    id: string;
    performerName?: string;
    signatureDataUrl?: string;
    audioDataUrl: string;
    audioFileName: string;
    audioMimeType: string;
    audioSize: number;
    status: 'recorded' | 'vinyl_ready' | 'delivered';
    createdAt: number;
    updatedAt: number;
    recordCode?: string;
    vinylImageDataUrl?: string;
    vinylVariants?: RecordingJobVinylVariant[];
    selectedVinylStyleId?: VinylStyleId;
}

export interface RecordingJobVinylVariant {
    styleId: VinylStyleId;
    styleName: string;
    recordCode: string;
    imageUrl: string;
}

export type CollaborationStoreMode = 'server' | 'local-demo';

const canUseServer = () => Boolean(API_BASE);

export const getCollaborationStoreMode = (): CollaborationStoreMode => canUseServer() ? 'server' : 'local-demo';

const apiUrl = (path: string) => `${API_BASE!.replace(/\/$/, '')}${path}`;

const getHeaders = () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (API_KEY) headers.Authorization = `Bearer ${API_KEY}`;
    return headers;
};

const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取失败')));
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });

const createJobId = () => {
    const randomPart = crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 10);
    return `take-${Date.now().toString(36)}-${randomPart}`;
};

const isVinylStyleId = (value: unknown): value is VinylStyleId =>
    value === 'candy' || value === 'ribbon' || value === 'playground';

const normalizeVinylVariants = (raw: unknown): RecordingJobVinylVariant[] | undefined => {
    if (!Array.isArray(raw)) return undefined;

    const variants = raw
        .map(item => {
            const source = item as Partial<RecordingJobVinylVariant>;
            if (!isVinylStyleId(source.styleId) || !source.recordCode || !source.imageUrl) return null;
            return {
                styleId: source.styleId,
                styleName: source.styleName || source.styleId,
                recordCode: source.recordCode,
                imageUrl: source.imageUrl,
            } satisfies RecordingJobVinylVariant;
        })
        .filter((item): item is RecordingJobVinylVariant => Boolean(item));

    return variants.length ? variants : undefined;
};

const normalizeJob = (raw: Partial<RecordingJob>): RecordingJob => {
    const now = Date.now();
    return {
        id: raw.id || createJobId(),
        performerName: raw.performerName,
        signatureDataUrl: raw.signatureDataUrl,
        audioDataUrl: raw.audioDataUrl || '',
        audioFileName: raw.audioFileName || 'recording.webm',
        audioMimeType: raw.audioMimeType || 'audio/webm',
        audioSize: raw.audioSize || 0,
        status: raw.status || 'recorded',
        createdAt: raw.createdAt || now,
        updatedAt: raw.updatedAt || now,
        recordCode: raw.recordCode,
        vinylImageDataUrl: raw.vinylImageDataUrl,
        vinylVariants: normalizeVinylVariants(raw.vinylVariants),
        selectedVinylStyleId: isVinylStyleId(raw.selectedVinylStyleId) ? raw.selectedVinylStyleId : undefined,
    };
};

const requestToPromise = <T>(request: IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

const transactionDone = (transaction: IDBTransaction): Promise<void> =>
    new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
        transaction.onerror = () => reject(transaction.error);
    });

const openLocalDb = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB unavailable'));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(JOB_STORE)) {
                const store = db.createObjectStore(JOB_STORE, { keyPath: 'id' });
                store.createIndex('status', 'status', { unique: false });
                store.createIndex('createdAt', 'createdAt', { unique: false });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

const readLocalStorageJobs = (): RecordingJob[] => {
    try {
        const raw = localStorage.getItem(LOCAL_QUEUE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(normalizeJob);
    } catch (err) {
        console.error('Failed to read local recording jobs', err);
        return [];
    }
};

const writeLocalStorageJobs = (jobs: RecordingJob[]) => {
    localStorage.setItem(LOCAL_QUEUE_KEY, JSON.stringify(jobs));
};

const notifyLocalJobsChanged = () => {
    if (typeof window === 'undefined') return;
    try {
        localStorage.setItem(LOCAL_QUEUE_SIGNAL_KEY, String(Date.now()));
    } catch (err) {
        console.error('Failed to signal recording job update', err);
    }
    try {
        const channel = new BroadcastChannel(LOCAL_QUEUE_CHANNEL);
        channel.postMessage({ type: 'recording-jobs-updated' });
        channel.close();
    } catch {
        // BroadcastChannel is optional; the storage signal above covers normal tabs.
    }
};

const readIndexedDbJobs = async (): Promise<RecordingJob[]> => {
    const db = await openLocalDb();
    try {
        const transaction = db.transaction(JOB_STORE, 'readonly');
        const store = transaction.objectStore(JOB_STORE);
        const jobs = await requestToPromise(store.getAll());
        return Array.isArray(jobs) ? jobs.map(job => normalizeJob(job as Partial<RecordingJob>)) : [];
    } finally {
        db.close();
    }
};

const putIndexedDbJobs = async (jobs: RecordingJob[]): Promise<void> => {
    const db = await openLocalDb();
    try {
        const transaction = db.transaction(JOB_STORE, 'readwrite');
        const store = transaction.objectStore(JOB_STORE);
        jobs.forEach(job => store.put(job));
        await transactionDone(transaction);
    } finally {
        db.close();
    }
};

const readLocalJobs = async (): Promise<RecordingJob[]> => {
    const legacyJobs = readLocalStorageJobs();
    try {
        const indexedJobs = await readIndexedDbJobs();
        if (legacyJobs.length > 0) {
            const merged = new Map<string, RecordingJob>();
            indexedJobs.forEach(job => merged.set(job.id, job));
            legacyJobs.forEach(job => merged.set(job.id, job));
            const jobs = [...merged.values()];
            await putIndexedDbJobs(jobs);
            localStorage.removeItem(LOCAL_QUEUE_KEY);
            return jobs;
        }
        return indexedJobs;
    } catch (err) {
        console.error('Failed to read IndexedDB recording jobs', err);
        return legacyJobs;
    }
};

const writeLocalJobs = async (jobs: RecordingJob[]) => {
    try {
        await putIndexedDbJobs(jobs);
        localStorage.removeItem(LOCAL_QUEUE_KEY);
    } catch (err) {
        console.error('Failed to write IndexedDB recording jobs', err);
        writeLocalStorageJobs(jobs);
    }
    notifyLocalJobsChanged();
};

export const subscribeRecordingJobUpdates = (listener: () => void): (() => void) => {
    if (typeof window === 'undefined') return () => {};

    const handleStorage = (event: StorageEvent) => {
        if (event.key === LOCAL_QUEUE_SIGNAL_KEY || event.key === LOCAL_QUEUE_KEY) {
            listener();
        }
    };

    let channel: BroadcastChannel | null = null;
    try {
        channel = new BroadcastChannel(LOCAL_QUEUE_CHANNEL);
        channel.onmessage = listener;
    } catch {
        channel = null;
    }

    window.addEventListener('storage', handleStorage);
    return () => {
        window.removeEventListener('storage', handleStorage);
        channel?.close();
    };
};

export const createRecordingJob = async (audioFile: File, performerName?: string, signatureDataUrl?: string | null): Promise<RecordingJob> => {
    const audioDataUrl = await readFileAsDataUrl(audioFile);
    const now = Date.now();
    const payload: RecordingJob = {
        id: createJobId(),
        performerName: performerName?.trim() || undefined,
        signatureDataUrl: signatureDataUrl || undefined,
        audioDataUrl,
        audioFileName: audioFile.name || 'recording.webm',
        audioMimeType: audioFile.type || 'audio/webm',
        audioSize: audioFile.size,
        status: 'recorded',
        createdAt: now,
        updatedAt: now,
    };

    if (canUseServer()) {
        const res = await fetch(apiUrl('/recording-jobs'), {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            throw new Error(`上传失败（${res.status}）`);
        }
        return normalizeJob(await res.json());
    }

    const jobs = await readLocalJobs();
    jobs.unshift(payload);
    await writeLocalJobs(jobs);
    return payload;
};

export const fetchPendingRecordingJobs = async (): Promise<RecordingJob[]> => {
    if (canUseServer()) {
        const res = await fetch(apiUrl('/recording-jobs?status=recorded'), {
            method: 'GET',
            headers: getHeaders(),
        });
        if (!res.ok) {
            throw new Error(`刷新失败（${res.status}）`);
        }
        const data = await res.json();
        const jobs = Array.isArray(data) ? data : data?.jobs;
        return Array.isArray(jobs) ? jobs.map(normalizeJob) : [];
    }

    return (await readLocalJobs())
        .filter(job => job.status === 'recorded')
        .sort((a, b) => a.createdAt - b.createdAt);
};

export const fetchReadyRecordingJobs = async (): Promise<RecordingJob[]> => {
    if (canUseServer()) {
        const fetchJobsByStatus = async (status: RecordingJob['status']): Promise<RecordingJob[]> => {
            const res = await fetch(apiUrl(`/recording-jobs?status=${status}`), {
                method: 'GET',
                headers: getHeaders(),
            });
            if (!res.ok) {
                throw new Error(`刷新失败（${res.status}）`);
            }
            const data = await res.json();
            const jobs = Array.isArray(data) ? data : data?.jobs;
            return Array.isArray(jobs) ? jobs.map(normalizeJob) : [];
        };

        const readyJobs = await fetchJobsByStatus('vinyl_ready');
        const deliveredJobs = await fetchJobsByStatus('delivered').catch(() => []);
        return [...readyJobs, ...deliveredJobs].filter(hasVinylArtwork);
    }

    return (await readLocalJobs())
        .filter(job => (job.status === 'vinyl_ready' || job.status === 'delivered') && hasVinylArtwork(job))
        .sort((a, b) => b.updatedAt - a.updatedAt);
};

const hasVinylArtwork = (job: RecordingJob) =>
    Boolean(job.vinylVariants?.length || (job.recordCode && job.vinylImageDataUrl));

export const markRecordingJobVinylReady = async (
    jobId: string,
    recordCode: string,
    vinylImageDataUrl: string,
    vinylVariants?: RecordingJobVinylVariant[]
): Promise<RecordingJob> => {
    const payload = {
        status: 'vinyl_ready',
        recordCode,
        vinylImageDataUrl,
        vinylVariants,
        updatedAt: Date.now(),
    } satisfies Partial<RecordingJob> & Pick<RecordingJob, 'status' | 'recordCode' | 'vinylImageDataUrl' | 'updatedAt'>;

    if (canUseServer()) {
        const res = await fetch(apiUrl(`/recording-jobs/${encodeURIComponent(jobId)}`), {
            method: 'PATCH',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            throw new Error(`更新失败（${res.status}）`);
        }
        return normalizeJob(await res.json());
    }

    const jobs = await readLocalJobs();
    const index = jobs.findIndex(job => job.id === jobId);
    if (index === -1) throw new Error('未找到录音');
    jobs[index] = { ...jobs[index], ...payload };
    await writeLocalJobs(jobs);
    return jobs[index];
};

export const markRecordingJobDelivered = async (
    jobId: string,
    selectedVinyl?: {
        recordCode: string;
        vinylImageDataUrl: string;
        selectedVinylStyleId: VinylStyleId;
        vinylVariants?: RecordingJobVinylVariant[];
    }
): Promise<void> => {
    const payload = {
        status: 'delivered',
        recordCode: selectedVinyl?.recordCode,
        vinylImageDataUrl: selectedVinyl?.vinylImageDataUrl,
        selectedVinylStyleId: selectedVinyl?.selectedVinylStyleId,
        vinylVariants: selectedVinyl?.vinylVariants,
        updatedAt: Date.now(),
    } satisfies Partial<RecordingJob> & Pick<RecordingJob, 'status' | 'updatedAt'>;

    if (canUseServer()) {
        const res = await fetch(apiUrl(`/recording-jobs/${encodeURIComponent(jobId)}`), {
            method: 'PATCH',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            throw new Error(`发送更新失败（${res.status}）`);
        }
        return;
    }

    const jobs = await readLocalJobs();
    const index = jobs.findIndex(job => job.id === jobId);
    if (index === -1) return;
    jobs[index] = { ...jobs[index], ...payload };
    await writeLocalJobs(jobs);
};
