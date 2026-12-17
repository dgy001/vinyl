
import React, { useEffect, useRef, useState } from 'react';

interface AudioPlayerProps {
  src: string;
  title: string;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onDurationChange?: (duration: number | null) => void;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({ src, title, onPlayStateChange, onDurationChange }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const handlePlay = () => {
      setIsPlaying(true);
      onPlayStateChange?.(true);
    };
    const handlePause = () => {
      setIsPlaying(false);
      onPlayStateChange?.(false);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      onPlayStateChange?.(false);
    };
    const handleMetadata = () => {
      onDurationChange?.(Number.isFinite(el.duration) ? el.duration : null);
    };

    el.addEventListener('play', handlePlay);
    el.addEventListener('pause', handlePause);
    el.addEventListener('ended', handleEnded);
    el.addEventListener('loadedmetadata', handleMetadata);
    el.addEventListener('durationchange', handleMetadata);
    handleMetadata();

    return () => {
      el.removeEventListener('play', handlePlay);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('ended', handleEnded);
      el.removeEventListener('loadedmetadata', handleMetadata);
      el.removeEventListener('durationchange', handleMetadata);
    };
  }, [onDurationChange, onPlayStateChange, src]);

  const togglePlayback = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(err => console.error('Audio play failed', err));
    } else {
      el.pause();
    }
  };

  return (
    <div className="mini-player">
      <audio src={src} ref={audioRef} preload="metadata" aria-label={title} />
      <button
        onClick={togglePlayback}
        className={`vector-button ${isPlaying ? 'vector-green' : 'vector-yellow'}`}
        aria-label={isPlaying ? '暂停' : '播放'}
      >
        {isPlaying ? (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
      <div className="mini-bars" aria-hidden="true">
        {[0.45, 0.78, 0.55, 1, 0.62].map((height, index) => (
          <span
            key={index}
            className={isPlaying ? 'is-bouncing' : ''}
            style={{
              height: `${height * (isPlaying ? 27 : 11)}px`,
              background: isPlaying ? '#65bf66' : '#d9c59e',
              animationDelay: `${index * 80}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
};
