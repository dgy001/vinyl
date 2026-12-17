const DB_NAME = 'vinyl-orbit-db';
const STORE_NAME = 'records';
const DB_VERSION = 1;

export interface VinylRecordRow {
    recordCode: string;
    imageDataUrl: string;
    updatedAt: number;
}

const openDb = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'recordCode' });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
};

export const saveVinylRecord = async (recordCode: string, imageDataUrl: string): Promise<void> => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const row: VinylRecordRow = {
            recordCode,
            imageDataUrl,
            updatedAt: Date.now(),
        };
        store.put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
};

export const getVinylRecord = async (recordCode: string): Promise<VinylRecordRow | null> => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(recordCode);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
    });
};
