import React from 'react';

export const IconLoader: React.FC = () => (
    <svg className="animate-spin h-5 w-5 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
    </svg>
);

export const IconPhoto: React.FC = () => (
    <svg className="w-10 h-10 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"></path></svg>
);

export const IconWand: React.FC = () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.536l12.232-12.232z"></path></svg>
);

export const IconDownload: React.FC = () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path></svg>
);

export const IconMic: React.FC<{className?: string}> = ({className}) => (
    <svg className={className || "w-5 h-5"} fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>
);

export const IconStop: React.FC<{className?: string}> = ({className}) => (
     <svg className={className || "w-5 h-5"} fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M6 6h12v12H6z"></path></svg>
);

export const IconPerson: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="7" r="4" />
        <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </svg>
);

export const IconCloudUpload: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6.5 18.5h10.8a4.2 4.2 0 0 0 .5-8.37A6.4 6.4 0 0 0 5.4 9.3 4.7 4.7 0 0 0 6.5 18.5Z" />
        <path d="M12 16V8" />
        <path d="M8.8 11.2 12 8l3.2 3.2" />
    </svg>
);

export const IconRecordDisc: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="3" />
        <circle cx="12" cy="12" r="6" opacity="0.35" />
    </svg>
);

export const IconArrowRight: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12h14" />
        <path d="m13 6 6 6-6 6" />
    </svg>
);

export const IconCheck: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m5 12 4 4L19 6" />
    </svg>
);

export const IconAirDrop: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 19v-5" />
        <path d="M8.8 16.2 12 13l3.2 3.2" />
        <path d="M7.2 12.7a6.8 6.8 0 0 1 9.6 0" />
        <path d="M4.4 9.7a10.8 10.8 0 0 1 15.2 0" />
        <path d="M2 6.8a14.4 14.4 0 0 1 20 0" />
    </svg>
);

export const IconPhotoUpload: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-8 h-8"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 15.5 8.4 11a2 2 0 0 1 2.8 0l2 2" />
        <path d="m13 13 1.4-1.4a2 2 0 0 1 2.8 0L20 14.4" />
        <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9" />
        <path d="M8 3v8" />
        <path d="M4.8 6.2 8 3l3.2 3.2" />
    </svg>
);

export const IconCopy: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-5 h-5"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="9" width="10" height="10" rx="2" />
        <path d="M5 15V7a2 2 0 0 1 2-2h8" />
    </svg>
);

export const IconFingerTap: React.FC<{className?: string}> = ({ className }) => (
    <svg className={className || "w-5 h-5"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 11.5V6.8a1.7 1.7 0 0 1 3.4 0v6.7" />
        <path d="M12.4 10.4V8.7a1.55 1.55 0 0 1 3.1 0v5.1" />
        <path d="M15.5 11.2v-.8a1.45 1.45 0 0 1 2.9 0v4.2" />
        <path d="M9 12.3 7.9 11a1.7 1.7 0 0 0-2.6 2.2l4.6 5.4a5 5 0 0 0 3.8 1.8h1.6a4.6 4.6 0 0 0 4.6-4.6v-2.2" />
        <path d="M4.5 5.5 3 4" />
        <path d="M7 3.5V1.8" />
        <path d="M10.1 4.2 11.5 3" />
    </svg>
);
