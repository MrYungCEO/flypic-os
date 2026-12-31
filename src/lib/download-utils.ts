/**
 * Download Utility for FlyPic
 * 
 * Centralized download handling with proper:
 * - CORS configuration
 * - MIME type detection
 * - Correct file extensions
 * - Video vs Image handling
 * - Fallback mechanisms
 */

export interface DownloadOptions {
  url: string;
  filename?: string;
  mimeType?: string;
  fallbackExtension?: string;
}

export interface DownloadResult {
  success: boolean;
  error?: string;
  filename?: string;
  mimeType?: string;
}

// Map MIME types to file extensions
const MIME_TYPE_MAP: Record<string, string> = {
  // Images
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/avif': 'avif',
  // Videos
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv',
  'video/mpeg': 'mpeg',
  // Other
  'application/octet-stream': 'bin',
};

// Extract extension from URL
function getExtensionFromUrl(url: string): string | null {
  try {
    const urlPath = new URL(url).pathname;
    const ext = urlPath.split('.').pop()?.toLowerCase();
    if (ext && ext.length > 0 && ext.length < 10) {
      // Validate it's a reasonable extension
      const validExts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'tiff', 'avif',
                        'mp4', 'webm', 'ogv', 'ogg', 'mov', 'avi', 'mkv', 'mpeg', 'm4v'];
      if (validExts.includes(ext)) {
        return ext;
      }
    }
  } catch {
    // Invalid URL, try regex extraction
    const match = url.match(/\.(png|jpg|jpeg|webp|gif|svg|bmp|tiff|avif|mp4|webm|ogv|ogg|mov|avi|mkv|mpeg|m4v)(?:\?|#|$)/i);
    if (match) {
      return match[1].toLowerCase();
    }
  }
  return null;
}

// Determine if content type is video
export function isVideoContent(url: string, mimeType?: string): boolean {
  if (mimeType) {
    return mimeType.startsWith('video/');
  }
  const ext = getExtensionFromUrl(url);
  if (ext) {
    return ['mp4', 'webm', 'ogv', 'ogg', 'mov', 'avi', 'mkv', 'mpeg', 'm4v'].includes(ext);
  }
  // Check URL patterns
  return url.includes('video') || url.includes('mp4') || url.includes('.mp4');
}

// Get extension from MIME type
function getExtensionFromMime(mimeType: string): string | null {
  const normalized = mimeType.split(';')[0].trim().toLowerCase();
  return MIME_TYPE_MAP[normalized] || null;
}

// Sanitize filename
function sanitizeFilename(name: string): string {
  // Remove unsafe characters but keep some common ones
  return name
    .replace(/[<>\:"\|\?\*]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 100); // Limit length
}

// Generate filename with proper extension
function generateFilename(
  url: string, 
  blob: Blob | null, 
  providedName?: string, 
  defaultExt: string = 'png'
): string {
  // Get extension from various sources in order of preference:
  // 1. Provided filename extension
  // 2. Blob MIME type
  // 3. URL extension
  // 4. Default
  
  let extension: string | null = null;
  let baseName: string | null = null;
  
  if (providedName) {
    // Check if provided name has extension
    const lastDot = providedName.lastIndexOf('.');
    if (lastDot > 0) {
      extension = providedName.slice(lastDot + 1).toLowerCase();
      baseName = sanitizeFilename(providedName.slice(0, lastDot));
    } else {
      baseName = sanitizeFilename(providedName);
    }
  }
  
  // If no extension from filename, try blob MIME type
  if (!extension && blob?.type) {
    extension = getExtensionFromMime(blob.type);
  }
  
  // If still no extension, try URL
  if (!extension) {
    extension = getExtensionFromUrl(url);
  }
  
  // Final fallback
  if (!extension) {
    extension = defaultExt;
  }
  
  // Generate base name if not provided
  if (!baseName) {
    try {
      const urlObj = new URL(url);
      const pathParts = urlObj.pathname.split('/');
      const lastPart = pathParts[pathParts.length - 1];
      if (lastPart && lastPart.includes('.')) {
        baseName = sanitizeFilename(lastPart.split('.')[0]);
      }
    } catch {
      // Ignore URL parsing errors
    }
  }
  
  // Ultimate fallback for base name
  if (!baseName) {
    baseName = `flypic-${Date.now()}`;
  }
  
  // Ensure base name isn't empty
  if (!baseName) {
    baseName = 'download';
  }
  
  return `${baseName}.${extension}`;
}

/**
 * Download a file from URL with proper handling
 * 
 * @param options Download options
 * @returns Promise resolving to download result
 */
export async function downloadFile(options: DownloadOptions): Promise<DownloadResult> {
  const { url, filename, mimeType, fallbackExtension = 'png' } = options;
  
  if (!url) {
    return { success: false, error: 'No URL provided' };
  }
  
  try {
    // Fetch with CORS and proper headers
    const response = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      headers: {
        'Accept': 'image/*,video/*,*/*',
      },
    });
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    // Get the blob - this preserves the original quality
    const blob = await response.blob();
    
    // Get actual MIME type from response or blob
    const contentType = response.headers.get('Content-Type') || blob.type;
    
    // Generate proper filename
    const finalFilename = generateFilename(
      url, 
      { type: contentType }, 
      filename,
      isVideoContent(url, contentType) ? (fallbackExtension === 'png' ? 'mp4' : fallbackExtension) : fallbackExtension
    );
    
    // Create blob URL
    const blobUrl = URL.createObjectURL(blob);
    
    // Create and trigger download
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = finalFilename;
    link.style.display = 'none';
    
    document.body.appendChild(link);
    link.click();
    
    // Cleanup
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    }, 100);
    
    return {
      success: true,
      filename: finalFilename,
      mimeType: contentType || undefined,
    };
    
  } catch (error) {
    console.error('Download failed:', error);
    
    // Fallback: Try direct download
    try {
      const fallbackFilename = filename || `flypic-${Date.now()}.${fallbackExtension}`;
      const link = document.createElement('a');
      link.href = url;
      link.download = fallbackFilename;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      return {
        success: true,
        filename: fallbackFilename,
        error: 'Used fallback download method',
      };
    } catch (fallbackError) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Download failed',
      };
    }
  }
}

/**
 * Download an image with proper quality preservation
 */
export async function downloadImage(url: string, filename?: string): Promise<DownloadResult> {
  return downloadFile({
    url,
    filename,
    fallbackExtension: 'png',
  });
}

/**
 * Download a video with proper quality preservation
 */
export async function downloadVideo(url: string, filename?: string): Promise<DownloadResult> {
  return downloadFile({
    url,
    filename,
    fallbackExtension: 'mp4',
  });
}

/**
 * Batch download multiple files with rate limiting
 */
export async function batchDownload(
  items: { url: string; filename?: string }[],
  onProgress?: (completed: number, total: number) => void
): Promise<DownloadResult[]> {
  const results: DownloadResult[] = [];
  
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const result = await downloadFile({
      url: item.url,
      filename: item.filename,
    });
    
    results.push(result);
    onProgress?.(i + 1, items.length);
    
    // Small delay to not overwhelm the browser
    if (i < items.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  
  return results;
}

// Convenience hook for React components
export function useDownload() {
  const download = async (url: string, filename?: string, isVideo = false): Promise<DownloadResult> => {
    if (isVideo) {
      return downloadVideo(url, filename);
    }
    return downloadImage(url, filename);
  };
  
  return {
    download,
    downloadImage,
    downloadVideo,
    batchDownload,
    isVideoContent,
  };
}
