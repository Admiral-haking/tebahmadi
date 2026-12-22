"use client";

import { useEffect } from "react";
import Link from "next/link";
import CheckCircleOutlineRoundedIcon from "@mui/icons-material/CheckCircleOutlineRounded";
import ErrorOutlineRoundedIcon from "@mui/icons-material/ErrorOutlineRounded";
import HeadsetMicOutlinedIcon from "@mui/icons-material/HeadsetMicOutlined";
import ReceiptLongRoundedIcon from "@mui/icons-material/ReceiptLongRounded";
import ShoppingBagOutlinedIcon from "@mui/icons-material/ShoppingBagOutlined";
import { Box, Button, Divider, Paper, Stack, Typography } from "@mui/material";

import { useCart } from "@/components/cart/useCart";
import { useAuth } from '@/auth/auth-context';

export default function PaymentVerificationView({
  invoiceNumber,
  status,
  failureReason,
  transactionId,
  accountCartBound = false,
}: {
  invoiceNumber?: string;
  status: boolean;
  failureReason?: "unavailable";
  transactionId?: string;
  accountCartBound?: boolean;
}) {
  const { clear } = useCart();
  const { status: authStatus } = useAuth();
  const isUnavailable = !status && failureReason === "unavailable";

  useEffect(() => {
    if (!status || accountCartBound || authStatus !== 'unauthenticated') return;
    const key = invoiceNumber ? `app:paid-cart:${invoiceNumber}` : undefined;
    if (key && sessionStorage.getItem(key)) return;
    window.localStorage.removeItem("offerX");
    clear();
    if (key) sessionStorage.setItem(key, '1');
  }, [status, clear, authStatus, accountCartBound, invoiceNumber]);

  const StatusIcon = status ? CheckCircleOutlineRoundedIcon : ErrorOutlineRoundedIcon;

  return (
    <Box
      component="div"
      dir="rtl"
      sx={{ px: { xs: 2, sm: 3 }, py: { xs: 4, sm: 7 }, minHeight: "min(540px, 65dvh)" }}
    >
      <Paper
        component="section"
        elevation={0}
        aria-labelledby="payment-result-title"
        sx={{
          maxWidth: 720,
          mx: "auto",
          overflow: "hidden",
          border: "1px solid var(--mui-palette-divider)",
          borderRadius: { xs: 3, sm: 4 },
          bgcolor: "background.paper",
          boxShadow: "0 12px 36px -24px rgba(var(--mui-palette-text-primaryChannel) / 0.3)",
        }}
      >
        <Box sx={{ p: { xs: 2.5, sm: 4 }, pb: { xs: 2.5, sm: 3 } }}>
          <Stack direction="row" alignItems="flex-start" spacing={2}>
            <Box
              aria-hidden="true"
              sx={{
                width: { xs: 48, sm: 56 },
                height: { xs: 48, sm: 56 },
                flexShrink: 0,
                display: "grid",
                placeItems: "center",
                borderRadius: 3,
                color: status ? "success.main" : "error.main",
                bgcolor: status
                  ? "rgba(var(--mui-palette-success-mainChannel) / 0.10)"
                  : "rgba(var(--mui-palette-error-mainChannel) / 0.10)",
              }}
            >
              <StatusIcon sx={{ fontSize: { xs: 28, sm: 32 } }} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                id="payment-result-title"
                component="h1"
                sx={{ fontSize: { xs: 23, sm: 30 }, fontWeight: 700, lineHeight: 1.4, color: "text.primary" }}
              >
                {status ? "پرداخت موفق بود" : failureReason === "unavailable" ? "بررسی پرداخت ممکن نشد" : "پرداخت تأیید نشد"}
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mt: 0.75, lineHeight: 1.85 }}>
                {status
                  ? "پرداخت تأیید شد و سفارش شما برای پردازش ثبت شده است."
                  : failureReason === "unavailable"
                    ? "در حال حاضر امکان بررسی وضعیت پرداخت وجود ندارد. وضعیت سفارش را بررسی کنید."
                    : "پرداخت این سفارش تأیید نشده است. برای ادامه، سبد خرید یا وضعیت سفارش را بررسی کنید."}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <Divider />

        <Box sx={{ p: { xs: 2.5, sm: 4 }, pt: { xs: 2.5, sm: 3 } }}>
          {status ? (
            (invoiceNumber || transactionId) && (
              <Stack spacing={1} sx={{ mb: 3 }}>
                {invoiceNumber && (
                  <Typography variant="body2" color="text.secondary">
                    شماره فاکتور <Box component="span" dir="ltr" sx={{ color: "text.primary", fontWeight: 700, mx: 1 }}>{invoiceNumber}</Box>
                  </Typography>
                )}
                {transactionId && (
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                    شناسه پرداخت <Box component="span" dir="ltr" sx={{ color: "text.primary", fontWeight: 700, mx: 1 }}>{transactionId}</Box>
                  </Typography>
                )}
              </Stack>
            )
          ) : (
            <Box
              sx={{
                mb: 3,
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3,
                bgcolor: "rgba(var(--mui-palette-warning-mainChannel) / 0.08)",
                border: "1px solid rgba(var(--mui-palette-warning-mainChannel) / 0.25)",
              }}
            >
              <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 0.5 }}>
                اگر مبلغ از حساب شما کسر شده است
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.9 }}>
                پیش از پرداخت دوباره، وضعیت سفارش و گردش حساب خود را بررسی کنید. برای پیگیری می‌توانید با پشتیبانی تماس بگیرید.
              </Typography>
            </Box>
          )}

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
            <Button
              component={Link}
              href={status || isUnavailable ? "/orders" : "/cart"}
              variant="contained"
              color="primary"
              startIcon={status || isUnavailable ? <ReceiptLongRoundedIcon /> : <ShoppingBagOutlinedIcon />}
              sx={{ minHeight: 48, px: 3, borderRadius: 2.5, flex: { sm: 1 }, fontWeight: 700 }}
            >
              {status || isUnavailable ? "مشاهده سفارش‌ها" : "بازگشت به سبد خرید"}
            </Button>
            {!status && !isUnavailable && (
              <Button
                component={Link}
                href="/orders"
                variant="outlined"
                sx={{ minHeight: 48, px: 3, borderRadius: 2.5, flex: { sm: 1 } }}
              >
                بررسی سفارش‌ها
              </Button>
            )}
          </Stack>

          {!status && (
            <Button
              component={Link}
              href="/page/contact"
              startIcon={<HeadsetMicOutlinedIcon />}
              sx={{ mt: 2, minHeight: 44, px: 1, color: "text.secondary" }}
            >
              ارتباط با پشتیبانی
            </Button>
          )}
        </Box>
      </Paper>
    </Box>
  );
}
