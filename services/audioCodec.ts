import type { AudioFeatures, DecodedAudioResult, StegoHeader, VinylGenerationResult, VinylStyleId } from '../types';

const MAGIC_NUMBER = 'AUDORB'; // Audio Orbit
const BITS_PER_CHANNEL = 2; // Using 2 bits per color channel (R,G,B) = 6 bits per pixel
const CANVAS_SIZE = 1024; // Fixed canvas size for consistency
const RECORD_CODE_PREFIX = 'VO';

export const VINYL_STYLE_OPTIONS: { id: VinylStyleId; name: string; detail: string }[] = [
    { id: 'candy', name: '糖果色', detail: '和页面同一套颜色' },
    { id: 'ribbon', name: '彩带版', detail: '换成流动彩带唱片' },
    { id: 'playground', name: '乐园版', detail: '像幼儿园贴纸作品' },
];

// Render a compact, readable identifier from hash bytes
const formatRecordCode = (hashBytes: Uint8Array): string => {
    const hex = Array.from(hashBytes)
        .map(byte => byte.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();

    const shortHex = hex.slice(0, 20) || hex;
    const groups = shortHex.match(/.{1,4}/g) || [shortHex];

    return `${RECORD_CODE_PREFIX}-${groups.join('-')}`;
};

// Hash audio data (and signature when present) to generate a deterministic record code
const hashAudioBytes = async (audioBytes: ArrayBuffer): Promise<Uint8Array> => {
    const subtle = crypto?.subtle;
    if (!subtle) {
        throw new Error('浏览器不支持');
    }

    return new Uint8Array(await subtle.digest('SHA-256', audioBytes));
};

const generateRecordCodeFromHash = async (audioHash: Uint8Array, signatureDataUrl?: string | null, styleId: VinylStyleId = 'candy'): Promise<string> => {
    const subtle = crypto?.subtle;
    if (!subtle) {
        throw new Error('浏览器不支持');
    }

    const signatureBytes = signatureDataUrl ? new TextEncoder().encode(signatureDataUrl) : new Uint8Array();
    const styleBytes = new TextEncoder().encode(styleId);

    const combinedInput = signatureBytes.length || styleBytes.length
        ? (() => {
            const combined = new Uint8Array(audioHash.length + signatureBytes.length + styleBytes.length);
            combined.set(audioHash);
            combined.set(signatureBytes, audioHash.length);
            combined.set(styleBytes, audioHash.length + signatureBytes.length);
            return combined;
        })()
        : audioHash;

    const finalHash = new Uint8Array(await subtle.digest('SHA-256', combinedInput));
    return formatRecordCode(finalHash);
};

// Hash audio data (and signature when present) to generate a deterministic record code
const generateRecordCode = async (audioBytes: ArrayBuffer, signatureDataUrl?: string | null, styleId: VinylStyleId = 'candy'): Promise<string> => {
    const audioHash = await hashAudioBytes(audioBytes);
    return generateRecordCodeFromHash(audioHash, signatureDataUrl, styleId);
};

/**
 * A simple pseudo-random number generator for deterministic results based on a seed.
 */
function mulberry32(a: number) {
    return function() {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
}

/**
 * Keeps generated grooves inside the app palette so the drawing preview matches the final vinyl.
 */
const generateColorPalette = (features: AudioFeatures): [string, string, string] => {
    const seed = features.spectrogram.slice(0, 120).reduce((acc, frame, i) =>
        acc + frame.reduce((a, b) => a + b, i + 1), 1);
    const random = mulberry32(seed);
    const palettes: [string, string, string][] = [
        ['#35b9d6', '#75d66f', '#ffd868'],
        ['#75d66f', '#ffd868', '#fffdf5'],
        ['#ffd868', '#35b9d6', '#ff5a50'],
    ];
    return palettes[Math.floor(random() * palettes.length) % palettes.length];
};


// --- ENCODING ---

export const audioToImage = async (
    audioFile: File,
    onProgress: (message: string) => Promise<string>,
    signatureDataUrl?: string | null,
    styleId: VinylStyleId = 'candy'
): Promise<VinylGenerationResult> => {
    const arrayBuffer = await audioFile.arrayBuffer();
    const style = VINYL_STYLE_OPTIONS.find(item => item.id === styleId) ?? VINYL_STYLE_OPTIONS[0];
    const recordCode = await generateRecordCode(arrayBuffer, signatureDataUrl, style.id);
    
    onProgress('分析中');
    const features = await extractFeaturesForVinyl(arrayBuffer);

    onProgress('制作中');
    const canvas = document.createElement('canvas');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('画布不可用');

    drawOrbit(ctx, features, style.id);

    if (signatureDataUrl) {
        onProgress('签名中');
        await addSignatureToVinyl(ctx, signatureDataUrl);
    }

    onProgress('写入中');
    // Keep this as the final canvas operation. Any drawing after this can corrupt the hidden audio bits.
    await embedDataInCanvas(ctx, arrayBuffer, audioFile.type, recordCode);

    onProgress('完成');
    return { 
        imageUrl: canvas.toDataURL('image/png'),
        recordCode,
        styleId: style.id,
        styleName: style.name,
    };
};

const extractFeaturesForVinyl = async (audioBytes: ArrayBuffer): Promise<AudioFeatures> => {
    const AudioContextCtor = window.AudioContext || (window as Window & typeof globalThis & {
        webkitAudioContext?: typeof AudioContext;
    }).webkitAudioContext;
    if (AudioContextCtor) {
        const audioContext = new AudioContextCtor();
        try {
            const audioBuffer = await audioContext.decodeAudioData(audioBytes.slice(0));
            return await extractAudioFeatures(audioBuffer);
        } catch (err) {
            console.warn('Audio decode failed, generating vinyl from raw bytes', err);
        } finally {
            audioContext.close?.().catch(() => {});
        }
    }

    return extractByteAudioFeatures(audioBytes);
};

const extractByteAudioFeatures = (audioBytes: ArrayBuffer): AudioFeatures => {
    const bytes = new Uint8Array(audioBytes);
    const safeBytes = bytes.length > 0 ? bytes : new Uint8Array([0]);
    const frameCount = Math.max(96, Math.min(360, Math.floor(safeBytes.length / 96)));
    const binCount = 128;
    const spectrogram: Uint8Array[] = [];
    const onsets: { time: number; energy: number }[] = [];
    let lastEnergy = 0;

    for (let frame = 0; frame < frameCount; frame++) {
        const row = new Uint8Array(binCount);
        const start = Math.floor((frame / frameCount) * safeBytes.length);
        let energy = 0;

        for (let bin = 0; bin < binCount; bin++) {
            const a = safeBytes[(start + bin * 17) % safeBytes.length];
            const b = safeBytes[(start + bin * 53 + frame * 7) % safeBytes.length];
            const value = (a ^ b ^ ((frame * 13 + bin * 5) & 0xff)) & 0xff;
            row[bin] = value;
            energy += value * value;
        }

        if (energy - lastEnergy > 450000) {
            onsets.push({ time: frame / frameCount, energy });
        }
        lastEnergy = energy;
        spectrogram.push(row);
    }

    const sampleCount = Math.min(4096, Math.max(256, safeBytes.length));
    const channel = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
        channel[i] = (safeBytes[Math.floor((i / sampleCount) * safeBytes.length)] - 128) / 128;
    }

    return {
        duration: Math.max(1, safeBytes.length / 16000),
        channelData: [channel],
        sampleRate: 44100,
        spectrogram,
        onsets,
    };
};

/**
 * 智能音频检测和截取，自动找到有效音频段的开始和结束
 * 使用改进的语音活动检测（VAD）算法
 */
const detectAndTrimAudio = (buffer: AudioBuffer): AudioBuffer => {
    const channelData = buffer.getChannelData(0); // 使用第一个声道进行分析
    const sampleRate = buffer.sampleRate;
    const frameSize = 1024; // 分析帧大小
    const hopSize = frameSize / 2; // 帧之间的跳跃大小
    
    let startFrame = 0;
    let endFrame = channelData.length;
    
    // 计算更智能的能量阈值
    const energies: number[] = [];
    for (let i = 0; i < channelData.length - frameSize; i += hopSize) {
        const frameEnergy = channelData.slice(i, i + frameSize)
            .reduce((sum, sample) => sum + sample * sample, 0) / frameSize;
        energies.push(frameEnergy);
    }
    
    // 使用百分位数计算阈值，更鲁棒
    energies.sort((a, b) => a - b);
    const energyThreshold = energies[Math.floor(energies.length * 0.3)]; // 30%分位数作为阈值
    
    // 检测音频开始（从开头向后搜索，需要连续几帧都超过阈值）
    let consecutiveFrames = 0;
    const requiredConsecutiveFrames = 3; // 需要连续3帧都超过阈值
    
    for (let i = 0; i < channelData.length - frameSize; i += hopSize) {
        const frameEnergy = channelData.slice(i, i + frameSize)
            .reduce((sum, sample) => sum + sample * sample, 0) / frameSize;
        
        if (frameEnergy > energyThreshold) {
            consecutiveFrames++;
            if (consecutiveFrames >= requiredConsecutiveFrames) {
                startFrame = Math.max(0, i - frameSize * 2); // 稍微提前一点开始
                break;
            }
        } else {
            consecutiveFrames = 0;
        }
    }
    
    // 检测音频结束（从结尾向前搜索，同样需要连续几帧）
    consecutiveFrames = 0;
    
    for (let i = channelData.length - frameSize; i >= frameSize; i -= hopSize) {
        const frameEnergy = channelData.slice(i, i + frameSize)
            .reduce((sum, sample) => sum + sample * sample, 0) / frameSize;
        
        if (frameEnergy > energyThreshold) {
            consecutiveFrames++;
            if (consecutiveFrames >= requiredConsecutiveFrames) {
                endFrame = Math.min(channelData.length, i + frameSize * 3); // 稍微延后一点结束
                break;
            }
        } else {
            consecutiveFrames = 0;
        }
    }
    
    // 确保截取的音频段有最小长度（至少1.5秒）
    const minDuration = sampleRate * 1.5;
    if (endFrame - startFrame < minDuration) {
        const center = Math.floor((startFrame + endFrame) / 2);
        startFrame = Math.max(0, center - minDuration / 2);
        endFrame = Math.min(channelData.length, center + minDuration / 2);
    }
    
    // 添加淡入淡出效果，避免突然的开始和结束
    const fadeLength = Math.min(sampleRate * 0.1, (endFrame - startFrame) / 4); // 100ms或总长度的1/4
    
    // 创建新的AudioBuffer
    const trimmedBuffer = new AudioContext().createBuffer(
        buffer.numberOfChannels,
        endFrame - startFrame,
        sampleRate
    );
    
    // 复制截取的数据并应用淡入淡出
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const originalData = buffer.getChannelData(channel);
        const trimmedData = trimmedBuffer.getChannelData(channel);
        
        // 复制主要数据
        trimmedData.set(originalData.slice(startFrame, endFrame));
        
        // 应用淡入效果
        for (let i = 0; i < fadeLength; i++) {
            const fadeInFactor = i / fadeLength;
            trimmedData[i] *= fadeInFactor;
        }
        
        // 应用淡出效果
        for (let i = 0; i < fadeLength; i++) {
            const fadeOutFactor = (fadeLength - i) / fadeLength;
            const index = trimmedData.length - fadeLength + i;
            trimmedData[index] *= fadeOutFactor;
        }
    }
    
    return trimmedBuffer;
};

