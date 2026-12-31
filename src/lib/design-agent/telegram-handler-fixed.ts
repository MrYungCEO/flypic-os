/**
 * Send a photo via Telegram - FIXED VERSION
 * Primary: Send image URL directly (works for publicly hosted images)
 * Fallback: Download and upload via multipart if URL fails
 */
export async function sendTelegramPhoto(chatId: string, photoUrl: string, caption?: string): Promise<void> {
  const token = process.env.TELEGRAM_DESIGN_BOT_TOKEN;
  if (!token) {
    console.error('TELEGRAM_DESIGN_BOT_TOKEN not configured');
    return;
  }
  
  console.log(`[Telegram] Attempting to send photo to ${chatId}:`, photoUrl);
  
  // PRIMARY: Try sending URL directly first (most reliable for public images)
  try {
    const response = await fetch(`${TELEGRAM_API}${token}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        chat_id: chatId, 
        photo: photoUrl,
        caption: caption?.slice(0, 1024),
      }),
    });
    
    if (response.ok) {
      console.log('[Telegram] Photo sent successfully via URL');
      return;
    }
    
    const errorText = await response.text();
    console.log('[Telegram] URL send failed, will try upload:', errorText);
  } catch (urlError) {
    console.log('[Telegram] URL send error:', urlError);
  }
  
  // FALLBACK: Download and upload the image
  try {
    console.log('[Telegram] Downloading image for upload...');
    const downloaded = await downloadImageForTelegram(photoUrl);
    const imageBuffer = downloaded;
    const mimeType = (downloaded as any).mimetype || 'image/jpeg';
    
    // Build multipart form data
    const boundary = `----TelegramUpload${Date.now()}`;
    const chunks: Buffer[] = [];
    
    if (caption) {
      chunks.push(Buffer.from(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="caption"\r\n\r\n` +
        `${caption.slice(0, 1024)}\r\n`
      ));
    }
    
    chunks.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="chat_id"\r\n\r\n` +
      `${chatId}\r\n`
    ));
    
    const filename = `image.${mimeType.split('/')[1] || 'jpg'}`;
    chunks.push(Buffer.from(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="photo"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`
    ));
    chunks.push(imageBuffer);
    chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
    
    const response = await fetch(`${TELEGRAM_API}${token}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: Buffer.concat(chunks),
    });
    
    if (response.ok) {
      console.log('[Telegram] Photo sent successfully via upload');
    } else {
      const error = await response.text();
      console.error('[Telegram] Upload failed:', error);
      await sendTelegramMessage(chatId, `Couldn't send image. View it here: ${photoUrl}`);
    }
  } catch (uploadError) {
    console.error('[Telegram] Upload error:', uploadError);
    await sendTelegramMessage(chatId, `Couldn't send image. View it here: ${photoUrl}`);
  }
}
