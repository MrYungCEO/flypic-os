import type { Metadata } from 'next';
import DesktopDownloadPage from '@/components/download/DesktopDownloadPage';
import { DESKTOP_VERSION } from '@/lib/desktop-downloads';

export const metadata: Metadata = {
  title: 'Download FlyPic Desktop (beta)',
  description: `FlyPic Desktop ${DESKTOP_VERSION} for Windows and Linux — run local AI models like MiniMax H3 Motion Swap on your own GPU, free on your hardware.`,
};

export default function DownloadPage() {
  return <DesktopDownloadPage />;
}
