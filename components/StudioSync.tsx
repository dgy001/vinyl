import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioRecorder, type AudioRecorderStatus } from './AudioRecorder';
import { DrawingPad } from './DrawingPad';
import {
  IconAirDrop,
  IconArrowRight,
  IconCheck,
  IconDownload,
  IconFingerTap,
  IconLoader,
  IconWand,
} from './Icons';
import { audioToImage, VINYL_STYLE_OPTIONS } from '../services/audioCodec';
import { saveVinylRecord } from '../services/vinylDb';
import { saveVinylToCloud } from '../services/cloudVinylStore';
import {
  createRecordingJob,
  fetchPendingRecordingJobs,
  fetchReadyRecordingJobs,
  getCollaborationStoreMode,
  markRecordingJobDelivered,
  markRecordingJobVinylReady,
  subscribeRecordingJobUpdates,
  type RecordingJob,
  type RecordingJobVinylVariant,
} from '../services/collaborationStore';
import type { Status, VinylStyleId } from '../types';

interface GeneratedVinyl {
  job: RecordingJob;
  imageUrl: string;
  recordCode: string;
  styleId: VinylStyleId;
  styleName: string;
  shared: boolean;
}

type GeneratedVinylSet = GeneratedVinyl[];

const getStyleName = (styleId: VinylStyleId) =>
  VINYL_STYLE_OPTIONS.find(item => item.id === styleId)?.name ?? styleId;

const getStyleOrder = (styleId: VinylStyleId) => {
  const index = VINYL_STYLE_OPTIONS.findIndex(item => item.id === styleId);
  return index === -1 ? VINYL_STYLE_OPTIONS.length : index;
};

const sortVinylSet = (items: GeneratedVinylSet): GeneratedVinylSet =>
  [...items].sort((a, b) => getStyleOrder(a.styleId) - getStyleOrder(b.styleId));

const serializeVinylSet = (items: GeneratedVinylSet): RecordingJobVinylVariant[] =>
  sortVinylSet(items).map(item => ({
    styleId: item.styleId,
    styleName: item.styleName,
    recordCode: item.recordCode,
    imageUrl: item.imageUrl,
  }));

const buildVinylSetFromJob = (job: RecordingJob): GeneratedVinylSet => {
  const sourceVariants = job.vinylVariants?.length
    ? job.vinylVariants
    : job.recordCode && job.vinylImageDataUrl
      ? [{
          styleId: 'candy' as const,
          styleName: '糖果色',
          recordCode: job.recordCode,
          imageUrl: job.vinylImageDataUrl,
        }]
      : [];
  const variantsByStyle = new Map<VinylStyleId, RecordingJobVinylVariant>();

  sourceVariants.forEach(variant => {
    if (variantsByStyle.has(variant.styleId)) return;
    variantsByStyle.set(variant.styleId, {
      ...variant,
      styleName: variant.styleName || getStyleName(variant.styleId),
    });
  });

  const orderedVariants = VINYL_STYLE_OPTIONS
    .map(style => variantsByStyle.get(style.id))
    .filter((variant): variant is RecordingJobVinylVariant => Boolean(variant));
  const sharedStyleId = job.selectedVinylStyleId ?? orderedVariants[0]?.styleId;

  return orderedVariants.map(variant => ({
    job,
    imageUrl: variant.imageUrl,
    recordCode: variant.recordCode,
    styleId: variant.styleId,
    styleName: variant.styleName,
    shared: job.status === 'delivered' && variant.styleId === sharedStyleId,
  }));
};

const normalizeCode = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const dataUrlToFile = async (dataUrl: string, filename: string, fallbackType = 'application/octet-stream'): Promise<File> => {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], filename, { type: blob.type || fallbackType });
};

const downloadDataUrl = (dataUrl: string, filename: string) => {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
};

const shouldUseNativeShare = () => {
  const platform = navigator.platform || '';
  const agent = navigator.userAgent || '';
  const appleTouchDevice = /iPad|iPhone|iPod/.test(platform)
    || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return appleTouchDevice || /iPad|iPhone|iPod/.test(agent);
};

const formatBytes = (value: number) => {
  if (!value) return '0 KB';
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
};