const extractAudioFeatures = async (buffer: AudioBuffer): Promise<AudioFeatures> => {
    // 首先进行智能音频截取
    const trimmedBuffer = detectAndTrimAudio(buffer);
    
    const channelData = Array.from({ length: trimmedBuffer.numberOfChannels }, (_, i) => trimmedBuffer.getChannelData(i));
    const sampleRate = trimmedBuffer.sampleRate;
    const duration = trimmedBuffer.duration;
    
    // Simple feature extraction for visualization
    const offlineContext = new OfflineAudioContext(trimmedBuffer.numberOfChannels, trimmedBuffer.length, sampleRate);
    const source = offlineContext.createBufferSource();
    source.buffer = trimmedBuffer;
    
    const analyser = offlineContext.createAnalyser();
    analyser.fftSize = 512;
    const frequencyBinCount = analyser.frequencyBinCount;
    
    source.connect(analyser);

    const spectrogram: Uint8Array[] = [];
    const onsets: { time: number; energy: number }[] = [];
    let lastEnergy = 0;

    // Using ScriptProcessorNode to analyze frames during offline rendering.
    const frameSize = 1024;
    const scriptProcessor = offlineContext.createScriptProcessor(frameSize, trimmedBuffer.numberOfChannels, trimmedBuffer.numberOfChannels);

    scriptProcessor.onaudioprocess = () => {
        // Check if rendering is still within the duration of the audio clip
        if (offlineContext.currentTime < duration) {
            const freqData = new Uint8Array(frequencyBinCount);
            analyser.getByteFrequencyData(freqData);
            spectrogram.push(new Uint8Array(freqData));
            
            // Onset detection (simplified spectral flux)
            const currentEnergy = freqData.reduce((sum, val) => sum + val * val, 0);
            const energyIncrease = currentEnergy - lastEnergy;
            if (energyIncrease > 1e6) { // Heuristic threshold
                onsets.push({ time: offlineContext.currentTime, energy: currentEnergy });
            }
            lastEnergy = currentEnergy;
        }
    };

    analyser.connect(scriptProcessor);
    scriptProcessor.connect(offlineContext.destination);
    
    source.start(0);
    await offlineContext.startRendering();

    return { duration, channelData, sampleRate, spectrogram, onsets };
};

