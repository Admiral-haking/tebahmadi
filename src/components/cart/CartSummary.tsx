'use client';

import { ReactNode, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Box, Button, Chip, CircularProgress, Divider, Stack, Typography } from '@mui/material';

import {
  priceCartAction,
  checkoutAndPayAction,
  checkSnappPayEligibilityAction,
  getAvailablePaymentGatewaysAction,
  type PriceCartResult,
  type SnappPayEligibilityResult,
} from '@/app/(public)/cart/actions';
import { useTransportOptions } from './useTransportOptions';

import {useAuth} from '@/auth/auth-context';
import { useCart } from './useCart';
import {
  CHECKOUT_ATTEMPT_STORAGE_KEY,
  CHECKOUT_GATEWAY_STORAGE_KEY,
  getOrCreateCheckoutAttemptKey,
} from './checkout-session';

import type { PaymentGateway } from '@/payments/paymentTypes';

const formatToman = (value: number) =>
  `${new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 }).format(Math.max(0, Math.floor(value)))} تومان`;


const computeLocalEstimate = (lines: ReturnType<typeof useCart>['lines']) => {
  return lines.reduce(
    (acc, line) => {
      const quantity =
        line.priceModel === 'per_unit'
          ? Math.max(0, line.requestedQty ?? 0)
          : Math.max(0, Math.floor(line.qty ?? 0));
      const base = (line.unitPriceBase ?? 0) * quantity;
      const discount = (line.variantOfferAmount ?? 0) * quantity;
      acc.subtotal += base - discount;
      acc.discount += discount;
      return acc;
    },
    { subtotal: 0, discount: 0 },
  );
};

