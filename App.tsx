import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileUploader } from './components/FileUploader';
import {
  IconLoader,
  IconPhotoUpload,
} from './components/Icons';
import { RecordArt, RecorderPage, StageFrame, VinylPage } from './components/StudioSync';
import { fetchVinylFromCloud, saveVinylToCloud } from './services/cloudVinylStore';
import { imageToAudio } from './services/audioCodec';
import { getVinylRecord, saveVinylRecord } from './services/vinylDb';
import type { Status } from './types';

type Page = 'recorder' | 'vinyl' | 'showcase';

const normalizeCode = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const formatNormalizedRecordCode = (normalizedCode: string): string | null => {
  const normalized = normalizeCode(normalizedCode);
  const match = normalized.match(/VO[A-F0-9]{20}/i);
  if (!match) return null;
  const body = match[0].slice(2).toUpperCase();
  const groups = body.match(/.{1,4}/g);
  return groups ? `VO-${groups.join('-')}` : null;
};

const extractRecordCodeFromText = (value: string): string | null => formatNormalizedRecordCode(value);

const formatMemoryDate = (value: number | null): string => {
  if (!value) return '等待唱片';
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('读取失败')));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

const dataUrlToFile = async (dataUrl: string, filename: string): Promise<File> => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const type = blob.type || 'image/png';
  return new File([blob], filename, { type });
};

const getInitialPage = (): Page => {
  const path = window.location.pathname.replace(/^\/+/, '').split('/')[0];
  const params = new URLSearchParams(window.location.search);
  const station = params.get('station');
  const view = params.get('view');
  const tab = params.get('tab');

  if (path === 'vinyl') return 'vinyl';
  if (path === 'showcase') return 'showcase';
  if (path === 'recorder') return 'recorder';
  if (station === 'vinyl') return 'vinyl';
  if (station === 'recorder') return 'recorder';
  if (view === 'showcase' || tab === 'showcase') return 'showcase';
  return 'recorder';
};

const App: React.FC = () => {
  const page = getInitialPage();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [page]);

  if (page === 'vinyl') return <VinylPage />;
  if (page === 'showcase') return <ShowcasePage />;
  return <RecorderPage />;
};