const getFeatureSeed = (features: AudioFeatures): number => features.spectrogram.slice(0, 128).reduce((acc, frame, index) => {
    const row = frame.reduce((sum, value, bin) => sum + value * (bin + 1), 0);
    return (acc + row + index * 9973) >>> 0;
}, 0xA11CE);

const drawStar = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, points = 5) => {
    const inner = radius * 0.46;
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
        const angle = -Math.PI / 2 + i * Math.PI / points;
        const r = i % 2 === 0 ? radius : inner;
        const px = x + Math.cos(angle) * r;
        const py = y + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
};

const drawRecordLabel = (
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number,
    labelRadius: number,
    fill: string,
    innerFill: string,
    stroke = '#fffdf5'
) => {
    const fullCircle = Math.PI * 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, labelRadius, 0, fullCircle);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(8, labelRadius * 0.08);
    ctx.strokeStyle = stroke;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(centerX, centerY, labelRadius * 0.52, 0, fullCircle);
    ctx.fillStyle = innerFill;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY, labelRadius * 0.76, 0, fullCircle);
    ctx.strokeStyle = 'rgba(255, 253, 245, 0.42)';
    ctx.lineWidth = Math.max(3, labelRadius * 0.025);
    ctx.stroke();
};

const drawCapsule = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number
) => {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
};

