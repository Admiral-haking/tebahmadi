'use client';

import { IconButton, Tooltip } from '@mui/material';
import { Share2 } from 'lucide-react';
import { toast } from 'sonner';

export default function ProductShareButton({ title }: { title: string }) {
  const share = async () => {
    const url = window.location.href.split(/[?#]/)[0];
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('پیوند محصول کپی شد.');
    } catch {
      toast.error('کپی پیوند ممکن نشد. نشانی را از نوار مرورگر کپی کنید.');
    }
  };

  return (
    <Tooltip title="اشتراک‌گذاری محصول">
      <IconButton aria-label="اشتراک‌گذاری محصول" onClick={() => void share()} sx={{ flexShrink: 0 }}>
        <Share2 size={20} />
      </IconButton>
    </Tooltip>
  );
}