const formatClock = (value: number) => {
  const date = new Date(value);
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
};

const IconRefresh: React.FC = () => (
  <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
    <path d="M16 16h4v4" />
  </svg>
);

const IconNext: React.FC = () => (
  <svg className="h-6 w-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M5 5v14l8-7zM15 5h4v14h-4z" />
  </svg>
);

type RecorderScreen = 'record' | 'decorate';

export const StageFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="vector-stage">
    <div className="vector-wrap">
      {children}
    </div>
  </div>
);

export const RecordArt: React.FC<{ imageUrl?: string; spinning?: boolean; className?: string }> = ({ imageUrl, spinning, className }) => (
  <div className={`record-art ${imageUrl ? '' : 'is-empty'} ${spinning ? 'record-spinning' : ''} ${className ?? ''}`} aria-hidden="true">
    {imageUrl && <img src={imageUrl} alt="" />}
  </div>
);

const VinylDeck: React.FC<{ active?: boolean; imageUrl?: string; shared?: boolean }> = ({ active, imageUrl, shared }) => (
  <section className={`vinyl-machine ${active ? 'is-wiggling' : ''}`} aria-label="唱片机">
    <div className="machine-surface" aria-hidden="true" />
    <div className="platter-wrap">
      <RecordArt imageUrl={imageUrl} spinning={Boolean(imageUrl)} />
    </div>
    <div className="machine-control-board" aria-hidden="true">
      <div className="press-head" />
      <div className="tone-arm" />
      <div className="machine-lights">
        {[0, 1, 2, 3].map(item => (
          <span
            key={item}
            className={active ? 'is-bouncing' : ''}
            style={{
              background: active
                ? item % 2 ? '#65bf66' : '#ffd868'
                : imageUrl
                  ? shared ? '#65bf66' : '#ffd868'
                  : '#d9c59e',
              animationDelay: `${item * 100}ms`,
            }}
          />
        ))}
      </div>
    </div>
  </section>
);

const JobCartridge: React.FC<{
  index: number;
  active: boolean;
  disabled: boolean;
  onGenerate: () => void;
}> = ({ index, active, disabled, onGenerate }) => (
  <div className="job-cartridge">
    <div className="job-wave" aria-hidden="true">
      {[0, 1, 2, 3].map(item => (
        <span
          key={item}
          className={active ? 'is-bouncing' : ''}
          style={{
            flex: `${0.55 + ((index + item) % 3) * 0.28} 1 0%`,
            background: active ? '#fff8e8' : item === index % 4 ? '#65bf66' : '#fff8e8',
            animationDelay: `${item * 80}ms`,
          }}
        />
      ))}
    </div>
    <button
      onClick={onGenerate}
      disabled={disabled}
      className={`vector-button ${active ? 'vector-blue' : 'vector-red'}`}
      aria-label="制作"
    >
      {active ? <IconLoader /> : <IconWand />}
    </button>
  </div>
);

