'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { ArrowLeft, Leaf, X } from 'lucide-react';

import { useAuth, useLoginDialog } from '@/auth';
import { TEB_COLORS, TEB_RADII } from '@/theme/tokens';
import {
  isLoginPromptRouteEligible,
  isProductDetailPath,
  remainingLoginPromptDelay,
  shouldShowLoginPrompt,
} from './login-prompt-policy';

const OTHER_DIALOG_RETRY_MS = 400;

export default function OptionalLoginPrompt() {
  const pathname = usePathname() || '/';
  const { status } = useAuth();
  const { openLogin } = useLoginDialog();
  const [open, setOpen] = useState(false);
  const productPathsRef = useRef(new Set<string>());
  const sessionStartedAtRef = useRef<number | null>(null);
  const handledThisVisitRef = useRef(false);
  const loginAfterExitRef = useRef(false);

  const dismiss = useCallback(() => {
    handledThisVisitRef.current = true;
    productPathsRef.current.clear();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (status === 'authenticated') {
      sessionStartedAtRef.current = null;
      productPathsRef.current.clear();
      handledThisVisitRef.current = false;
      setOpen(false);
      return;
    }

    if (status !== 'unauthenticated' || !isLoginPromptRouteEligible(pathname)) {
      setOpen(false);
      return;
    }

    sessionStartedAtRef.current ??= Date.now();
    if (isProductDetailPath(pathname)) {
      productPathsRef.current.add(pathname.replace(/\/$/, ''));
    }

    let cancelled = false;
    let timer = 0;

    const showWhenAvailable = () => {
      if (cancelled || handledThisVisitRef.current) return;

      const elapsedMs = Date.now() - (sessionStartedAtRef.current ?? Date.now());
      const highIntent = shouldShowLoginPrompt(0, [...productPathsRef.current]);
      const remainingDelay = remainingLoginPromptDelay(elapsedMs);
      if (!highIntent && remainingDelay > 0) {
        timer = window.setTimeout(showWhenAvailable, remainingDelay);
        return;
      }

      const anotherDialogIsOpen = Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));
      if (document.visibilityState === 'hidden' || anotherDialogIsOpen) {
        timer = window.setTimeout(showWhenAvailable, OTHER_DIALOG_RETRY_MS);
        return;
      }

      handledThisVisitRef.current = true;
      setOpen(true);
    };

    const highIntent = shouldShowLoginPrompt(0, [...productPathsRef.current]);
    timer = window.setTimeout(showWhenAvailable, highIntent
      ? 0
      : remainingLoginPromptDelay(Date.now() - sessionStartedAtRef.current));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname, status]);

  if (!isLoginPromptRouteEligible(pathname)) return null;

  return (
    <Dialog
      open={open}
      onClose={dismiss}
      aria-labelledby="optional-login-title"
      aria-describedby="optional-login-description"
      maxWidth="xs"
      fullWidth
      scroll="paper"
      slotProps={{
        backdrop: {
          sx: {
            bgcolor: 'rgba(17, 34, 26, 0.30)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
          },
        },
        paper: {
          sx: {
            mx: 1.5,
            maxHeight: 'calc(100dvh - 32px)',
            overflow: 'hidden',
            borderRadius: `${TEB_RADII.lg}px`,
            border: `1px solid ${TEB_COLORS.border}`,
            bgcolor: TEB_COLORS.surface,
            boxShadow: '0 24px 72px rgba(24, 53, 39, 0.24)',
          },
        },
        transition: {
          onExited: () => {
            if (!loginAfterExitRef.current) return;
            loginAfterExitRef.current = false;
            openLogin();
          },
        },
      }}
    >
      <DialogTitle component="div" sx={{ p: { xs: 2.25, sm: 3 }, pb: 1.25 }}>
        <Stack direction="row" alignItems="flex-start" justifyContent="space-between" gap={1.5}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box
              aria-hidden="true"
              sx={{
                width: 44,
                height: 44,
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
                borderRadius: '50%',
                color: TEB_COLORS.primary,
                bgcolor: TEB_COLORS.surfaceSoft,
                border: `1px solid ${TEB_COLORS.border}`,
              }}
            >
              <Leaf size={21} strokeWidth={1.8} />
            </Box>
            <Box>
              <Typography id="optional-login-title" component="h2" fontWeight={800} fontSize="1.1rem">
                پیگیری سفارش‌ها آسان‌تر
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                با حساب کاربری، سفارش‌ها و وضعیت ارسال را دنبال کنید.
              </Typography>
            </Box>
          </Stack>
          <IconButton onClick={dismiss} aria-label="بستن یادآور ورود" sx={{ width: 40, height: 40, mt: -0.5, mr: -0.5 }}>
            <X size={19} />
          </IconButton>
        </Stack>
      </DialogTitle>

      <DialogContent sx={{ px: { xs: 2.25, sm: 3 }, pt: 0.5 }}>
        <Typography id="optional-login-description" variant="body2" color="text.secondary" sx={{ lineHeight: 1.9 }}>
          برای ورود یا ساخت حساب، شمارهٔ همراهتان را وارد کنید. اگر ترجیح می‌دهید، می‌توانید بدون ورود به گشت‌وگذار ادامه دهید.
        </Typography>
      </DialogContent>

      <DialogActions sx={{ p: { xs: 2.25, sm: 3 }, pt: 1.5, display: 'grid', gap: 1 }}>
        <Button
          variant="contained"
          fullWidth
          endIcon={<ArrowLeft size={17} />}
          onClick={() => {
            handledThisVisitRef.current = true;
            productPathsRef.current.clear();
            loginAfterExitRef.current = true;
            setOpen(false);
          }}
          sx={{ minHeight: 48, borderRadius: `${TEB_RADII.pill}px`, fontWeight: 800, bgcolor: TEB_COLORS.primary, '&:hover': { bgcolor: TEB_COLORS.primaryDark } }}
        >
          ورود / ثبت‌نام
        </Button>
        <Button
          variant="text"
          fullWidth
          onClick={dismiss}
          sx={{ minHeight: 44, borderRadius: `${TEB_RADII.pill}px`, color: TEB_COLORS.textSecondary, fontWeight: 700 }}
        >
          فعلاً نه، ادامه بدون ورود
        </Button>
      </DialogActions>
    </Dialog>
  );
}