const drawCandyVinyl = (
    ctx: CanvasRenderingContext2D,
    features: AudioFeatures,
    centerX: number,
    centerY: number,
    outerRadius: number,
    labelRadius: number
) => {
    const fullCircle = Math.PI * 2;
    const palette = ['#4fb8d2', '#9ee1e8', '#65bf66', '#ffd868', '#ff5a50'];
    const ringWidth = outerRadius - labelRadius;

    ctx.fillStyle = '#9ee1e8';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = '#fff8e8';
    ctx.beginPath();
    ctx.ellipse(centerX, ctx.canvas.height * 0.86, ctx.canvas.width * 0.64, ctx.canvas.height * 0.19, 0, 0, fullCircle);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY + outerRadius * 0.045, outerRadius * 1.02, 0, fullCircle);
    ctx.fillStyle = 'rgba(20, 122, 152, 0.18)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 22, 0, fullCircle);
    ctx.fillStyle = '#fffdf5';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius, 0, fullCircle);
    ctx.clip();
    const base = ctx.createRadialGradient(centerX - outerRadius * 0.24, centerY - outerRadius * 0.30, labelRadius * 0.2, centerX, centerY, outerRadius);
    base.addColorStop(0, '#fffdf5');
    base.addColorStop(0.46, '#fff8e8');
    base.addColorStop(1, '#e9f4e7');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.globalAlpha = 0.62;
    ctx.fillStyle = '#d9f2f5';
    ctx.beginPath();
    ctx.ellipse(centerX - outerRadius * 0.34, centerY - outerRadius * 0.30, outerRadius * 0.34, outerRadius * 0.18, -0.55, 0, fullCircle);
    ctx.fill();

    for (let r = labelRadius + 18; r < outerRadius - 10; r += 16) {
        const color = palette[Math.floor((r - labelRadius) / 18) % palette.length];
        ctx.beginPath();
        ctx.arc(centerX, centerY, r, 0, fullCircle);
        ctx.strokeStyle = color;
        ctx.globalAlpha = color === '#9ee1e8' ? 0.24 : 0.20;
        ctx.lineWidth = 5.2;
        ctx.stroke();
    }

    const timeSteps = features.spectrogram.length;
    const freqBins = features.spectrogram[0]?.length || 1;
    ctx.lineCap = 'round';
    for (let t = 0; t < timeSteps; t += 2) {
        const angle = (t / timeSteps) * fullCircle;
        const freqData = features.spectrogram[t];
        const low = freqData[Math.floor(freqBins * 0.18)] / 255;
        const mid = freqData[Math.floor(freqBins * 0.42)] / 255;
        const high = freqData[Math.floor(freqBins * 0.72)] / 255;
        const radius = labelRadius + 34 + ringWidth * (0.27 + mid * 0.38);
        const length = ringWidth * (0.08 + high * 0.15);
        ctx.beginPath();
        ctx.moveTo(centerX + radius * Math.cos(angle), centerY + radius * Math.sin(angle));
        ctx.lineTo(centerX + (radius + length) * Math.cos(angle), centerY + (radius + length) * Math.sin(angle));
        ctx.strokeStyle = palette[(t / 2) % palette.length];
        ctx.globalAlpha = 0.20 + low * 0.18;
        ctx.lineWidth = 2.2 + mid * 3.3;
        ctx.stroke();
    }
    ctx.restore();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 3, 0, fullCircle);
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 15;
    ctx.stroke();
    drawRecordLabel(ctx, centerX, centerY, labelRadius, '#ffd868', '#fff8e8');
};

