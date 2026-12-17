
export interface Status {
  state: 'idle' | 'processing' | 'success' | 'error';
  message: string;
}

export type VinylStyleId = 'candy' | 'ribbon' | 'playground';

export interface VinylGenerationResult {
  imageUrl: string;
  recordCode: string;
  styleId: VinylStyleId;
  styleName: string;
}

export interface DecodedAudioResult {
  audioUrl: string;
  recordCode?: string;
}

export interface AudioFeatures {
  duration: number;
  channelData: Float32Array[];
  sampleRate: number;
  spectrogram: Uint8Array[];
  onsets: { time: number; energy: number }[];
}

export interface StegoHeader {
    magic: string;
    mimeType: string;
    payloadLength: number;
    bitsPerChannel: number;
    recordCode?: string;
}