export const RecorderPage: React.FC = () => {
  const storeMode = useMemo(() => getCollaborationStoreMode(), []);
  const [recordedAudio, setRecordedAudio] = useState<File | null>(null);
  const [screen, setScreen] = useState<RecorderScreen>('record');
  const [isRecording, setIsRecording] = useState(false);
  const [recorderState, setRecorderState] = useState<AudioRecorderStatus>('idle');
  const [status, setStatus] = useState<Status>({ state: 'idle', message: '' });
  const [latestJob, setLatestJob] = useState<RecordingJob | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  const uploadRecording = useCallback(async () => {
    const file = recordedAudio;
    if (!file) return;

    const drawing = signatureDataUrl;
    setScreen('record');
    setStatus({ state: 'processing', message: '上传中' });
    try {
      const job = await createRecordingJob(file, undefined, drawing);
      setLatestJob(job);
      setRecordedAudio(null);
      setSignatureDataUrl(null);
      setHasDrawing(false);
      setCelebrating(true);
      setStatus({
        state: 'success',
        message: storeMode === 'server' ? '已上传' : '已入队',
      });
    } catch (error) {
      console.error(error);
      setStatus({ state: 'error', message: `上传失败：${error instanceof Error ? error.message : String(error)}` });
    }
  }, [recordedAudio, signatureDataUrl, storeMode]);

  useEffect(() => {
    if (!celebrating) return undefined;
    const timeout = window.setTimeout(() => setCelebrating(false), 2600);
    return () => window.clearTimeout(timeout);
  }, [celebrating]);

  const handleRecordingComplete = useCallback((file: File) => {
    setRecordedAudio(file);
    setLatestJob(null);
    setScreen('record');
    setStatus({ state: 'success', message: '已录好' });
  }, []);

  const handleRecorderStatusChange = useCallback((nextStatus: AudioRecorderStatus) => {
    setRecorderState(nextStatus);
    if (nextStatus === 'permission') {
      setStatus({ state: 'idle', message: '打开麦克风' });
    }
    if (nextStatus === 'recording') {
      setRecordedAudio(null);
      setLatestJob(null);
      setScreen('record');
      setSignatureDataUrl(null);
      setHasDrawing(false);
      setCelebrating(false);
      setStatus({ state: 'idle', message: '录音中' });
    }
    if (nextStatus === 'error') {
      setStatus({ state: 'error', message: '麦克风不可用，请检查权限' });
    }
  }, []);

  const openDecorateScreen = useCallback(() => {
    if (!recordedAudio) return;
    setSignatureDataUrl(null);
    setHasDrawing(false);
    setScreen('decorate');
    setStatus({ state: 'idle', message: '画唱片' });
  }, [recordedAudio]);

  const returnToRecordScreen = useCallback(() => {
    setScreen('record');
    setStatus(recordedAudio ? { state: 'success', message: '已录好' } : { state: 'idle', message: '' });
  }, [recordedAudio]);

  const stageState = status.state === 'error' || recorderState === 'error'
    ? 'error'
    : recorderState === 'permission'
      ? 'permission'
      : isRecording || recorderState === 'recording'
        ? 'recording'
        : status.state === 'processing'
          ? 'uploading'
        : latestJob
          ? 'sent'
          : recordedAudio
            ? 'ready'
            : 'empty';
  const baseStatusTitle = {
    empty: '准备录音',
    permission: '打开麦克风',
    recording: '正在录音',
    ready: '录音完成',
    uploading: '正在上传',
    sent: '已送到制片台',
    error: '需要处理',
  }[stageState];
  const statusTitle = screen === 'decorate' ? '装饰唱片' : baseStatusTitle;
  const statusDetail = screen === 'decorate'
    ? hasDrawing ? '点完成送出' : '用手指画唱片'
    : stageState === 'empty'
    ? '先唱一段'
    : stageState === 'permission'
      ? '允许麦克风后会开始'
      : stageState === 'recording'
        ? '再点一次停止录音'
        : stageState === 'ready'
          ? screen === 'decorate' ? '正在画唱片' : '点下一步画唱片'
          : stageState === 'uploading'
            ? '正在送到制片台'
            : stageState === 'sent'
              ? '完成一张唱片'
              : status.message || '麦克风或上传出错';

  const isSubmitting = status.state === 'processing';

  return (
    <StageFrame>
      <main className="recorder-page" aria-label="录音">
        <section className="recorder-workbench">
          <section className={`recorder-main-panel recorder-stage-${stageState} recorder-screen-${screen}`}>
            <header className="recorder-header">
              <h1>{screen === 'decorate' ? '画唱片' : '录音台'}</h1>
              <div className={`recorder-status-card recorder-status-${stageState}`}>
                <div className="recorder-status-light" aria-hidden="true" />
                <div>
                  <strong>{statusTitle}</strong>
                  <span>{statusDetail}</span>
                </div>
              </div>
            </header>

            {screen === 'record' ? (
              <div className="recorder-stage-card">
                <div className="recorder-record-layout">
                  <div className={`recorder-voice-zone ${recordedAudio ? 'has-recording' : ''} ${isRecording ? 'is-recording' : ''}`}>
                    <div className="recorder-sound-stage" aria-hidden="true">
                      <span className="sound-ring sound-ring-one" />
                      <span className="sound-ring sound-ring-two" />
                      <span className="sound-ring sound-ring-three" />
                      <div className="sound-lane">
                        {[0, 1, 2, 3, 4].map(item => (
                          <i key={item} style={{ animationDelay: `${item * 80}ms` }} />
                        ))}
                      </div>
                    </div>

                    <div className="recorder-button-dock">
                      <AudioRecorder
                        onRecordingComplete={handleRecordingComplete}
                        onRecordingStateChange={setIsRecording}
                        onRecorderStatusChange={handleRecorderStatusChange}
                      />
                    </div>
                  </div>

                  <div className="recorder-action-zone">
                    {recordedAudio && !latestJob && (
                      <button
                        type="button"
                        className="recorder-next-action vector-pill vector-yellow"
                        onClick={openDecorateScreen}
                        aria-label="下一步"
                      >
                        <span>下一步</span>
                        <IconArrowRight />
                      </button>
                    )}

                    {latestJob && (
                      <div className={`recorder-achievement ${celebrating ? 'is-celebrating' : ''}`} aria-label="完成一张唱片">
                        <div className="recorder-medal" aria-hidden="true">
                          <IconCheck />
                        </div>
                        <strong>完成一张唱片</strong>
                        <span>已送到制片台</span>
                      </div>
                    )}
                  </div>
                </div>

                {latestJob && (
                  <div className="recorder-peak-stamp" aria-label="已送到制片台">
                    <IconCheck />
                    <span>已送到制片台</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="recorder-stage-card recorder-draw-card">
                <div className={`recorder-doodle-zone recorder-doodle-zone-full ${hasDrawing ? 'has-drawing' : ''}`}>
                  <header>
                    <strong>我的唱片</strong>
                    <span>{hasDrawing ? '已贴到唱片' : '画在唱片上'}</span>
                  </header>
                  <DrawingPad
                    onChange={setSignatureDataUrl}
                    onDrawingStateChange={setHasDrawing}
                  />
                </div>

                <div className="recorder-draw-actions">
                  <button
                    type="button"
                    className="recorder-back-action vector-pill vector-cream"
                    onClick={returnToRecordScreen}
                    disabled={isSubmitting}
                    aria-label="返回录音台"
                  >
                    <IconArrowRight />
                    <span>返回</span>
                  </button>
                  <button
                    type="button"
                    className="recorder-finish-action vector-pill vector-green"
                    onClick={uploadRecording}
                    disabled={!recordedAudio || !hasDrawing || isSubmitting}
                    aria-label="完成"
                  >
                    {isSubmitting ? <IconLoader /> : hasDrawing ? <IconCheck /> : <IconFingerTap />}
                    <span>{isSubmitting ? '上传中' : '完成'}</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </section>
      </main>
    </StageFrame>
  );
};

export const VinylPage: React.FC = () => {
  const [jobs, setJobs] = useState<RecordingJob[]>([]);
  const [status, setStatus] = useState<Status>({ state: 'idle', message: '等待录音' });
  const [vinylHistory, setVinylHistory] = useState<GeneratedVinylSet[]>([]);
  const [activeVinylSetIndex, setActiveVinylSetIndex] = useState(0);
  const [selectedVinylIndex, setSelectedVinylIndex] = useState(0);
  const [processingJobId, setProcessingJobId] = useState<string | null>(null);
  const autoStartedJobRef = useRef<string>('');
  const vinylSwipeStartRef = useRef<number | null>(null);
  const rehydratingReadyJobsRef = useRef('');
  const handledJobIdsRef = useRef<Set<string>>(new Set());
  const generatedVinyls = vinylHistory[activeVinylSetIndex] ?? [];
  const generatedVinyl = generatedVinyls[selectedVinylIndex] ?? null;
  const canShowPreviousVinyl = activeVinylSetIndex > 0;
  const canShowNextVinyl = activeVinylSetIndex < vinylHistory.length - 1 || jobs.length > 0;

  const ensureReadyVinylSet = useCallback(async (job: RecordingJob): Promise<GeneratedVinylSet> => {
    const restored = buildVinylSetFromJob(job);
    const existingStyleIds = new Set(restored.map(item => item.styleId));
    if (existingStyleIds.size >= VINYL_STYLE_OPTIONS.length || !job.audioDataUrl) {
      return sortVinylSet(restored);
    }

    const audioFile = await dataUrlToFile(job.audioDataUrl, job.audioFileName, job.audioMimeType);
    const completed = [...restored];
    for (const style of VINYL_STYLE_OPTIONS) {
      if (existingStyleIds.has(style.id)) continue;
      const { imageUrl, recordCode, styleId, styleName } = await audioToImage(audioFile, async (progressMessage) => {
        setStatus({ state: 'processing', message: `${style.name} ${progressMessage}` });
        return progressMessage;
      }, job.signatureDataUrl, style.id);

      const normalizedCode = normalizeCode(recordCode);
      await saveVinylRecord(normalizedCode, imageUrl).catch(err => console.error('Failed to save vinyl locally', err));
      await saveVinylToCloud(normalizedCode, imageUrl).catch(err => console.error('Failed to save vinyl to cloud', err));
      completed.push({ job, imageUrl, recordCode, styleId, styleName, shared: false });
      existingStyleIds.add(styleId);
    }

    const sorted = sortVinylSet(completed);
    const primary = sorted[0];
    if (primary) {
      const vinylVariants = serializeVinylSet(sorted);
      if (job.status === 'delivered') {
        const selected = sorted.find(item => item.styleId === job.selectedVinylStyleId) ?? primary;
        await markRecordingJobDelivered(job.id, {
          recordCode: selected.recordCode,
          vinylImageDataUrl: selected.imageUrl,
          selectedVinylStyleId: selected.styleId,
          vinylVariants,
        });
      } else {
        await markRecordingJobVinylReady(job.id, primary.recordCode, primary.imageUrl, vinylVariants);
      }
    }
    return sorted;
  }, []);

  const refreshJobs = useCallback(async () => {
    setStatus(prev => prev.state === 'processing' ? prev : { state: 'processing', message: '刷新中' });
    try {
      const pendingJobs = await fetchPendingRecordingJobs();
      const readyJobs: RecordingJob[] = await fetchReadyRecordingJobs().catch((): RecordingJob[] => []);
      const readyJobIds = new Set(readyJobs.map(job => job.id));
      const visibleHistoryJobIds = new Set(
        vinylHistory
          .map(group => group[0]?.job.id)
          .filter((id): id is string => Boolean(id))
      );
      if (vinylHistory.length === 0 && !processingJobId && readyJobs.length > 0 && !rehydratingReadyJobsRef.current) {
        rehydratingReadyJobsRef.current = readyJobs.map(job => job.id).join('|');
        const readyVinylSets: GeneratedVinylSet[] = [];
        for (const readyJob of readyJobs) {
          handledJobIdsRef.current.add(readyJob.id);
          const group = await ensureReadyVinylSet(readyJob);
          if (group.length > 0) readyVinylSets.push(group);
        }
        if (readyVinylSets.length > 0) {
          setVinylHistory(readyVinylSets);
        }
        setSelectedVinylIndex(0);
        setActiveVinylSetIndex(0);
        rehydratingReadyJobsRef.current = '';
      }
      const visiblePendingJobs = pendingJobs.filter(job => (
        job.id !== processingJobId
        && !handledJobIdsRef.current.has(job.id)
        && !readyJobIds.has(job.id)
        && !visibleHistoryJobIds.has(job.id)
      ));
      setJobs(visiblePendingJobs);
      setStatus({
        state: visiblePendingJobs.length ? 'success' : 'idle',
        message: visiblePendingJobs.length ? `${visiblePendingJobs.length} 条录音` : '等待录音',
      });
    } catch (error) {
      console.error(error);
      rehydratingReadyJobsRef.current = '';
      setStatus({ state: 'error', message: `队列错误：${error instanceof Error ? error.message : String(error)}` });
    }
  }, [ensureReadyVinylSet, processingJobId, vinylHistory]);

  const generateForJob = useCallback(async (job: RecordingJob) => {
    if (processingJobId) return;
    handledJobIdsRef.current.add(job.id);
    setProcessingJobId(job.id);
    setSelectedVinylIndex(0);
    setJobs(prev => prev.filter(item => item.id !== job.id));
    setStatus({ state: 'processing', message: '读取中' });

    try {
      const audioFile = await dataUrlToFile(job.audioDataUrl, job.audioFileName, job.audioMimeType);
      const variants: GeneratedVinyl[] = [];
      for (const style of VINYL_STYLE_OPTIONS) {
        const { imageUrl, recordCode, styleId, styleName } = await audioToImage(audioFile, async (progressMessage) => {
          setStatus({ state: 'processing', message: `${style.name} ${progressMessage}` });
          return progressMessage;
        }, job.signatureDataUrl, style.id);

        const normalizedCode = normalizeCode(recordCode);
        await saveVinylRecord(normalizedCode, imageUrl).catch(err => console.error('Failed to save vinyl locally', err));
        await saveVinylToCloud(normalizedCode, imageUrl).catch(err => console.error('Failed to save vinyl to cloud', err));
        variants.push({ job, imageUrl, recordCode, styleId, styleName, shared: false });
      }

      const primary = variants[0];
      if (primary) {
        await markRecordingJobVinylReady(job.id, primary.recordCode, primary.imageUrl, serializeVinylSet(variants));
      }

      const existingIndex = vinylHistory.findIndex(group => group[0]?.job.id === job.id);
      const nextIndex = existingIndex >= 0 ? existingIndex : vinylHistory.length;
      setVinylHistory(prev => {
        const index = prev.findIndex(group => group[0]?.job.id === job.id);
        if (index >= 0) {
          return prev.map((group, groupIndex) => groupIndex === index ? variants : group);
        }
        return [...prev, variants];
      });
      setActiveVinylSetIndex(nextIndex);
      setSelectedVinylIndex(0);
      setJobs(prev => prev.filter(item => item.id !== job.id));
      setStatus({ state: 'success', message: '三张唱片已完成' });
    } catch (error) {
      console.error(error);
      handledJobIdsRef.current.delete(job.id);
      setJobs(prev => prev.some(item => item.id === job.id) ? prev : [job, ...prev]);
      setStatus({ state: 'error', message: `制作失败：${error instanceof Error ? error.message : String(error)}` });
    } finally {
      setProcessingJobId(null);
    }
  }, [processingJobId, vinylHistory]);

  const shareGeneratedVinyl = useCallback(async () => {
    if (!generatedVinyl) return;

    const filename = `vinyl-${normalizeCode(generatedVinyl.recordCode)}.png`;
    try {
      const file = await dataUrlToFile(generatedVinyl.imageUrl, filename, 'image/png');
      const canShareFile = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (shouldUseNativeShare() && canShareFile && typeof navigator.share === 'function') {
        await navigator.share({ files: [file] });
        setStatus({ state: 'success', message: '选择隔空投送' });
      } else {
        downloadDataUrl(generatedVinyl.imageUrl, filename);
        setStatus({ state: 'success', message: '已下载' });
      }

      await markRecordingJobDelivered(generatedVinyl.job.id, {
        recordCode: generatedVinyl.recordCode,
        vinylImageDataUrl: generatedVinyl.imageUrl,
        selectedVinylStyleId: generatedVinyl.styleId,
        vinylVariants: serializeVinylSet(vinylHistory[activeVinylSetIndex] ?? []),
      }).catch(err => console.error('Failed to mark job delivered', err));
      setVinylHistory(prev => prev.map((group, groupIndex) => (
        groupIndex === activeVinylSetIndex
          ? group.map((item, index) => ({ ...item, shared: index === selectedVinylIndex }))
          : group
      )));
    } catch (error) {
      console.error(error);
      setStatus({ state: 'error', message: `发送失败：${error instanceof Error ? error.message : String(error)}` });
    }
  }, [activeVinylSetIndex, generatedVinyl, selectedVinylIndex, vinylHistory]);

  const showPreviousVinyl = useCallback(() => {
    setActiveVinylSetIndex(index => Math.max(0, index - 1));
    setSelectedVinylIndex(0);
  }, []);

  const showNextVinyl = useCallback(() => {
    if (activeVinylSetIndex < vinylHistory.length - 1) {
      setActiveVinylSetIndex(index => Math.min(vinylHistory.length - 1, index + 1));
      setSelectedVinylIndex(0);
      return;
    }

    const nextJob = jobs[0];
    if (nextJob) {
      autoStartedJobRef.current = nextJob.id;
      generateForJob(nextJob);
      return;
    }

    refreshJobs();
  }, [activeVinylSetIndex, generateForJob, jobs, refreshJobs, vinylHistory.length]);

  const handleVinylSwipeStart = useCallback((event: React.PointerEvent<HTMLElement>) => {
    vinylSwipeStartRef.current = event.clientX;
  }, []);

  const handleVinylSwipeEnd = useCallback((event: React.PointerEvent<HTMLElement>) => {
    const start = vinylSwipeStartRef.current;
    vinylSwipeStartRef.current = null;
    if (start == null) return;

    const distance = event.clientX - start;
    if (Math.abs(distance) < 52) return;
    if (distance > 0 && canShowPreviousVinyl) {
      showPreviousVinyl();
      return;
    }
    if (distance < 0 && canShowNextVinyl) {
      showNextVinyl();
    }
  }, [canShowNextVinyl, canShowPreviousVinyl, showNextVinyl, showPreviousVinyl]);

  useEffect(() => {
    refreshJobs();
    const interval = window.setInterval(refreshJobs, 5000);
    return () => window.clearInterval(interval);
  }, [refreshJobs]);

  useEffect(() => subscribeRecordingJobUpdates(refreshJobs), [refreshJobs]);

  useEffect(() => {
    if (processingJobId || generatedVinyls.length > 0 || jobs.length === 0) return;
    const nextJob = jobs[0];
    if (autoStartedJobRef.current === nextJob.id) return;
    autoStartedJobRef.current = nextJob.id;
    generateForJob(nextJob);
  }, [generatedVinyls.length, generateForJob, jobs, processingJobId]);

  const processingJob = jobs.find(job => job.id === processingJobId) ?? null;
  const visibleJobs = jobs.slice(0, 5);
  const stageState = status.state === 'error'
    ? 'error'
    : processingJobId
      ? 'making'
      : generatedVinyl
        ? generatedVinyl.shared ? 'sent' : 'ready'
        : jobs.length
          ? 'queued'
          : 'empty';
  const statusTitle = {
    empty: '等待录音',
    queued: '发现录音',
    making: '正在制作',
    ready: '唱片完成',
    sent: '已经发送',
    error: '需要处理',
  }[stageState];
  const statusDetail = stageState === 'empty'
    ? '第一台 iPad 录完会出现在这里'
    : stageState === 'queued'
      ? '会自动制作，也可以手动点制作'
      : stageState === 'making'
        ? status.message || '正在把声音压进唱片'
        : stageState === 'ready'
          ? '下载或隔空投送给唱歌的人'
          : stageState === 'sent'
            ? '可以切换唱片'
            : status.message;

  return (
    <StageFrame>
      <main className="vinyl-page" aria-label="唱片机">
        <section className="vinyl-workbench">
          <div className="vinyl-main-panel">
            <header className="vinyl-header">
              <div>
                <h1>制片台</h1>
              </div>
              <button
                onClick={refreshJobs}
                className="vinyl-text-button vinyl-text-button-blue"
                aria-label="刷新"
              >
                <IconRefresh />
                <span>刷新</span>
              </button>
            </header>

            <div
              className="vinyl-stage-card"
              onPointerDown={handleVinylSwipeStart}
              onPointerUp={handleVinylSwipeEnd}
              onPointerCancel={() => { vinylSwipeStartRef.current = null; }}
            >
              {generatedVinyl && (
                <button
                  type="button"
                  onClick={showPreviousVinyl}
                  disabled={!canShowPreviousVinyl}
                  className="vinyl-stage-nav vinyl-stage-nav-previous"
                  aria-label="上一张唱片"
                >
                  <IconNext />
                </button>
              )}
              <div className={`vinyl-platter-display ${processingJobId ? 'is-making' : ''}`}>
                <RecordArt imageUrl={generatedVinyl?.imageUrl} spinning={Boolean(generatedVinyl)} />
              </div>
              {generatedVinyl && (
                <button
                  type="button"
                  onClick={showNextVinyl}
                  disabled={!canShowNextVinyl}
                  className="vinyl-stage-nav vinyl-stage-nav-next"
                  aria-label="下一张唱片"
                >
                  <IconNext />
                </button>
              )}

              <div className={`vinyl-status-card vinyl-status-${stageState}`}>
                <div className="vinyl-status-light" aria-hidden="true" />
                <div>
                  <strong>{statusTitle}</strong>
                  <span>{statusDetail}</span>
                </div>
              </div>
            </div>

            <div className={`vinyl-bottom-row ${generatedVinyl ? 'has-result' : ''}`}>
              <div className="vinyl-progress-panel" aria-label="当前流程">
                <header>
                  <span>当前流程</span>
                </header>
                <ol className="vinyl-progress-rail">
                  <li className={jobs.length || processingJobId || generatedVinyl ? 'is-done' : ''}>
                    <i>1</i>
                    <span>录音</span>
                  </li>
                  <li className={processingJobId ? 'is-now' : generatedVinyl ? 'is-done' : ''}>
                    <i>2</i>
                    <span>制作</span>
                  </li>
                  <li className={generatedVinyl?.shared ? 'is-done' : generatedVinyl ? 'is-now' : ''}>
                    <i>3</i>
                    <span>发送</span>
                  </li>
                </ol>
              </div>

              {generatedVinyl && (
                <div className="vinyl-result-strip">
                  {generatedVinyls.length > 0 && (
                    <div className="vinyl-style-options" aria-label="唱片版本">
                      {generatedVinyls.map((item, index) => (
                        <button
                          key={item.styleId}
                          type="button"
                          className={index === selectedVinylIndex ? 'is-selected' : ''}
                          onClick={() => setSelectedVinylIndex(index)}
                          aria-label={`选择${item.styleName}`}
                        >
                          <RecordArt imageUrl={item.imageUrl} />
                          <span>{item.styleName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <aside className="vinyl-side-panel">
            <section className="vinyl-queue-panel">
              <header>
                <div>
                  <span>录音队列</span>
                  <strong>{jobs.length}</strong>
                </div>
                {processingJob && <em>制作中</em>}
              </header>

              <div className="vinyl-job-list">
                {visibleJobs.length === 0 && (
                  <div className="vinyl-empty-state">
                    <strong>还没有录音</strong>
                    <p>第一台 iPad 上传后会自动出现</p>
                  </div>
                )}

                {visibleJobs.map((job, index) => {
                  const active = processingJobId === job.id;
                  return (
                    <div
                      key={job.id}
                      className={`vinyl-job-row ${active ? 'is-active' : ''}`}
                    >
                      <span className="vinyl-job-index">{index + 1}</span>
                      <span className="vinyl-job-meta">
                        <strong>{active ? '正在制作' : '等待制作'}</strong>
                        <small>{formatClock(job.createdAt)} · {formatBytes(job.audioSize)}</small>
                      </span>
                      <button
                        onClick={() => generateForJob(job)}
                        disabled={Boolean(processingJobId)}
                        className="vinyl-job-make-button"
                        aria-label={`制作第 ${index + 1} 条录音`}
                      >
                        {active ? <IconLoader /> : <IconWand />}
                        <span>{active ? '制作中' : '制作'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="vinyl-action-panel">
              <header>
                <span>交给唱歌的人</span>
                <strong>{generatedVinyl ? generatedVinyl.shared ? '已发送' : '可发送' : '等待唱片'}</strong>
              </header>

              {generatedVinyl ? (
                <div className="vinyl-action-grid">
                  <a
                    href={generatedVinyl.imageUrl}
                    download={`vinyl-${normalizeCode(generatedVinyl.recordCode)}.png`}
                    className="vinyl-big-action vinyl-big-action-blue"
                    aria-label="下载"
                  >
                    <IconDownload />
                    <span>下载</span>
                  </a>
                  <button
                    onClick={shareGeneratedVinyl}
                    className="vinyl-big-action vinyl-big-action-green"
                    aria-label="隔空投送"
                  >
                    <IconAirDrop />
                    <span>隔空投送</span>
                  </button>
                </div>
              ) : (
                <div className="vinyl-action-wait">
                  <strong>暂无操作</strong>
                  <p>唱片完成后显示发送按钮</p>
                </div>
              )}
            </section>

            {status.state === 'error' && (
              <div className="vinyl-error-card" role="status" aria-label={status.message}>
                {status.message}
              </div>
            )}
          </aside>
        </section>
      </main>
    </StageFrame>
  );
};