const drawRibbonVinyl = (
    ctx: CanvasRenderingContext2D,
    features: AudioFeatures,
    centerX: number,
    centerY: number,
    outerRadius: number,
    labelRadius: number
) => {
    const fullCircle = Math.PI * 2;
    const palette = generateColorPalette(features);
    const ringWidth = outerRadius - labelRadius;

    ctx.fillStyle = '#102c28';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.beginPath();
    ctx.arc(centerX, centerY + outerRadius * 0.055, outerRadius * 1.02, 0, fullCircle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 18, 0, fullCircle);
    ctx.fillStyle = '#fffdf5';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius, 0, fullCircle);
    ctx.clip();
    const base = ctx.createRadialGradient(centerX, centerY, labelRadius, centerX, centerY, outerRadius);
    base.addColorStop(0, '#2e675b');
    base.addColorStop(0.52, '#183f38');
    base.addColorStop(1, '#0b1e1b');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    for (let r = labelRadius + 10; r < outerRadius; r += 7) {
        ctx.beginPath();
        ctx.arc(centerX, centerY, r, 0, fullCircle);
        ctx.strokeStyle = r % 21 === 0 ? 'rgba(255, 253, 245, 0.13)' : 'rgba(255, 253, 245, 0.075)';
        ctx.lineWidth = r % 21 === 0 ? 1.6 : 1;
        ctx.stroke();
    }

    const timeSteps = features.spectrogram.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let band = 0; band < 5; band++) {
        ctx.beginPath();
        for (let t = 0; t <= timeSteps; t++) {
            const index = t % timeSteps;
            const row = features.spectrogram[index];
            const energy = row[(band * 31 + index) % row.length] / 255;
            const angle = (t / timeSteps) * fullCircle;
            const radius = labelRadius + ringWidth * (0.16 + band * 0.15) + Math.sin(t / 9 + band * 0.8) * 12 + energy * 21;
            const x = centerX + radius * Math.cos(angle);
            const y = centerY + radius * Math.sin(angle);
            if (t === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = band === 4 ? '#fffdf5' : palette[band % 3];
        ctx.globalAlpha = band === 4 ? 0.30 : 0.72;
        ctx.lineWidth = band === 4 ? 8 : 13;
        ctx.stroke();
    }

    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#9ee1e8';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius * 0.78, 0.12, fullCircle * 0.55);
    ctx.stroke();
    ctx.restore();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 2, 0, fullCircle);
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 14;
    ctx.stroke();
    drawRecordLabel(ctx, centerX, centerY, labelRadius, '#4fb8d2', '#fff8e8');
};