const cloneState = <T,>(value: T): T => {
  const structured = (globalThis as unknown as { structuredClone?: <V>(value: V) => V }).structuredClone;
  if (typeof structured === 'function') {
    return structured(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
};

export default function CartSummary({
  show,
  action,
  beforeCheckout,
}: {
  show: boolean;
  action?: ReactNode;
  beforeCheckout?: () => boolean;
}) {
  const { lines, state } = useCart();
  const {user}=useAuth()
  const [campaignSelected,selectCampaign]=useState<string[]>([])
  const [refresh,requote]=useState(0)
  useEffect(()=>{selectCampaign([])},[user?.id])

  useTransportOptions();

  const initialEstimate = useMemo(() => computeLocalEstimate(lines), [lines]);
  const [pricingResult, setPricingResult] = useState<PriceCartResult>({ status: 'empty', estimate: initialEstimate });
  const [pricingMessage, setPricingMessage] = useState<string | null>(null);
  const [isPricingPending, startPricingTransition] = useTransition();
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isCheckoutPending, startCheckoutTransition] = useTransition();
  const [isRedirectPending, setIsRedirectPending] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState<PaymentGateway | null>(null);
  const [availableGateways, setAvailableGateways] = useState<PaymentGateway[]>([]);
  const [paymentGatewaysLoading, setPaymentGatewaysLoading] = useState(true);
  const redirectTimerRef = useRef<number | null>(null);
  const gatewayRestoredRef = useRef(false);
  const gatewayPersistenceInitializedRef = useRef(false);

  const [snappPayEligibility, setSnappPayEligibility] = useState<SnappPayEligibilityResult | null>(null);

  useEffect(() => {
    if (gatewayRestoredRef.current || typeof window === 'undefined') return;
    gatewayRestoredRef.current = true;
    const storedGateway = window.sessionStorage.getItem(CHECKOUT_GATEWAY_STORAGE_KEY);
    if (storedGateway) {
      setSelectedGateway(storedGateway as PaymentGateway);
    }
  }, []);

  useEffect(() => {
    if (!gatewayRestoredRef.current || typeof window === 'undefined') return;
    if (!gatewayPersistenceInitializedRef.current) {
      gatewayPersistenceInitializedRef.current = true;
      return;
    }
    if (selectedGateway) {
      window.sessionStorage.setItem(CHECKOUT_GATEWAY_STORAGE_KEY, selectedGateway);
    } else {
      window.sessionStorage.removeItem(CHECKOUT_GATEWAY_STORAGE_KEY);
    }
  }, [selectedGateway]);

  useEffect(() => {
    let cancelled = false;
    getAvailablePaymentGatewaysAction()
      .then((gateways) => {
        if (!cancelled) setAvailableGateways(gateways);
      })
      .catch((error) => {
        console.error('Payment gateway list failed', error);
        if (!cancelled) setAvailableGateways([]);
      })
      .finally(() => {
        if (!cancelled) setPaymentGatewaysLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let stale=false
    setPricingResult({status:'incomplete', estimate: computeLocalEstimate(lines) });

    const snapshot = cloneState({
      ...state,
      campaignSelected,lines,
    });

    const timer = setTimeout(() => {
      startPricingTransition(() => {
        priceCartAction(snapshot)
          .then((result) => {
            if(stale)return;
            setPricingResult(result);
            if (result.status === 'error' || result.status === 'incomplete') {
              setPricingMessage(result.message ?? null);
            } else {
              setPricingMessage(null);
            }
          })
          .catch((error) => {
            if(stale)return;
            console.error('priceCartAction failed', error);
            setPricingResult({
              status: 'error',
              estimate: computeLocalEstimate(lines),
              message: 'خطا در محاسبه مبلغ سفارش',
            });
            setPricingMessage('خطا در محاسبه مبلغ سفارش');
          });
      });
    }, 400);

    return () => {stale=true;clearTimeout(timer)};
  }, [lines, state,campaignSelected,user?.id,selectedGateway,refresh]);
  const promotion=pricingResult.status==="success"?pricingResult.campaign:null
  useEffect(()=>{
    if(!promotion)return
    const ms=Date.parse(promotion.summary.end)-Date.now()
    const timer=setTimeout(()=>requote(n=>n+1),Math.max(1000,Math.min(ms,60000)))
    return ()=>clearTimeout(timer)
  },[promotion])

  const grandTotal = useMemo(() => {
    if (pricingResult.status === 'success') {
      return pricingResult.totals.grandTotal;
    }
    return null;
  }, [pricingResult]);

  useEffect(() => {
    if (grandTotal === null || grandTotal <= 0) {
      setSnappPayEligibility(null);
      return;
    }

    let cancelled = false;

    checkSnappPayEligibilityAction(grandTotal)
      .then((result) => {
        if (!cancelled) {
          setSnappPayEligibility(result);
        }
      })
      .catch((error) => {
        console.error('SnappPay eligibility check failed', error);
        if (!cancelled) {
          setSnappPayEligibility({ enabled: false, reason: 'eligibility_failed' });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [grandTotal]);

  const totals = useMemo(() => {
    const estimate = pricingResult.estimate ?? computeLocalEstimate(lines);
    if (pricingResult.status === 'success') {
      return {
        subtotal: pricingResult.totals.subtotal,
        discountTotal: pricingResult.totals.discountTotal,
        shippingTotal: pricingResult.totals.shippingTotal,
        grandTotal: pricingResult.totals.grandTotal,
      };
    }
    return {
      subtotal: estimate.subtotal,
      discountTotal: estimate.discount,
      shippingTotal: 0,
      grandTotal: estimate.subtotal,
    };
  }, [pricingResult, lines]);

  const handleCheckout = (gateway: PaymentGateway) => {
    if (beforeCheckout && !beforeCheckout()) return;
    setCheckoutError(null);
    setIsRedirectPending(false);
    if (redirectTimerRef.current !== null) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    const snapshot = cloneState({
      ...state,
      campaignSelected,lines,
    });
    const checkoutAttemptKey = getOrCreateCheckoutAttemptKey(
      typeof window === 'undefined' ? null : window.localStorage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY),
    );
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CHECKOUT_ATTEMPT_STORAGE_KEY, checkoutAttemptKey);
    }

    startCheckoutTransition(() => {
      checkoutAndPayAction({...snapshot,campaignToken:promotion?.summary.token}, gateway, checkoutAttemptKey)
        .then((result) => {
          if (result.ok) {
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
            }
            if (result.redirectDelayMs && result.redirectDelayMs > 0) {
              setIsRedirectPending(true);
              redirectTimerRef.current = window.setTimeout(() => {
                window.location.href = result.redirectTo;
              }, result.redirectDelayMs);
              return;
            }

            window.location.href = result.redirectTo;
          } else {
            if (typeof window !== 'undefined') {
              window.localStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
            }
            if(promotion)requote(n=>n+1);
            setCheckoutError(result.error);
          }
        })
        .catch((error) => {
          console.error('checkoutAndPayAction failed', error);
          if (typeof window !== 'undefined') {
            window.localStorage.removeItem(CHECKOUT_ATTEMPT_STORAGE_KEY);
          }
          setCheckoutError('خطا در اتصال به درگاه پرداخت');
        });
    });
  };

  const hasLines = lines.length > 0;
  const pricingReady = pricingResult.status === 'success';
  const checkoutDisabled =
    !hasLines ||
    !pricingReady ||
    campaignSelected.some(id=>!promotion?.summary.effects.some(e=>e.id===id)) ||
    !selectedGateway ||
    paymentGatewaysLoading ||
    isCheckoutPending ||
    isRedirectPending;
  const shippingInfo = pricingReady ? pricingResult.shipping : null;

  type PaymentOption = {
    value: PaymentGateway;
    title: string;
    subtitle: string;
    badge?: string;
    icon: ReactNode;
    accent: string;
    accentCh: string;
    disabled?: boolean;
  };

  const basePaymentOptions: PaymentOption[] = [
      {
        value: 'zibal',
        title: 'زیبال',
        subtitle: 'پرداخت آنلاین فوری با کارت بانکی',
        badge: 'نقدی',
        icon: (
          <Box
            component="span"
            aria-label="Zibal"
            sx={{
              width: 44,
              height: 44,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              bgcolor: 'var(--mui-palette-success-main)',
              color: 'common.white',
              fontWeight: 900,
              fontSize: 16,
            }}
          >
            زی
          </Box>
        ),
        accent: 'var(--mui-palette-warning-main)',
        accentCh: 'var(--mui-palette-warning-mainChannel)',
      },
      {
        value: 'torob',
        title: 'ترب‌پی',
        subtitle: 'پرداخت از طریق اعتبار و سرویس ترب',
        badge: 'اعتباری',
        icon: (
          <Box
            component="img"
            src="/payment-logos/torob.jpeg"
            alt="Torob"
            sx={{
              width: 44,
              height: 44,
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ),
        accent: 'var(--mui-palette-error-main)',
        accentCh: 'var(--mui-palette-error-mainChannel)',
      },
      {
        value: 'digipay',
        title: 'دیجی‌پی',
        subtitle: 'پرداخت آنلاین از طریق درگاه دیجی‌پی',
        badge: 'آنلاین',
        icon: (
          <Box
            component="img"
            src="/payment-logos/dg.png"
            alt="Digipay"
            sx={{
              width: 44,
              height: 44,
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ),
        accent: 'var(--mui-palette-primary-main)',
        accentCh: 'var(--mui-palette-primary-mainChannel)',
      },
      {
        value: 'azkivam',
        title: 'ازکی‌وام',
        subtitle: 'خرید اعتباری و پرداخت قسطی',
        badge: 'اقساطی',
        icon: (
          <Box
            component="img"
            src="/payment-logos/azkivam-logo.webp"
            alt="Azkivam"
            sx={{
              width: 44,
              height: 44,
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ),
        accent: 'var(--mui-palette-secondary-main)',
        accentCh: 'var(--mui-palette-secondary-mainChannel)',
      },
    ];
  const paymentOptions: PaymentOption[] = basePaymentOptions.filter((option) =>
    availableGateways.includes(option.value),
  );

  const snappPayEnabled = snappPayEligibility?.enabled === true;
  if (snappPayEnabled && availableGateways.includes('snapppay')) {
    const installmentAmount = formatToman((grandTotal ?? 0) / 4);
    // Two-line label driven entirely by the eligibility response's
    // title_message / description (SnappPay certification requirement); fall back
    // to sensible defaults only if the response omits them.
    const eligible = snappPayEligibility as { enabled: true; title?: string; description?: string };
    const snappTitle = eligible.title?.trim() || 'خرید اقساطی با اسنپ‌پی';
    const snappSubtitle = eligible.description?.trim() || `۴ قسط به مبلغ ${installmentAmount}`;
    paymentOptions.splice(1, 0, {
      value: 'snapppay',
      title: snappTitle,
      subtitle: snappSubtitle,
      badge: 'اقساطی',
      icon: (
        <Box
          component="img"
          src="/payment-logos/snapppay.svg"
          alt="SnappPay"
          sx={{
            width: 44,
            height: 44,
            objectFit: 'contain',
            display: 'block',
          }}
        />
      ),
      accent: 'var(--mui-palette-success-main)',
      accentCh: 'var(--mui-palette-success-mainChannel)',
    });
  }

  if (availableGateways.includes('bajetpay')) {
    paymentOptions.push({
      value: 'bajetpay',
      title: 'باجت‌پی',
      subtitle: 'پرداخت آنلاین از طریق باجت‌پی',
      badge: 'آنلاین',
      icon: (
        <Typography component="span" fontWeight={900} color="inherit" sx={{ fontSize: 15 }}>
          BP
        </Typography>
      ),
      accent: 'var(--mui-palette-info-main)',
      accentCh: 'var(--mui-palette-info-mainChannel)',
    });
  }

  useEffect(() => {
    if (!paymentOptions.some((option) => option.value === selectedGateway)) {
      setSelectedGateway(paymentOptions[0]?.value ?? null);
    }
  }, [availableGateways, snappPayEnabled, selectedGateway]);

  const shippingDisplay = pricingReady
    ? formatToman(shippingInfo?.chargedPrice ?? totals.shippingTotal)
    : 'پس از انتخاب روش';

  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h6" gutterBottom fontWeight={600}>
        جمع سفارش
      </Typography>

      <Stack spacing={1.5}>
        {promotion&&<Box dir="rtl" sx={{border:"1px solid",borderColor:"divider",borderRadius:3,p:2}}>
          <Typography fontWeight={700}>{promotion.summary.title}</Typography>
          {promotion.options.map(option=><Box key={option.id} sx={{my:1}}>
          <label><input type="checkbox" disabled={!campaignSelected.includes(option.id)&&option.reason==="موجودی کافی نیست"} checked={campaignSelected.includes(option.id)} onChange={event=>{
           const checked=event.target.checked
           const conflicts=promotion.options.filter(o=>campaignSelected.includes(o.id)&&(option.excludes.includes(o.id)||o.excludes.includes(option.id)||(o.group===option.group&&option.limit===1)))
           if(checked&&conflicts.length&&!window.confirm('با این انتخاب، این موارد حذف می‌شوند: '+conflicts.map(o=>o.title).join('، ')))return
           selectCampaign(prev=>checked?[...prev.filter(id=>!conflicts.some(o=>o.id===id)),option.id]:prev.filter(id=>id!==option.id))
          }}/>{option.title}</label><Typography variant="body2">{[option.gift && "یک واحد "+option.gift,option.description,option.reason].filter(Boolean).join(" · ")}</Typography></Box>)}
          {promotion.summary.gifts.map(g=><Line key={g.rule} label={"هدیه · "+g.title+" · "+g.sku} value="رایگان"/>)}
          {promotion.summary.effects.filter(e=>e.action!=="gift").map(e=><Line key={e.id} label={e.title} value={e.amount?formatToman(e.amount):'✓'}/>)}
          {!!promotion.summary.productSavings&&<Line label="صرفه‌جویی کالا" value={formatToman(promotion.summary.productSavings)}/>}
          {!!promotion.summary.shippingSavings&&<Line label="کاهش هزینه ارسال" value={formatToman(promotion.summary.shippingSavings)}/>}
          <Typography variant="caption">تا {new Date(promotion.summary.end).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</Typography>
        </Box>}
        {!!campaignSelected.length&&<Button onClick={()=>selectCampaign([])}>لغو انتخاب‌های جشنواره</Button>}
        <Line label="جمع جزء" value={formatToman(pricingReady?totals.subtotal:totals.subtotal+totals.discountTotal)} />
        <Line
          label="تخفیف"
          value={totals.discountTotal > 0 ? `-${formatToman(totals.discountTotal)}` : formatToman(0)}
        />
        <Line label="هزینه حمل" value={shippingDisplay} />
      </Stack>

      <Divider sx={{ my: 2 }} />

      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle1" fontWeight={700}>
          قابل پرداخت
        </Typography>
        <Typography variant="h6" fontWeight={700}>
          {formatToman(totals.grandTotal)}
        </Typography>
      </Stack>

      {action ? (
        <Stack direction="row" alignItems="center" sx={{ my: 2 }} gap={1}>
          {action}
        </Stack>
      ) : null}

      {show ? (
        <Stack gap={1.25} sx={{ my: 1 }}>
          <Box>
            <Typography variant="subtitle2" fontWeight={800}>
              روش پرداخت
            </Typography>
            <Typography variant="caption" color="text.secondary">
              روش دلخواه خود را انتخاب کنید.
            </Typography>
          </Box>

          <Box
            role="group"
            aria-label="روش‌های پرداخت"
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr)',
              gap: 1,
            }}
          >
            {paymentOptions.map((option) => {
              const selected = selectedGateway === option.value;
              return (
                <Box
                  key={option.value}
                  component="button"
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${option.title}، ${option.subtitle}`}
                  disabled={isCheckoutPending || isRedirectPending || option.disabled}
                  onClick={() => {
                    if (!isCheckoutPending && !isRedirectPending && !option.disabled) {
                      setSelectedGateway(option.value);
                    }
                  }}
                  sx={{
                    appearance: 'none',
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                    gap: { xs: 1.25, sm: 1.5 },
                    width: '100%',
                    minHeight: 82,
                    px: { xs: 1.25, sm: 1.5 },
                    py: 1.25,
                    borderRadius: 2.5,
                    border: selected ? '1.5px solid' : '1px solid',
                    borderColor: selected ? 'success.main' : 'divider',
                    bgcolor: selected ? 'rgba(var(--mui-palette-success-mainChannel) / 0.06)' : 'background.paper',
                    boxShadow: selected ? '0 0 0 3px rgba(var(--mui-palette-success-mainChannel) / 0.07)' : 'none',
                    color: 'text.primary',
                    font: 'inherit',
                    lineHeight: 1.45,
                    textTransform: 'none',
                    textAlign: 'right',
                    cursor: option.disabled ? 'not-allowed' : 'pointer',
                    transition: 'border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease',
                    outline: 'none',
                    '&:focus-visible': {
                      outline: '3px solid rgba(var(--mui-palette-success-mainChannel) / 0.28)',
                      outlineOffset: 2,
                    },
                    '&:hover': isCheckoutPending || isRedirectPending || option.disabled
                      ? undefined
                      : {
                        borderColor: selected ? 'success.dark' : 'success.main',
                        bgcolor: 'rgba(var(--mui-palette-success-mainChannel) / 0.045)',
                      },
                    '&:disabled': { opacity: 0.58, cursor: 'not-allowed' },
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 1.75,
                      display: 'grid',
                      placeItems: 'center',
                      flex: '0 0 44px',
                      color: option.accent,
                      overflow: 'hidden',
                      bgcolor: 'rgba(var(--mui-palette-text-primaryChannel) / 0.045)',
                      border: '1px solid',
                      borderColor: 'divider',
                      '& img': {
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        p: 0.5,
                      },
                    }}
                  >
                    {option.icon}
                  </Box>
                  <Box sx={{ flex: '1 1 auto', minWidth: 0, textAlign: 'right' }} dir="rtl">
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="flex-start"
                      gap={0.75}
                      flexWrap="wrap"
                      sx={{ minWidth: 0 }}
                    >
                      <Typography
                        variant={option.value === 'snapppay' ? 'body1' : 'body2'}
                        fontWeight={option.value === 'snapppay' ? 900 : 800}
                        sx={{
                          color: 'text.primary',
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                          lineHeight: 1.5,
                          minWidth: 0,
                        }}
                      >
                        {option.title}
                      </Typography>
                      {option.badge ? (
                        <Chip
                          label={option.badge}
                          size="small"
                          sx={{
                            height: 22,
                            borderRadius: 999,
                            color: option.accent,
                            bgcolor: `rgba(${option.accentCh} / 0.1)`,
                            border: '1px solid',
                            borderColor: `rgba(${option.accentCh} / 0.22)`,
                            '& .MuiChip-label': {
                              px: 0.9,
                              fontSize: 11,
                              fontWeight: 800,
                            },
                            flexShrink: 0,
                          }}
                        />
                      ) : null}
                    </Stack>
                    {option.subtitle ? (
                      <Typography
                        variant={option.value === 'snapppay' ? 'body2' : 'caption'}
                        color="text.secondary"
                        sx={{
                          display: 'block',
                          mt: 0.35,
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                          lineHeight: 1.6,
                          fontWeight: option.value === 'snapppay' ? 700 : 400,
                        }}
                      >
                        {option.subtitle}
                      </Typography>
                    ) : null}
                  </Box>
                  <Box
                    sx={{
                      width: 16,
                      height: 16,
                      borderRadius: '50%',
                      flex: '0 0 16px',
                      border: '2px solid',
                      borderColor: selected ? 'success.main' : 'rgba(var(--mui-palette-text-primaryChannel) / 0.3)',
                      bgcolor: selected ? 'success.main' : 'transparent',
                      boxShadow: selected ? 'inset 0 0 0 3px #fff' : 'none',
                    }}
                  />
                </Box>
              );
            })}
          </Box>

          {paymentGatewaysLoading ? (
            <Typography variant="caption" color="text.secondary">
              در حال بررسی روش‌های پرداخت...
            </Typography>
          ) : paymentOptions.length === 0 ? (
            <Typography variant="caption" color="warning.main">
              فعلاً روش پرداخت فعالی برای این سفارش تنظیم نشده است.
            </Typography>
          ) : null}

          <Button
            variant="contained"
            size="large"
            onClick={() => {
              if (selectedGateway) handleCheckout(selectedGateway);
            }}
            disabled={checkoutDisabled}
            sx={{
              mt: 0.5,
              py: 1.35,
              borderRadius: 2.5,
              fontWeight: 800,
              fontSize: '1rem',
              boxShadow: '0 6px 16px rgba(var(--mui-palette-common-onBackgroundChannel) / 0.12)',
              transition: 'transform 0.2s ease, box-shadow 0.2s ease',
              '&:hover': {
                transform: 'translateY(-1px)',
                boxShadow: '0 10px 22px rgba(var(--mui-palette-common-onBackgroundChannel) / 0.18)',
              },
              '&:active': { transform: 'translateY(0)' },
              '&.Mui-disabled': { boxShadow: 'none', opacity: 0.6 },
            }}
            endIcon={isCheckoutPending || isRedirectPending ? <CircularProgress color="inherit" size={18} /> : null}
          >
            {isRedirectPending ? 'در حال انتقال به درگاه...' : 'ثبت سفارش و پرداخت'}
          </Button>
        </Stack>
      ) : null}

      {show ? (
        <>
          <Box
            sx={{
              display: { xs: 'flex', md: 'none' },
              position: 'fixed',
              insetInline: 0,
              bottom: 'calc(60px + env(safe-area-inset-bottom))',
              zIndex: 1200,
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.25,
              px: 1.5,
              py: 1,
              bgcolor: 'rgba(255,255,255,.97)',
              borderTop: '1px solid var(--mui-palette-divider)',
              boxShadow: '0 -8px 24px rgba(24, 46, 34, .10)',
              backdropFilter: 'blur(12px)',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" display="block">
                مبلغ قابل پرداخت
              </Typography>
              <Typography variant="subtitle2" fontWeight={800} noWrap>
                {pricingReady ? formatToman(totals.grandTotal) : 'در حال محاسبه'}
              </Typography>
            </Box>
            <Button
              variant="contained"
              onClick={() => {
                if (selectedGateway) handleCheckout(selectedGateway);
              }}
              disabled={checkoutDisabled}
              endIcon={isCheckoutPending || isRedirectPending ? <CircularProgress color="inherit" size={17} /> : null}
              sx={{ minHeight: 46, minWidth: 150, px: 2, borderRadius: 2.5, fontWeight: 800, flexShrink: 0 }}
            >
              {isRedirectPending ? 'در حال انتقال...' : 'ثبت و پرداخت'}
            </Button>
          </Box>
          <Box aria-hidden="true" sx={{ display: { xs: 'block', md: 'none' }, height: 82 }} />
        </>
      ) : null}

      {pricingMessage ? (
        <Typography variant="caption" color="warning.main" display="block" sx={{ mt: 1 }}>
          {pricingMessage}
        </Typography>
      ) : null}

      {pricingResult.status === 'error' && !pricingMessage ? (
        <Typography variant="caption" color="error.main" display="block" sx={{ mt: 1 }}>
          {pricingResult.message}
        </Typography>
      ) : null}

      {checkoutError ? (
        <Typography variant="caption" color="error.main" display="block" sx={{ mt: 1 }}>
          {checkoutError}
        </Typography>
      ) : null}

      {state.offerCode ? (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          کد تخفیف فعال: {state.offerCode}
        </Typography>
      ) : null}

      {isPricingPending ? (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          در حال محاسبه مبلغ سفارش...
        </Typography>
      ) : null}

      {isRedirectPending ? (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          اتصال به درگاه پرداخت چند ثانیه زمان می‌برد...
        </Typography>
      ) : null}
    </Box>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center">
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
      <Typography variant="body2" fontWeight={600}>
        {value}
      </Typography>
    </Stack>
  );
}
