
import React, { useState, useCallback } from 'react';

interface FileUploaderProps {
  onFileUpload: (file: File) => void;
  accept: string;
  icon: React.ReactNode;
  text?: string;
}

export const FileUploader: React.FC<FileUploaderProps> = ({ onFileUpload, accept, icon, text }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragEnter = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFileUpload(e.dataTransfer.files[0]);
    }
  }, [onFileUpload]);
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
        const file = e.target.files[0];
        
        // 对于图片文件，确保不进行压缩
        if (file.type.startsWith('image/')) {
            // 移动端可能会自动压缩图片，这里确保使用原始文件
            onFileUpload(file);
        } else {
            onFileUpload(file);
        }
    }
  };

  return (
    <label
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={`upload-tile ${isDragging ? 'is-dragging' : ''}`}
    >
      <input
        type="file"
        accept={accept}
        onChange={handleFileChange}
        aria-label={text || '上传'}
      />
      <div className="upload-sheet" aria-hidden="true">
        {icon}
        <svg className="upload-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5" />
            <path d="M6.5 10.5 12 5l5.5 5.5" />
        </svg>
        <span className="upload-slot" />
      </div>
      {text && <span className="upload-caption">{text}</span>}
    </label>
  );
};