const drawPlaygroundVinyl = (
    ctx: CanvasRenderingContext2D,
    features: AudioFeatures,
    centerX: number,
    centerY: number,
    outerRadius: number,
    labelRadius: number
) => {
    const fullCircle = Math.PI * 2;
    const rng = mulberry32(getFeatureSeed(features) + 0x51A7);
    const palette = ['#ff5a50', '#ffd868', '#65bf66', '#4fb8d2', '#fffdf5'];
    const ringWidth = outerRadius - labelRadius;

    ctx.fillStyle = '#fff8e8';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = '#9ee1e8';
    ctx.beginPath();
    ctx.ellipse(centerX, ctx.canvas.height * 0.20, ctx.canvas.width * 0.62, ctx.canvas.height * 0.22, 0, 0, fullCircle);
    ctx.fill();

    for (let i = 0; i < 28; i++) {
        const angle = (i / 28) * fullCircle;
        const radius = outerRadius + 26 + (i % 2) * 5;
        const x = centerX + radius * Math.cos(angle);
        const y = centerY + radius * Math.sin(angle);
        ctx.beginPath();
        ctx.arc(x, y, 17, 0, fullCircle);
        ctx.fillStyle = palette[i % palette.length];
        ctx.globalAlpha = 0.9;
        ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 18, 0, fullCircle);
    ctx.fillStyle = '#fffdf5';
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius, 0, fullCircle);
    ctx.clip();
    ctx.fillStyle = '#fff2bc';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    for (let r = labelRadius + 16; r < outerRadius - 12; r += 28) {
        ctx.beginPath();
        ctx.arc(centerX, centerY, r, 0, fullCircle);
        ctx.strokeStyle = palette[Math.floor(r / 30) % palette.length];
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 10;
        ctx.stroke();
    }

    ctx.beginPath();
    for (let t = 0; t <= 240; t++) {
        const angle = (t / 240) * fullCircle;
        const row = features.spectrogram[t % features.spectrogram.length];
        const energy = row[(t * 7) % row.length] / 255;
        const radius = labelRadius + ringWidth * 0.48 + Math.sin(t / 10) * 24 + energy * 26;
        const x = centerX + radius * Math.cos(angle);
        const y = centerY + radius * Math.sin(angle);
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#fffdf5';
    ctx.globalAlpha = 0.76;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.stroke();

    for (let i = 0; i < 42; i++) {
        const angle = rng() * fullCircle;
        const radius = labelRadius + 20 + rng() * (outerRadius - labelRadius - 45);
        const x = centerX + radius * Math.cos(angle);
        const y = centerY + radius * Math.sin(angle);
        const size = 11 + rng() * 22;
        ctx.fillStyle = palette[i % palette.length];
        ctx.globalAlpha = 0.88;
        if (i % 3 === 0) {
            drawStar(ctx, x, y, size * 0.62);
            ctx.fill();
        } else if (i % 3 === 1) {
            drawCapsule(ctx, x - size * 0.58, y - size * 0.40, size * 1.16, size * 0.80, size * 0.36);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.arc(x, y, size * 0.48, 0, fullCircle);
            ctx.fill();
        }
    }
    ctx.restore();

    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outerRadius + 4, 0, fullCircle);
    ctx.strokeStyle = '#fffdf5';
    ctx.lineWidth = 18;
    ctx.stroke();
    drawRecordLabel(ctx, centerX, centerY, labelRadius, '#65bf66', '#fff8e8');
};

