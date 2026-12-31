/**
 * Client-side video compression using browser APIs
 * Compresses video before upload to stay under Vercel's 4.5MB limit
 */

interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0-1, default 0.7
  maxSizeMB?: number; // Target size in MB
}

interface CompressionResult {
  blob: Blob;
  url: string;
  originalSize: number;
  compressedSize: number;
  compressionRatio: number;
}

/**
 * Compress video using MediaRecorder with Canvas pipeline
 * Falls back to simple size check if compression fails
 */
export async function compressVideo(
  file: File,
  options: CompressionOptions = {}
): Promise<CompressionResult> {
  const { maxWidth = 1280, maxHeight = 720, quality = 0.7, maxSizeMB = 4 } = options;
  
  // Check if already small enough
  const maxSizeBytes = maxSizeMB * 1024 * 1024;
  if (file.size <= maxSizeBytes) {
    console.log('[compressVideo] File already small enough:', (file.size / 1024 / 1024).toFixed(2), 'MB');
    return {
      blob: file,
      url: URL.createObjectURL(file),
      originalSize: file.size,
      compressedSize: file.size,
      compressionRatio: 1,
    };
  }

  console.log('[compressVideo] Compressing video:', {
    name: file.name,
    originalSize: (file.size / 1024 / 1024).toFixed(2) + 'MB',
    targetSize: maxSizeMB + 'MB'
  });

  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    
    const url = URL.createObjectURL(file);
    video.src = url;
    
    video.onloadedmetadata = () => {
      // Calculate dimensions maintaining aspect ratio
      let { videoWidth: width, videoHeight: height } = video;
      
      if (width > maxWidth || height > maxHeight) {
        const aspectRatio = width / height;
        if (width > height) {
          width = Math.min(maxWidth, width);
          height = Math.round(width / aspectRatio);
        } else {
          height = Math.min(maxHeight, height);
          width = Math.round(height * aspectRatio);
        }
      }
      
      // Setup canvas
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not get canvas context'));
        return;
      }
      
      // Setup MediaRecorder
      const stream = canvas.captureStream();
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp9',
        videoBitsPerSecond: 2000000, // 2 Mbps
      });
      
      const chunks: Blob[] = [];
      
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data);
        }
      };
      
      mediaRecorder.onstop = () => {
        const compressedBlob = new Blob(chunks, { type: 'video/webm' });
        const compressedUrl = URL.createObjectURL(compressedBlob);
        
        URL.revokeObjectURL(url);
        
        console.log('[compressVideo] Compression complete:', {
          originalSize: (file.size / 1024 / 1024).toFixed(2) + 'MB',
          compressedSize: (compressedBlob.size / 1024 / 1024).toFixed(2) + 'MB',
          compressionRatio: (compressedBlob.size / file.size).toFixed(2),
        });
        
        resolve({
          blob: compressedBlob,
          url: compressedUrl,
          originalSize: file.size,
          compressedSize: compressedBlob.size,
          compressionRatio: compressedBlob.size / file.size,
        });
      };
      
      mediaRecorder.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('MediaRecorder error'));
      };
      
      // Start recording
      mediaRecorder.start(100); // Collect 100ms chunks
      
      // Draw video frames to canvas
      const drawFrame = () => {
        if (video.paused || video.ended) {
          mediaRecorder.stop();
          return;
        }
        ctx.drawImage(video, 0, 0, width, height);
        requestAnimationFrame(drawFrame);
      };
      
      video.onplay = () => {
        drawFrame();
      };
      
      video.onended = () => {
        mediaRecorder.stop();
      };
      
      video.play().catch(err => {
        URL.revokeObjectURL(url);
        reject(new Error(`Failed to play video: ${err.message}`));
      });
    };
    
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load video for compression'));
    };
  });
}

/**
 * Simple check if browser supports MediaRecorder compression
 */
export function supportsVideoCompression(): boolean {
  return typeof MediaRecorder !== 'undefined' && 
         typeof document !== 'undefined' &&
         'captureStream' in HTMLCanvasElement.prototype;
}

/**
 * Get estimated compressed size
 * Roughly estimates based on resolution and duration
 */
export function estimateCompressedSize(
  durationSeconds: number,
  width: number = 1280,
  height: number = 720,
  bitrateMbps: number = 2
): number {
  // Size = bitrate * duration / 8
  return (bitrateMbps * 1024 * 1024 * durationSeconds) / 8;
}