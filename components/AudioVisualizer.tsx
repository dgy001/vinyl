import React, { useRef, useEffect, useState, useCallback } from 'react';

interface AudioVisualizerProps {
    audioFile: File | null;
    isRecording?: boolean;
    className?: string;
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ 
    audioFile, 
    isRecording = false, 
    className = '' 
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const animationFrameRef = useRef<number>();
    const analyserRef = useRef<AnalyserNode | null>(null);
    const microphoneRef = useRef<MediaStreamAudioSourceNode | null>(null);

    // Real-time recording visualization
    const startRecordingVisualization = useCallback(async () => {
        if (!canvasRef.current) return;
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const audioContext = new AudioContext();
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.8;
            
            const microphone = audioContext.createMediaStreamSource(stream);
            microphone.connect(analyser);
            
            analyserRef.current = analyser;
            microphoneRef.current = microphone;
            
            const canvas = canvasRef.current;
            const ctx = canvas.getContext('2d')!;
            const { width, height } = canvas;
            
            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const timeData = new Uint8Array(analyser.frequencyBinCount);
            
            const draw = () => {
                if (!isRecording) return;
                
                // Clear canvas
                ctx.fillStyle = '#fff7e6';
                ctx.fillRect(0, 0, width, height);
                
                // Get frequency data
                analyser.getByteFrequencyData(dataArray);
                analyser.getByteTimeDomainData(timeData);
                
                // Draw real-time waveform
                ctx.strokeStyle = '#2b8ec6';
                ctx.lineWidth = 2;
                ctx.lineCap = 'round';
                ctx.beginPath();
                
                const sliceWidth = width / timeData.length;
                let x = 0;
                
                for (let i = 0; i < timeData.length; i++) {
                    const v = timeData[i] / 128.0;
                    const y = (v * height) / 2;
                    
                    if (i === 0) {
                        ctx.moveTo(x, y);
                    } else {
                        ctx.lineTo(x, y);
                    }
                    
                    x += sliceWidth;
                }
                
                ctx.lineTo(width, height / 2);
                ctx.stroke();
                
                // Draw frequency bars with vinyl-style colors
                ctx.globalCompositeOperation = 'lighter';
                const barWidth = width / dataArray.length;
                
                for (let i = 0; i < dataArray.length; i++) {
                    const barHeight = (dataArray[i] / 255) * height * 0.4;
                    const freqRatio = i / dataArray.length;
                    
                    let color: string;
                    if (freqRatio < 0.2) {
                        color = 'rgba(231, 111, 94, 0.48)'; // Low frequencies
                    } else if (freqRatio < 0.5) {
                        color = 'rgba(112, 194, 104, 0.48)'; // Mid frequencies
                    } else {
                        color = 'rgba(43, 142, 198, 0.48)'; // High frequencies
                    }
                    
                    const x = i * barWidth;
                    const y = height / 2 - barHeight / 2;
                    
                    ctx.fillStyle = color;
                    ctx.fillRect(x, y, barWidth, barHeight);
                }
                
                ctx.globalCompositeOperation = 'source-over';
                
                // Continue animation
                animationFrameRef.current = requestAnimationFrame(draw);
            };
            
            draw();
            
        } catch (error) {
            console.error('Failed to start recording visualization:', error);
        }
    }, [isRecording]);
    
    // Stop recording visualization
    const stopRecordingVisualization = useCallback(() => {
        if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
        }
        if (microphoneRef.current) {
            microphoneRef.current.mediaStream.getTracks().forEach(track => track.stop());
        }
    }, []);
    
    // Handle recording state changes
    useEffect(() => {
        if (isRecording) {
            startRecordingVisualization();
        } else {
            stopRecordingVisualization();
        }
        
        return () => {
            stopRecordingVisualization();
        };
    }, [isRecording, startRecordingVisualization, stopRecordingVisualization]);
    
    // Handle audio file analysis
    useEffect(() => {
        if (!audioFile || !canvasRef.current || isRecording) return;

        const analyzeAudio = async () => {
            setIsAnalyzing(true);
            const audioContext = new AudioContext();
            const arrayBuffer = await audioFile.arrayBuffer();
            const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
            
            const canvas = canvasRef.current!;
            const ctx = canvas.getContext('2d')!;
            const { width, height } = canvas;

            // Clear canvas and fill with white background
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, width, height);

            // Get audio data
            const channelData = audioBuffer.getChannelData(0); // Use first channel
            const sampleRate = audioBuffer.sampleRate;
            const duration = audioBuffer.duration;
            
            // Calculate samples per pixel
            const samplesPerPixel = Math.ceil(channelData.length / width);
            
            // Draw vinyl record shape with waveform grooves
            const centerX = width / 2;
            const centerY = height / 2;
            const maxRadius = Math.min(width, height) / 2 - 20; // Leave some margin
            const minRadius = maxRadius * 0.15; // Center hole size
            
            // Create circular clipping path for vinyl record
            ctx.save();
            ctx.beginPath();
            ctx.arc(centerX, centerY, maxRadius, 0, 2 * Math.PI);
            ctx.clip();
            
            // Draw multiple concentric waveform circles (vinyl grooves)
            const numGrooves = 20;
            for (let groove = 0; groove < numGrooves; groove++) {
                const radius = minRadius + (maxRadius - minRadius) * (groove / numGrooves);
                const grooveWidth = 2;
                
                ctx.beginPath();
                ctx.strokeStyle = `hsla(${120 + groove * 8}, 70%, 60%, 0.8)`;
                ctx.lineWidth = grooveWidth;
                ctx.lineCap = 'round';
                
                // Create waveform along the circle
                for (let angle = 0; angle < 2 * Math.PI; angle += 0.1) {
                    const sampleIndex = Math.floor((angle / (2 * Math.PI)) * channelData.length);
                    if (sampleIndex < channelData.length) {
                        const amplitude = Math.abs(channelData[sampleIndex]) * 10;
                        const waveRadius = radius + amplitude * Math.sin(angle * 8 + groove * 0.5);
                        
                        const x = centerX + Math.cos(angle) * waveRadius;
                        const y = centerY + Math.sin(angle) * waveRadius;
                        
                        if (angle === 0) {
                            ctx.moveTo(x, y);
                        } else {
                            ctx.lineTo(x, y);
                        }
                    }
                }
                
                ctx.closePath();
                ctx.stroke();
            }
            
            // Draw center hole
            ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
            ctx.beginPath();
            ctx.arc(centerX, centerY, minRadius, 0, 2 * Math.PI);
            ctx.fill();
            
            ctx.restore();
            
            // Add subtle frequency-based glow effect
            ctx.globalCompositeOperation = 'lighter';
            ctx.shadowColor = 'rgba(0, 255, 150, 0.3)';
            ctx.shadowBlur = 15;
            
            // Draw outer glow ring
            ctx.strokeStyle = 'rgba(0, 255, 150, 0.2)';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.arc(centerX, centerY, maxRadius + 10, 0, 2 * Math.PI);
            ctx.stroke();
            
            ctx.globalCompositeOperation = 'source-over';
            ctx.shadowBlur = 0;
            
            setIsAnalyzing(false);
        };

        analyzeAudio();
    }, [audioFile, isRecording]);

    if (!isRecording) {
        return null; // Only show when recording
    }

    return (
        <div className={`relative ${className}`}>
            <canvas
                ref={canvasRef}
                width={400}
                height={120}
                className="h-30 w-full rounded-[24px] border border-[#e4d8bc] bg-[#fff7e6] shadow-inner"
            />
            {isAnalyzing && (
                <div className="absolute inset-0 flex items-center justify-center rounded-[24px] bg-white/70">
                    <div className="flex items-center gap-2" aria-hidden="true">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#2b8ec6]" />
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#70c268] [animation-delay:120ms]" />
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#ffe27a] [animation-delay:240ms]" />
                    </div>
                </div>
            )}
        </div>
    );
};