const drawOrbit = (ctx: CanvasRenderingContext2D, features: AudioFeatures, styleId: VinylStyleId) => {
    const { width, height } = ctx.canvas;
    const centerX = width / 2;
    const centerY = height / 2;
    const outerRadius = Math.min(width, height) * 0.43;
    const labelRadius = outerRadius * 0.27;

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, width, height);

    if (styleId === 'ribbon') {
        drawRibbonVinyl(ctx, features, centerX, centerY, outerRadius, labelRadius);
        return;
    }

    if (styleId === 'playground') {
        drawPlaygroundVinyl(ctx, features, centerX, centerY, outerRadius, labelRadius);
        return;
    }

    drawCandyVinyl(ctx, features, centerX, centerY, outerRadius, labelRadius);
};


const embedDataInCanvas = async (ctx: CanvasRenderingContext2D, payload: ArrayBuffer, mimeType: string, recordCode: string) => {
    const header: StegoHeader = {
        magic: MAGIC_NUMBER,
        mimeType,
        payloadLength: payload.byteLength,
        bitsPerChannel: BITS_PER_CHANNEL,
        recordCode,
    };
    
    const headerJson = JSON.stringify(header);
    const headerBytes = new TextEncoder().encode(headerJson);
    const headerLengthBytes = new Uint8Array(4); // 32-bit integer for header length
    new DataView(headerLengthBytes.buffer).setUint32(0, headerBytes.length, false); // Big-endian

    const finalPayload = new Uint8Array(headerLengthBytes.length + headerBytes.length + payload.byteLength);
    finalPayload.set(headerLengthBytes, 0);
    finalPayload.set(headerBytes, headerLengthBytes.length);
    finalPayload.set(new Uint8Array(payload), headerLengthBytes.length + headerBytes.length);

    const { width, height } = ctx.canvas;
    const capacity = width * height * 3 * BITS_PER_CHANNEL / 8; // in bytes
    if (finalPayload.length > capacity) {
        throw new Error(`音频太长（${(finalPayload.length / 1024 / 1024).toFixed(2)}MB）`);
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const bitMask = (1 << BITS_PER_CHANNEL) - 1;
    const clearMask = 0xFF << BITS_PER_CHANNEL;

    let byteIndex = 0;
    let bitIndex = 0;
    
    for (let i = 0; i < data.length; i += 4) {
        for (let j = 0; j < 3; j++) { // R, G, B channels
            if (byteIndex >= finalPayload.length) break;
            
            const bitsToEmbed = (finalPayload[byteIndex] >> bitIndex) & bitMask;
            data[i + j] = (data[i + j] & clearMask) | bitsToEmbed;
            
            bitIndex += BITS_PER_CHANNEL;
            if (bitIndex >= 8) {
                bitIndex = 0;
                byteIndex++;
            }
        }
         if (byteIndex >= finalPayload.length) break;
    }

    ctx.putImageData(imageData, 0, 0);
};

// --- DECODING ---

export const imageToAudio = async (imageFile: File, onProgress: (message: string) => Promise<string>): Promise<DecodedAudioResult> => {
    const imageUrl = URL.createObjectURL(imageFile);
    const img = new Image();
    
    const imageLoadPromise = new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = imageUrl;
    });

    await imageLoadPromise;
    onProgress('读取中');

    const canvas = document.createElement('canvas');
    // 保持原始图片尺寸，不进行缩放
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    
    const ctx = canvas.getContext('2d', { 
        willReadFrequently: true,
        alpha: false, // 禁用 alpha 通道以提高性能
        imageSmoothingEnabled: false // 禁用图像平滑，保持像素精度
    });
    
    if (!ctx) throw new Error('画布不可用');
    
    const canvasCtx = ctx as CanvasRenderingContext2D;
    
    // 使用原始尺寸绘制，避免移动端缩放问题
    canvasCtx.drawImage(img, 0, 0, canvas.width, canvas.height);
    
    onProgress('解析中');
    const extractedBytes = extractDataFromCanvas(canvasCtx);

    // Basic validation
    if (extractedBytes.length < 8) {
        throw new Error('图片无效');
    }

    onProgress('解析中');
    
    try {
        const headerLengthView = new DataView(extractedBytes.buffer, 0, 4);
        const headerLength = headerLengthView.getUint32(0, false);
        
        // Validate header length
        if (headerLength <= 0 || headerLength > 10000) {
            throw new Error('图片无效');
        }
        
        if (extractedBytes.length < 4 + headerLength) {
            throw new Error('图片无效');
        }
        
        const headerBytes = extractedBytes.slice(4, 4 + headerLength);
        const headerJson = new TextDecoder().decode(headerBytes);
        
        // Validate JSON
        if (!headerJson || headerJson.trim() === '') {
            throw new Error('图片无效');
        }
        
        let header: StegoHeader;
        try {
            header = JSON.parse(headerJson);
        } catch (parseError) {
            console.error('JSON parse error:', parseError);
            console.error('Header JSON string:', headerJson);
            throw new Error('图片无效');
        }

        if (!header || typeof header !== 'object') {
            throw new Error('图片无效');
        }

        if (header.magic !== MAGIC_NUMBER) {
            throw new Error('不是唱片图片');
        }
        
        if (!header.mimeType || !header.payloadLength || header.payloadLength <= 0) {
            throw new Error('图片无效');
        }
        
        const payloadOffset = 4 + headerLength;
        if (extractedBytes.length < payloadOffset + header.payloadLength) {
            throw new Error('图片无效');
        }
        
        const payloadBytes = extractedBytes.slice(payloadOffset, payloadOffset + header.payloadLength);

        const mime = String(header.mimeType).replace(/\0/g, '').trim();
        const blob = new Blob([payloadBytes], { type: mime });
        const audioUrl = URL.createObjectURL(blob);
        const recordCode = typeof header.recordCode === 'string' ? header.recordCode : undefined;
        return { audioUrl, recordCode };
        
    } catch (error) {
        // Clean up the image URL
        URL.revokeObjectURL(imageUrl);
        
        if (error instanceof Error) {
            throw error;
        } else {
            throw new Error('处理失败');
        }
    }
};

