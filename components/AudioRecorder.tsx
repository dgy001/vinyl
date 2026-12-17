import React, { useState, useRef, useCallback } from 'react';
import { IconMic, IconStop } from './Icons';

export type AudioRecorderStatus = 'idle' | 'permission' | 'recording' | 'error';

interface AudioRecorderProps {
  onRecordingComplete: (file: File) => void;
  onRecordingStateChange?: (isRecording: boolean) => void;
  onRecorderStatusChange?: (status: AudioRecorderStatus) => void;
}

const getPreferredRecordingOptions = (): MediaRecorderOptions => {
  const options: MediaRecorderOptions = { audioBitsPerSecond: 64000 };
  const preferredTypes = [
    'audio/webm;codecs=opus',
    'audio/mp4',
    'audio/aac',
    'audio/webm',
  ];
  const supportedType = preferredTypes.find(type =>
    typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)
  );
  if (supportedType) options.mimeType = supportedType;
  return options;
};

const extensionFromMimeType = (mimeType: string): string => {
  const subtype = mimeType.split(';')[0]?.split('/')[1] || 'webm';
  if (subtype === 'mpeg') return 'mp3';
  if (subtype === 'mp4') return 'm4a';
  return subtype.replace(/[^a-z0-9]/gi, '') || 'webm';
};

export const AudioRecorder: React.FC<AudioRecorderProps> = ({ onRecordingComplete, onRecordingStateChange, onRecorderStatusChange }) => {
  const [status, setStatus] = useState<AudioRecorderStatus>('idle');
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const updateStatus = useCallback((nextStatus: AudioRecorderStatus) => {
    setStatus(nextStatus);
    onRecorderStatusChange?.(nextStatus);
  }, [onRecorderStatusChange]);

  const handleStartRecording = useCallback(async () => {
    updateStatus('permission');
    
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        mediaRecorderRef.current = new MediaRecorder(stream, getPreferredRecordingOptions());
        audioChunksRef.current = [];

        mediaRecorderRef.current.ondataavailable = event => {
          audioChunksRef.current.push(event.data);
        };

        mediaRecorderRef.current.onstop = () => {
          const mimeType = mediaRecorderRef.current?.mimeType || 'audio/webm';
          const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
          if (!audioBlob.size) {
            updateStatus('error');
            onRecordingStateChange?.(false);
            stream.getTracks().forEach(track => track.stop());
            return;
          }
          const audioFile = new File([audioBlob], `recording.${extensionFromMimeType(mimeType)}`, { type: mimeType });
          onRecordingComplete(audioFile);
          stream.getTracks().forEach(track => track.stop()); // Release microphone
          updateStatus('idle');
          onRecordingStateChange?.(false);
        };
        
        mediaRecorderRef.current.start(250);
        updateStatus('recording');
        onRecordingStateChange?.(true);

      } catch (err) {
        console.error("Error accessing microphone:", err);
        updateStatus('error');
        onRecordingStateChange?.(false);
      }
    } else {
       updateStatus('error');
       onRecordingStateChange?.(false);
    }
  }, [onRecordingComplete, onRecordingStateChange, updateStatus]);

  const handleStopRecording = useCallback(() => {
    if (mediaRecorderRef.current?.state === 'recording') {
      try {
        mediaRecorderRef.current.requestData();
      } catch (err) {
        console.error('Failed to flush recording data', err);
      }
      mediaRecorderRef.current.stop();
    }
  }, []);
  
  return (
    <div className="audio-recorder">
      <button
        onClick={status === 'recording' ? handleStopRecording : handleStartRecording}
        disabled={status === 'permission'}
        aria-label={status === 'recording' ? '停止录音' : '开始录音'}
        className={`vector-button recorder-trigger ${status === 'recording' ? 'vector-red' : status === 'permission' ? 'vector-blue' : 'vector-red'} disabled:cursor-not-allowed`}
      >
        {status === 'recording' ? (
          <IconStop />
        ) : (
          <IconMic />
        )}
      </button>
    </div>
  );
};