const ShowcasePage: React.FC = () => {
  const [codeInput, setCodeInput] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [userProvidedImage, setUserProvidedImage] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [memoryTime, setMemoryTime] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>({ state: 'idle', message: '' });
  const lastAttemptRef = useRef<string>('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const decodeVinylFromLibrary = useCallback(async (
    inputCode: string,
    onProgress: (message: string) => Promise<string>
  ) => {
    const normalized = normalizeCode(inputCode);
    let imageDataUrl: string | null = null;

    const localRecord = await getVinylRecord(normalized);
    if (localRecord?.imageDataUrl) {
      imageDataUrl = localRecord.imageDataUrl;
    }

    if (!imageDataUrl) {
      const cloudRecord = await fetchVinylFromCloud(normalized);
      if (cloudRecord?.imageDataUrl) {
        imageDataUrl = cloudRecord.imageDataUrl;
        saveVinylRecord(normalized, cloudRecord.imageDataUrl).catch(err => console.error('Failed to persist recovered vinyl locally', err));
      }
    }

    if (!imageDataUrl) {
      throw new Error('未找到原图');
    }

    const pristineFile = await dataUrlToFile(imageDataUrl, `vinyl-${normalized}.png`);
    const decoded = await imageToAudio(pristineFile, onProgress);
    return { ...decoded, imageDataUrl };
  }, []);

  const handleUpload = useCallback((file: File) => {
    const inferredCode = extractRecordCodeFromText(file.name);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setAudioUrl(null);
    setMemoryTime(file.lastModified || Date.now());
    setStatus({ state: 'idle', message: '' });
    setUserProvidedImage(true);
    if (inferredCode && !codeInput.trim()) {
      setCodeInput(inferredCode);
    }
  }, [codeInput]);

  useEffect(() => {
    let cancelled = false;
    const tryLoadFromDb = async () => {
      if (!codeInput.trim()) {
        if (userProvidedImage) return;
        setImageFile(null);
        setImagePreview(null);
        setAudioUrl(null);
        setMemoryTime(null);
        setStatus({ state: 'idle', message: '' });
        return;
      }
      if (userProvidedImage) return;

      const normalized = normalizeCode(codeInput);
      setStatus({ state: 'processing', message: '查找中' });
      try {
        const found = await getVinylRecord(normalized);
        if (found) {
          if (cancelled) return;
          setImagePreview(found.imageDataUrl);
          const file = await dataUrlToFile(found.imageDataUrl, `vinyl-${normalized}.png`);
          if (cancelled) return;
          setImageFile(file);
          setMemoryTime(Date.now());
          setUserProvidedImage(false);
          return;
        }

        const cloudResult = await fetchVinylFromCloud(normalized);
        if (cancelled) return;
        if (cloudResult?.imageDataUrl) {
          setImagePreview(cloudResult.imageDataUrl);
          const file = await dataUrlToFile(cloudResult.imageDataUrl, `vinyl-${normalized}.png`);
          if (cancelled) return;
          setImageFile(file);
          setMemoryTime(Date.now());
          setUserProvidedImage(false);
          saveVinylRecord(normalized, cloudResult.imageDataUrl).catch(err => console.error('Failed to persist cloud vinyl locally', err));
          return;
        }

        setImageFile(null);
        setImagePreview(null);
        setAudioUrl(null);
        setStatus({ state: 'idle', message: '未找到' });
      } catch (err) {
        console.error('Failed to load vinyl from database', err);
        if (!cancelled) {
          setStatus({ state: 'error', message: '查找失败' });
        }
      }
    };
    tryLoadFromDb();
    return () => { cancelled = true; };
  }, [codeInput, userProvidedImage]);

  const revealVinyl = useCallback(async (fileOverride?: File) => {
    const vinylFile = fileOverride ?? imageFile;
    if (!vinylFile) {
      setStatus({ state: 'error', message: '请上传唱片' });
      return;
    }

    setAudioUrl(null);
    setIsPlaying(false);
    setStatus({ state: 'processing', message: '读取中' });
    const fallbackCode = extractRecordCodeFromText(codeInput) || extractRecordCodeFromText(vinylFile.name);

    try {
      const { audioUrl: decodedAudioUrl, recordCode: decodedRecordCode } = await imageToAudio(vinylFile, async (progressMessage) => {
        setStatus({ state: 'processing', message: progressMessage });
        return progressMessage;
      });

      const provided = normalizeCode(codeInput);
      const recovered = decodedRecordCode ? normalizeCode(decodedRecordCode) : '';

      if (provided && recovered && provided !== recovered) {
        setStatus({ state: 'error', message: '编号不匹配' });
        return;
      }

      setAudioUrl(decodedAudioUrl);
      setStatus({ state: 'success', message: '可以播放' });

      if (decodedRecordCode) {
        try {
          const previewSource = imagePreview || await readFileAsDataUrl(vinylFile);
          const normalized = normalizeCode(decodedRecordCode);
          saveVinylRecord(normalized, previewSource).catch(err => console.error('Failed to cache vinyl for showcase', err));
          saveVinylToCloud(normalized, previewSource).catch(err => console.error('Failed to upload showcased vinyl', err));
        } catch (err) {
          console.error('Failed to cache vinyl for showcase', err);
        }
      }
    } catch (error) {
      console.error(error);
      if (fallbackCode) {
        try {
          setStatus({ state: 'processing', message: '恢复中' });
          const recovered = await decodeVinylFromLibrary(fallbackCode, async (progressMessage) => {
            setStatus({ state: 'processing', message: progressMessage });
            return progressMessage;
          });
          setImagePreview(recovered.imageDataUrl);
          setAudioUrl(recovered.audioUrl);
          setMemoryTime(prev => prev ?? Date.now());
          setStatus({ state: 'success', message: '可以播放' });
          return;
        } catch (fallbackError) {
          console.error('Showcase fallback decode failed', fallbackError);
        }
      }
      setStatus({ state: 'error', message: `无法播放：${error instanceof Error ? error.message : '图片无效'}` });
    }
  }, [codeInput, decodeVinylFromLibrary, imageFile, imagePreview]);

  useEffect(() => {
    if (!imageFile) return;
    const key = `${imageFile.name}-${imageFile.size}-${codeInput.trim()}`;
    if (lastAttemptRef.current === key) return;
    lastAttemptRef.current = key;
    revealVinyl();
  }, [codeInput, imageFile, revealVinyl]);

  const handleWakeSound = useCallback(async () => {
    if (status.state === 'processing') return;
    if (!audioUrl) {
      await revealVinyl();
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;

    try {
      if (audio.paused) {
        await audio.play();
      } else {
        audio.pause();
      }
    } catch (err) {
      console.error('Audio play failed', err);
    }
  }, [audioUrl, revealVinyl, status.state]);

  const wakeLabel = status.state === 'processing' ? status.message || '识别中' : isPlaying ? '正在播放' : '唤醒声音';

  return (
    <StageFrame>
      <main className="showcase-page">
        <section className="showcase-console" aria-label="唱片播放">
          <div className="showcase-platter">
            <RecordArt imageUrl={imagePreview ?? undefined} spinning={isPlaying} />
          </div>
          <div className="showcase-tone-arm" aria-hidden="true" />
        </section>

        <aside className="showcase-controls">
          <section className="memory-ticket" aria-label="纪念信息">
            <span>声音纪念日</span>
            <strong>{formatMemoryDate(memoryTime)}</strong>
          </section>

          <div className="showcase-primary-actions">
            <FileUploader
              onFileUpload={handleUpload}
              accept="image/png"
              icon={<IconPhotoUpload />}
              text={imageFile ? '换一张唱片' : '放入唱片'}
            />
            <button
              onClick={handleWakeSound}
              disabled={status.state === 'processing' || (!imageFile && !audioUrl)}
              className={`showcase-decode-action ${status.state === 'processing' ? 'vector-blue is-wiggling' : isPlaying ? 'vector-green' : 'vector-red'}`}
              aria-label="唤醒声音"
            >
              {status.state === 'processing' ? (
                <IconLoader />
              ) : isPlaying ? (
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
              <span>{wakeLabel}</span>
            </button>
          </div>

          {audioUrl && (
            <audio
              ref={audioRef}
              src={audioUrl}
              preload="metadata"
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              aria-label="声音"
            />
          )}

          {status.state === 'error' && (
            <div className="error-rail" role="status" aria-label={status.message} />
          )}
        </aside>
      </main>
    </StageFrame>
  );
};

export default App;
