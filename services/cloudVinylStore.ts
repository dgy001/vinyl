const API_BASE = import.meta.env.VITE_VINYL_API_BASE as string | undefined;
const API_KEY = import.meta.env.VITE_VINYL_API_KEY as string | undefined;

interface CloudVinylResponse {
    recordCode: string;
    imageDataUrl: string;
    updatedAt?: number;
}

const canUseCloud = () => Boolean(API_BASE);

const getHeaders = () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (API_KEY) headers['Authorization'] = `Bearer ${API_KEY}`;
    return headers;
};

export const fetchVinylFromCloud = async (recordCode: string): Promise<CloudVinylResponse | null> => {
    if (!canUseCloud()) return null;
    try {
        const res = await fetch(`${API_BASE!.replace(/\/$/, '')}/vinyls/${encodeURIComponent(recordCode)}`, {
            method: 'GET',
            headers: getHeaders(),
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (!data?.imageDataUrl) return null;
        return {
            recordCode,
            imageDataUrl: data.imageDataUrl as string,
            updatedAt: data.updatedAt,
        };
    } catch (err) {
        console.error('Cloud fetch failed', err);
        return null;
    }
};

export const saveVinylToCloud = async (recordCode: string, imageDataUrl: string): Promise<boolean> => {
    if (!canUseCloud()) return false;
    try {
        const res = await fetch(`${API_BASE!.replace(/\/$/, '')}/vinyls`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ recordCode, imageDataUrl }),
        });
        return res.ok;
    } catch (err) {
        console.error('Cloud save failed', err);
        return false;
    }
};