const extractDataFromCanvas = (ctx: CanvasRenderingContext2D): Uint8Array => {
    const { width, height } = ctx.canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const bitMask = (1 << BITS_PER_CHANNEL) - 1;
    
    // Calculate maximum possible bytes that could be embedded
    const maxBytes = Math.floor((width * height * 3 * BITS_PER_CHANNEL) / 8);
    const extractedBytes = new Uint8Array(maxBytes);
    
    let currentByte = 0;
    let bitCount = 0;
    let byteIndex = 0;

    // Extract all available data
    for (let i = 0; i < data.length && byteIndex < maxBytes; i += 4) {
        for (let j = 0; j < 3 && byteIndex < maxBytes; j++) { // R, G, B channels
            const bits = data[i + j] & bitMask;
            currentByte |= (bits << bitCount);
            bitCount += BITS_PER_CHANNEL;

            if (bitCount >= 8) {
                extractedBytes[byteIndex++] = currentByte;
                currentByte = 0;
                bitCount = 0;
            }
        }
    }
    
    // Return only the bytes we actually extracted
    return extractedBytes.slice(0, byteIndex);
};

/**
 * Paints the child's record drawing over the generated vinyl before audio data is embedded.
 */
const addSignatureToVinyl = async (ctx: CanvasRenderingContext2D, signatureDataUrl: string): Promise<void> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            try {
                const { width, height } = ctx.canvas;
                ctx.save();
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
                ctx.drawImage(img, 0, 0, width, height);
                ctx.restore();
                
                resolve();
            } catch (error) {
                reject(error);
            }
        };
        
        img.onerror = () => {
            reject(new Error('签名失败'));
        };
        
        img.src = signatureDataUrl;
    });
};
