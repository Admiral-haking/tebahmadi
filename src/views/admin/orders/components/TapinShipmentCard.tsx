'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import { toast } from 'sonner';
import { useSitePrompt } from '@/components/site-prompt-dialog';

import type { InvoiceLineView } from './InvoiceLinesTable';
import TapinShipmentEditDialog from './TapinShipmentEditDialog';
import { requestTapin } from './tapin-shipment-api';
import {
  buildManualTapinPayload,
  calculateTapinProductWeight,
  manualTapinPayloadFingerprint,
  storedTapinUnitWeight,
} from './tapin-shipment-form';
import type {
  KioskOption,
  ManualTapinFormInput,
  TapinKiosksResponse,
  TapinOptionsResponse,
  TapinQuoteResponse,
  TapinShipmentView,
} from './tapin-shipment.types';
import { tapinStatusPresentation } from '@/services/tapin/statuses';
import { tapinNextAdminStatus, tapinOperationalStatus } from '@/services/tapin/operational-status';
import { normalizeIranMobile } from '@/utils/iran-mobile';
import { readRegistrationDraft, registrationDraftKey } from './tapin-registration-draft';

type TapinInvoiceView = {
  id: string;
  number: string;
  shippingPaymentMethod: string;
  shippingTotal?: number;
  addressSnapshot: Record<string, any> | null;
  lines: InvoiceLineView[];
  tapinShipment?: TapinShipmentView | null;
};

type Props = {
  invoice: TapinInvoiceView;
  onChanged: () => void;
};

function ShipmentSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Box
      component="section"
      sx={{
        minWidth: 0,
        p: { xs: 1.25, sm: 1.75 },
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
      }}
    >
      <Stack spacing={0.35} sx={{ mb: 1.5 }}>
        <Typography variant="subtitle1" fontWeight={800}>
          {title}
        </Typography>
        {description ? (
          <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>
        ) : null}
      </Stack>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
          gap: 1.25,
          '& > .shipment-full-width': { gridColumn: { xs: 'auto', sm: '1 / -1' } },
          '& .MuiFormControl-root': { minWidth: 0 },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

function ShipmentInfo({
  label,
  value,
  dir,
}: {
  label: string;
  value: string;
  dir?: 'ltr' | 'rtl';
}) {
  return (
    <Box component="div" sx={{ minWidth: 0 }}>
      <Typography component="dt" variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography
        component="dd"
        variant="body2"
        dir={dir}
        sx={{ m: 0, mt: 0.35, fontWeight: 700, overflowWrap: 'anywhere' }}
      >
        {value || 'ثبت نشده'}
      </Typography>
    </Box>
  );
}

function normalize(value: string) {
  return value.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, '').trim().toLowerCase();
}

function formatPrice(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return Math.round(value / 10).toLocaleString('fa-IR') + ' تومان';
}

function formatGrams(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString('fa-IR') + ' گرم';
}

const shipmentDateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatShipmentDate(value?: string) {
  if (!value) return 'ثبت نشده';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'ثبت نشده' : shipmentDateFormatter.format(date);
}

function tapinErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'عملیات تاپین ناموفق بود.';
}

function useTapinShipmentCardView({ invoice, onChanged }: Props) {
  const prompt = useSitePrompt();
  const [editOpen, setEditOpen] = useState(false);
  const [options, setOptions] = useState<TapinOptionsResponse['data']>();
  const [loading, setLoading] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [provinceCode, setProvinceCode] = useState(0);
  const [cityCode, setCityCode] = useState(0);
  const [boxId, setBoxId] = useState(0);
  const [packageWeight, setPackageWeight] = useState<number | ''>('');
  const [orderType, setOrderType] = useState<0 | 1 | 3 | ''>('');
  const [registerType, setRegisterType] = useState<0 | 1 | 2 | ''>('');
  const [shopId, setShopId] = useState('');
  const [payType, setPayType] = useState<0 | 1 | 2 | 3 | ''>('');
  const [contentType, setContentType] = useState<1 | 2 | 3 | 4 | ''>('');
  const [hasInsurance, setHasInsurance] = useState<boolean | null>(null);
  const [prePaidPriceToman, setPrePaidPriceToman] = useState<number | ''>('');
  const [employeeCode, setEmployeeCode] = useState<number | ''>('');
  const [presenterCode, setPresenterCode] = useState('');
  const [kiosks, setKiosks] = useState<KioskOption[]>([]);
  const [kioskId, setKioskId] = useState<number | ''>('');
  const [quote, setQuote] = useState<Record<string, number> | null>(null);
  const [quoteFingerprint, setQuoteFingerprint] = useState<string | null>(null);
  const quoteRequestRef = useRef(0);
  const [itemWeights, setItemWeights] = useState<Record<string, number>>({});
  const [draftReady,setDraftReady]=useState(false);
  const restoredDraft=useRef(false);

  const tapinShipment = invoice.tapinShipment;
  const addressState = invoice.addressSnapshot?.state;
  const addressCity = invoice.addressSnapshot?.city;

  useEffect(()=>{
    if(tapinShipment) {
      try {sessionStorage.removeItem(registrationDraftKey(invoice.id));} catch { /* Storage unavailable. */ }
      return;
    }
    try {
      const saved=readRegistrationDraft(sessionStorage.getItem(registrationDraftKey(invoice.id)));
      if(saved) {
        restoredDraft.current=true;
        setShopId(saved.shopId);setProvinceCode(saved.provinceCode);setCityCode(saved.cityCode);
        setBoxId(saved.boxId);setPackageWeight(saved.packageWeight);setOrderType(saved.orderType);
        setRegisterType(saved.registerType);setPayType(saved.payType);setContentType(saved.contentType);
        setHasInsurance(saved.hasInsurance);setPrePaidPriceToman(saved.prePaidPriceToman);
        setEmployeeCode(saved.employeeCode);setPresenterCode(saved.presenterCode);setKioskId(saved.kioskId);
        setItemWeights(saved.itemWeights);
      }
    } catch { /* Browser storage can be disabled. */ }
    setDraftReady(true);
  },[invoice.id,tapinShipment]);

  useEffect(()=>{
    if(!draftReady||tapinShipment)return;
    try {
      sessionStorage.setItem(registrationDraftKey(invoice.id),JSON.stringify({
        savedAt:Date.now(),shopId,provinceCode,cityCode,boxId,packageWeight,orderType,registerType,
        payType,contentType,hasInsurance,prePaidPriceToman,employeeCode,presenterCode,kioskId,itemWeights,
      }));
    } catch { /* The form remains usable without storage. */ }
  },[draftReady,tapinShipment,invoice.id,shopId,provinceCode,cityCode,boxId,packageWeight,orderType,
    registerType,payType,contentType,hasInsurance,prePaidPriceToman,employeeCode,presenterCode,kioskId,itemWeights]);

  useEffect(() => {
    if (tapinShipment) return;

    void requestTapin<TapinOptionsResponse>('/api/admin/tapin/options')
      .then((result) => {
        const next = result.data;
        setOptions(next);
        if (!next) return;
        if (next.warnings?.length) {
          setOptionsError(`بخشی از تنظیمات تاپین در دسترس نیست: ${next.warnings.join('، ')}`);
        } else {
          setOptionsError('');
        }
        if (next.defaultShopId&&!restoredDraft.current) setShopId(next.defaultShopId);

        // Destination codes come from the customer's saved order address. The
        // admin still sees and can correct the selections before registering.
        const province = next.states.find(
          (item) => normalize(item.title) === normalize(String(addressState || '')),
        );
        if (province&&!restoredDraft.current) {
          setProvinceCode(province.code);
          const city = province.cities?.find(
            (item) => normalize(item.title) === normalize(String(addressCity || '')),
          );
          if (city) setCityCode(city.code);
        }
      })
      .catch((error) => setOptionsError(tapinErrorMessage(error)));
  }, [addressCity, addressState, tapinShipment]);

  useEffect(() => {
    if (tapinShipment) return;
    setItemWeights(previous=>
      Object.keys(previous).length?previous:
      Object.fromEntries(
        invoice.lines
          .map((line) => {
            const key = line.variantId ?? line.sku;
            return key ? [key, storedTapinUnitWeight(line)] : null;
          })
          .filter((entry): entry is [string, number] => Boolean(entry)),
      ),
    );
  }, [invoice.lines, tapinShipment]);

  useEffect(() => {
    if (!shopId || tapinShipment) return;
    void requestTapin<TapinOptionsResponse>(
      `/api/admin/tapin/options?shopId=${encodeURIComponent(shopId)}`,
    )
      .then((result) => {
        const next = result.data;
        if (!next) return;
        setOptions(next);
        if (next.warnings?.length) {
          setOptionsError(`بخشی از تنظیمات تاپین در دسترس نیست: ${next.warnings.join('، ')}`);
        } else {
          setOptionsError('');
        }
        // Do not choose a box for the admin. The selected shop only refreshes
        // the official box list; packaging remains an explicit decision.
        if(!restoredDraft.current)setBoxId(0);
        setKiosks([]);
        setKioskId('');
        quoteRequestRef.current += 1;
        setQuote(null);
        setQuoteFingerprint(null);
      })
      .catch((error) => setOptionsError(tapinErrorMessage(error)));
  }, [shopId, tapinShipment]);

  const cities = useMemo(
    () => options?.states.find((item) => item.code === provinceCode)?.cities ?? [],
    [options, provinceCode],
  );
  const productWeight = calculateTapinProductWeight(invoice.lines, itemWeights);
  const itemWeightsPayload = invoice.lines
    .filter((line) => line.variantId)
    .map((line) => ({
      variantId: line.variantId as string,
      weightGrams: Math.max(
        0,
        Math.round(itemWeights[line.variantId as string] ?? storedTapinUnitWeight(line)),
      ),
    }));

  const effectivePayType = invoice.shippingPaymentMethod === 'on_delivery'
    ? 2
    : payType === ''
      ? 1
      : payType;
  const effectiveInsurance = effectivePayType === 1 ? hasInsurance : false;
  const missingProductWeight = invoice.lines.some((line) => {
    const key = line.variantId ?? line.sku;
    return !key || Math.max(0, Math.round(itemWeights[key] ?? storedTapinUnitWeight(line))) <= 0;
  });

  const formInput: ManualTapinFormInput = {
    invoiceId: invoice.id,
    shopId,
    provinceCode,
    cityCode,
    boxId,
    packageWeight,
    orderType,
    registerType,
    contentType,
    hasInsurance: effectiveInsurance,
    payType,
    employeeCode,
    prePaidPrice: prePaidPriceToman === '' ? '' : Math.round(prePaidPriceToman * 10),
    presenterCode: presenterCode ? Number(presenterCode) : '',
    kioskId,
    itemWeights: itemWeightsPayload,
  };
  const payload = buildManualTapinPayload(formInput);
  const payloadFingerprint = payload ? manualTapinPayloadFingerprint(payload) : null;
  const quoteIsCurrent = Boolean(quote && quoteFingerprint && quoteFingerprint === payloadFingerprint);
  const address = invoice.addressSnapshot;
  const postalCode = String(address?.postalCode ?? '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/\D/g, '');
  const missingRecipientFields = [
    !String(address?.fname ?? '').trim() && 'نام گیرنده',
    !String(address?.lname ?? '').trim() && 'نام خانوادگی گیرنده',
    !normalizeIranMobile(String(address?.phone ?? '')) && 'شماره موبایل معتبر',
    String(address?.address ?? '').trim().length < 5 && 'نشانی کامل',
    !/^\d{10}$/.test(postalCode) && 'کدپستی ۱۰ رقمی',
  ].filter((field): field is string => Boolean(field));
  const ready = Boolean(
    payload && productWeight > 0 && !missingProductWeight && missingRecipientFields.length === 0,
  );

  const clearQuote = () => {
    quoteRequestRef.current += 1;
    setQuote(null);
    setQuoteFingerprint(null);
  };

  const run = async (action: 'quote' | 'register') => {
    if (missingRecipientFields.length) {
      toast.error(`اطلاعات گیرنده کامل نیست: ${missingRecipientFields.join('، ')}.`);
      return;
    }
    if (!payload || !ready) {
      toast.error('ابتدا مقصد، جعبه و وزن کالاها را تکمیل کنید.');
      return;
    }
    if (action === 'register' && !quoteIsCurrent) {
      toast.error('ابتدا هزینهٔ ارسال را استعلام کنید.');
      return;
    }
    const requestId = action === 'quote' ? ++quoteRequestRef.current : quoteRequestRef.current;
    const requestedFingerprint = manualTapinPayloadFingerprint(payload);
    setLoading(true);
    try {
      const result = await requestTapin<TapinQuoteResponse>(
        action === 'quote' ? '/api/admin/tapin/quote' : '/api/admin/tapin/shipments',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (action === 'quote') {
        if (requestId === quoteRequestRef.current) {
          setQuote(result.data ?? null);
          setQuoteFingerprint(result.data ? requestedFingerprint : null);
          toast.success('هزینهٔ واقعی ارسال از تاپین دریافت شد.');
        }
      } else {
        toast.success('مرسوله با تأیید ادمین در تاپین ثبت شد.');
        onChanged();
      }
    } catch (error) {
      toast.error(tapinErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const loadKiosks = async () => {
    if (!provinceCode || !cityCode || !shopId) return;
    setLoading(true);
    try {
      const result = await requestTapin<TapinKiosksResponse>(
        `/api/admin/tapin/kiosks?provinceCode=${provinceCode}&cityCode=${cityCode}&shopId=${shopId}`,
      );
      setKiosks(result.data?.list ?? []);
    } catch (error) {
      toast.error(tapinErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const syncOrStatus = async (status?: number) => {
    let reason: string | undefined;
    if (status === 80) {
      const input = await prompt({
        title: 'دلیل حذف مرسوله',
        message: 'مرسوله از تاپین حذف می‌شود و سفارش سایت باقی می‌ماند.',
        required: true,
        minLength: 5,
        maxLength: 250,
        multiline: true,
        submitLabel: 'ادامه',
      });
      if (input === null) return;
      reason = input.trim();
      if (!window.confirm('مرسوله از تاپین حذف شود؟ سفارش سایت باقی می‌ماند.')) return;
    }
    if (status === 1 || status === 2) {
      const target = status === 1 ? 'آمادهٔ چاپ برچسب' : 'آمادهٔ تحویل به پست';
      if (!window.confirm(`وضعیت مرسوله در تاپین به «${target}» تغییر کند؟`)) return;
    }
    setLoading(true);
    try {
      await requestTapin<object>(
        `/api/admin/tapin/shipments/${invoice.id}`,
        status === undefined
          ? undefined
          : {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status, reason }),
            },
      );
      toast.success(status === undefined ? 'وضعیت مرسوله به‌روز شد.' : 'وضعیت مرسوله تغییر کرد.');
      onChanged();
    } catch (error) {
      toast.error(tapinErrorMessage(error));
      if (status === undefined) onChanged();
    } finally {
      setLoading(false);
    }
  };

  const copyShipmentBarcode = async (barcode: string) => {
    try {
      await navigator.clipboard.writeText(barcode);
      toast.success('بارکد رهگیری کپی شد.');
    } catch {
      toast.error('کپی بارکد انجام نشد.');
    }
  };

  if (tapinShipment) {
    const financialView = tapinStatusPresentation(tapinShipment.status);
    const operationalStatus = tapinOperationalStatus(tapinShipment.status, tapinShipment.statusHistory);
    const statusView = operationalStatus === null ? financialView : tapinStatusPresentation(operationalStatus);
    const statusChipColor = statusView.tone === 'neutral' ? 'default' : statusView.tone;
    const alertSeverity = statusView.tone === 'neutral' ? 'info' : statusView.tone;
    const nextAdminStatus = tapinNextAdminStatus(tapinShipment.status, tapinShipment.statusHistory);

    return (
      <>
      <Card variant="outlined" sx={{ borderRadius: 3, minWidth: 0 }}>
        <CardContent sx={{ p: { xs: 1.5, sm: 2.5 } }}>
          <Stack spacing={2}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              gap={1}
            >
              <Box>
                <Typography variant="h6" fontWeight={850}>مرسولهٔ ثبت‌شده</Typography>
                <Typography variant="body2" color="text.secondary">
                  اطلاعات و اقدامات این مرسوله از تاپین دریافت شده‌اند.
                </Typography>
              </Box>
              <Chip
                color={statusChipColor}
                label={statusView.label}
                sx={{ fontWeight: 750 }}
              />
            </Stack>

            {[70, 71, 72].includes(tapinShipment.status) ? (
              <Chip variant="outlined" label={`وضعیت مالی تاپین: ${financialView.label}`} sx={{ alignSelf: 'flex-start' }} />
            ) : null}

            <Box
              component="dl"
              sx={{
                m: 0,
                p: { xs: 1.25, sm: 1.75 },
                display: 'grid',
                gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, minmax(0, 1fr))' },
                gap: { xs: 1.5, sm: 2 },
                bgcolor: 'action.hover',
                borderRadius: 2,
              }}
            >
              <ShipmentInfo label="شناسهٔ تاپین" value={String(tapinShipment.orderId ?? '—')} dir="ltr" />
              <ShipmentInfo label="بارکد رهگیری" value={tapinShipment.barcode || 'هنوز صادر نشده'} dir="ltr" />
              <ShipmentInfo label="هزینهٔ ارسال" value={formatPrice(tapinShipment.sendPrice)} />
              <ShipmentInfo label="مبلغ کل تاپین" value={formatPrice(tapinShipment.totalPrice)} />
            </Box>
            {typeof tapinShipment.sendPrice === 'number' && typeof invoice.shippingTotal === 'number' &&
              Math.round(tapinShipment.sendPrice / 10) !== invoice.shippingTotal && (
              <Alert severity="warning">
                هزینه ارسال تاپین {formatPrice(tapinShipment.sendPrice)} با هزینه ثبت‌شده سایت{' '}
                {invoice.shippingTotal.toLocaleString('fa-IR')} تومان تفاوت دارد.
              </Alert>
            )}

            <Alert severity={alertSeverity} sx={{ borderRadius: 2 }}>
              <Typography variant="body2" fontWeight={800}>
                اقدام بعدی: {statusView.nextStep}
              </Typography>
              <Typography variant="caption" display="block" sx={{ mt: 0.4 }}>
                آخرین همگام‌سازی: {formatShipmentDate(tapinShipment.syncedAt)}
              </Typography>
            </Alert>

            {tapinShipment.syncLastError ? (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                <Typography variant="body2" fontWeight={750}>
                  آخرین همگام‌سازی ناموفق بود
                </Typography>
                <Typography variant="caption" display="block" sx={{ mt: 0.4 }}>
                  {tapinShipment.syncLastError}
                </Typography>
              </Alert>
            ) : null}

            {tapinShipment.syncHistory?.length ? (
              <Box component="details" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5 }}>
                <Box component="summary" sx={{ cursor: 'pointer', fontWeight: 700 }}>سابقهٔ همگام‌سازی</Box>
                {tapinShipment.syncHistory.slice(-10).reverse().map((entry, index) => (
                  <Typography key={`${entry.at}-${index}`} variant="body2" sx={{ mt: 1 }}>
                    {formatShipmentDate(entry.at)} · {{ changed: 'تغییر وضعیت', unchanged: 'بدون تغییر', ignored: 'پاسخ قدیمی یا نامعتبر', conflict: 'تغییر هم‌زمان', failed: 'ناموفق' }[entry.outcome]}
                    {entry.error ? ` · ${entry.error}` : ''}
                  </Typography>
                ))}
              </Box>
            ) : null}

            {tapinShipment.actionLock ? (
              <Alert severity="warning">
                <Stack gap={1}>
                  <Typography>نتیجه تغییر قبلی نیازمند بررسی است. ابتدا وضعیت تاپین را تازه‌سازی کنید. اگر نتیجه مشخص نشد، مدیر پس از ۱۵ دقیقه می‌تواند قفل را با ثبت دلیل آزاد کند.</Typography>
                  <Button onClick={() => void syncOrStatus()}>دریافت وضعیت تازه</Button>
                  <Button onClick={async () => {
                    const reason = await prompt({
                      title: 'آزادسازی قفل عملیات',
                      message: 'پس از بررسی وضعیت واقعی تاپین، دلیل آزادسازی را وارد کنید.',
                      required: true,
                      minLength: 20,
                      maxLength: 250,
                      multiline: true,
                      submitLabel: 'آزادسازی قفل',
                    });
                    if (reason === null || !tapinShipment.actionLock) return;
                    try {
                      await requestTapin('/api/admin/tapin/shipments/' + invoice.id, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ owner: tapinShipment.actionLock.owner, reason, reviewed: true }),
                      });
                      toast.success('قفل پس از بررسی آزاد شد.');
                      onChanged();
                    } catch (error) { toast.error(tapinErrorMessage(error)); }
                  }}>آزادسازی پس از بررسی</Button>
                </Stack>
              </Alert>
            ) : null}
            {nextAdminStatus && !tapinShipment.actionLock ? (
              <Box
                component="section"
                aria-label="تغییر وضعیت مرسوله در تاپین"
                sx={{
                  p: { xs: 1.25, sm: 1.75 },
                  border: 1,
                  borderColor: 'primary.light',
                  borderRadius: 2,
                  bgcolor: 'action.hover',
                }}
              >
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  alignItems={{ xs: 'stretch', sm: 'center' }}
                  justifyContent="space-between"
                  gap={1.25}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="subtitle2" fontWeight={850}>
                      تغییر وضعیت در تاپین
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                      وضعیت فعلی: {statusView.label}؛ گام بعدی: {nextAdminStatus.title}.
                    </Typography>

                  </Box>
                  <Button
                    disabled={loading}
                    variant="contained"
                    onClick={() => syncOrStatus(nextAdminStatus.status)}
                    sx={{ flexShrink: 0 }}
                  >
                    ثبت «{nextAdminStatus.title}» در تاپین
                  </Button>
                </Stack>
              </Box>
            ) : null}

            {tapinShipment.barcode ? (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                alignItems={{ xs: 'stretch', sm: 'center' }}
                justifyContent="space-between"
                gap={1}
                sx={{ p: 1.25, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'action.hover' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">بارکد قابل پیگیری برای مشتری</Typography>
                  <Typography dir="ltr" sx={{ fontWeight: 850, overflowWrap: 'anywhere' }}>
                    {tapinShipment.barcode}
                  </Typography>
                </Box>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<ContentCopyRoundedIcon />}
                  onClick={() => void copyShipmentBarcode(tapinShipment.barcode!)}
                >
                  کپی بارکد
                </Button>
              </Stack>
            ) : null}

            {tapinShipment.statusHistory?.length ? (
              <Box component="section" aria-label="وضعیت‌های دریافت‌شده از تاپین">
                <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
                  وضعیت‌های دریافت‌شده از تاپین
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                  این فهرست وضعیت‌هایی را نشان می‌دهد که سایت از تاپین دریافت کرده است و ممکن است همهٔ رویدادهای قدیمی‌تر پنل را شامل نشود.
                </Typography>
                <Stack spacing={0.75}>
                  {tapinShipment.statusHistory.slice(-6).reverse().map((entry, index) => {
                    const entryView = tapinStatusPresentation(entry.status);
                    return (
                      <Stack
                        key={`${entry.status}-${entry.changedAt}-${index}`}
                        direction={{ xs: 'column', sm: 'row' }}
                        justifyContent="space-between"
                        gap={0.25}
                        sx={{
                          px: 1.25,
                          py: 0.9,
                          borderRadius: 1.5,
                          bgcolor: index === 0 ? 'action.hover' : 'transparent',
                          border: 1,
                          borderColor: index === 0 ? 'divider' : 'transparent',
                        }}
                      >
                        <Typography variant="body2" fontWeight={index === 0 ? 800 : 600}>
                          {entryView.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatShipmentDate(entry.changedAt)}
                        </Typography>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
            ) : null}

            <Stack direction="row" gap={1} flexWrap="wrap" useFlexGap>
              <Button disabled={loading} variant="outlined" onClick={() => syncOrStatus()}>
                به‌روزرسانی وضعیت
              </Button>
              {[0, 1, 100, -1].includes(tapinShipment.status) ? (
                <Button disabled={loading} variant="outlined" onClick={() => setEditOpen(true)}>
                  ویرایش مشخصات مرسوله
                </Button>
              ) : null}
              {tapinShipment.id ? (
                <Button component="a" target="_blank" rel="noopener noreferrer" href={`/api/admin/tapin/shipments/${invoice.id}/label`}>
                  دریافت و چاپ لیبل
                </Button>
              ) : null}
              {tapinShipment.orderId ? (
                <Button component="a" target="_blank" rel="noopener noreferrer" href={`/api/admin/tapin/shipments/${invoice.id}/invoice`}>
                  فاکتور تاپین
                </Button>
              ) : null}
              {[0, 1, 3].includes(tapinShipment.status) ? (
                <Button
                  disabled={loading}
                  color="error"
                  onClick={() => void syncOrStatus(80)}
                >
                  حذف مرسوله
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </CardContent>
      </Card>
      <TapinShipmentEditDialog
        open={editOpen}
        invoice={invoice}
        shipment={tapinShipment}
        onClose={() => setEditOpen(false)}
        onSaved={onChanged}
      />
      </>
    );
  }

  const customerName = [invoice.addressSnapshot?.fname, invoice.addressSnapshot?.lname]
    .filter(Boolean)
    .join(' ');
  const missingRequiredFields = [
    !shopId && 'فروشگاه تاپین',
    !provinceCode && 'استان',
    !cityCode && 'شهر',
    !boxId && 'جعبهٔ مناسب',
    packageWeight === '' && 'وزن بسته‌بندی',
    orderType === '' && 'نوع سرویس',
    contentType === '' && 'محتوای مرسوله',
    effectiveInsurance === null && 'وضعیت بیمه',
    registerType === '' && 'وضعیت ثبت',
    productWeight <= 0 && 'وزن کالاها',
    missingProductWeight && 'وزن هر کالا',
    ...missingRecipientFields,
  ].filter((field): field is string => Boolean(field));

  return (
    <Card variant="outlined" sx={{ borderRadius: 3, minWidth: 0 }}>
      <CardContent sx={{ p: { xs: 1.25, sm: 2.5 } }}>
        <Stack spacing={{ xs: 1.5, sm: 2 }}>
          <Stack spacing={0.5}>
            <Typography variant="h6" fontWeight={850}>آماده‌سازی مرسوله</Typography>
            <Typography variant="body2" color="text.secondary">
              اطلاعات گیرنده از سفارش آمده است؛ مشخصات بسته و سرویس را بررسی و تکمیل کنید.
            </Typography>
          </Stack>

          <Box
            component="dl"
            sx={{
              m: 0,
              p: { xs: 1.25, sm: 1.75 },
              display: 'grid',
              gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(3, minmax(0, 1fr))' },
              gap: { xs: 1.25, sm: 1.75 },
              bgcolor: 'action.hover',
              borderRadius: 2,
              '& > :last-child': { gridColumn: { xs: '1 / -1', sm: '1 / -1' } },
            }}
          >
            <ShipmentInfo label="شمارهٔ سفارش" value={invoice.number} dir="ltr" />
            <ShipmentInfo label="گیرنده" value={customerName} />
            <ShipmentInfo label="شمارهٔ تماس" value={String(invoice.addressSnapshot?.phone ?? '')} dir="ltr" />
            <ShipmentInfo
              label="استان و شهر"
              value={[invoice.addressSnapshot?.state, invoice.addressSnapshot?.city].filter(Boolean).join('، ')}
            />
            <ShipmentInfo label="کدپستی" value={String(invoice.addressSnapshot?.postalCode ?? '')} dir="ltr" />
            <ShipmentInfo
              label="نشانی"
              value={String(invoice.addressSnapshot?.address ?? '')}
            />
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Typography variant="caption" color="text.secondary">
                {invoice.lines.length.toLocaleString('fa-IR')} ردیف کالا در این سفارش
              </Typography>
            </Box>
          </Box>

          <Alert severity="info" sx={{ borderRadius: 2 }}>
            مرسوله فقط پس از تکمیل فرم، استعلام هزینه و تأیید شما در تاپین ثبت می‌شود.
          </Alert>

          {optionsError ? <Alert severity="error" sx={{ borderRadius: 2 }}>{optionsError}</Alert> : null}
          {options?.warnings?.length ? (
            <Alert severity="warning" sx={{ borderRadius: 2 }}>{options.warnings.join('، ')}</Alert>
          ) : null}

          <ShipmentSection
            title="فروشگاه تاپین"
            description="فروشگاهی را انتخاب کنید که این مرسوله از طرف آن ثبت می‌شود."
          >
            <TextField
              className="shipment-full-width"
              select
              fullWidth
              size="small"
              label="فروشگاه *"
              value={shopId}
              onChange={(event) => {
                setShopId(event.target.value);
                clearQuote();
              }}
            >
              <MenuItem value="">انتخاب فروشگاه</MenuItem>
              {options?.shops.map((item) => (
                <MenuItem key={item.id} value={item.id}>{item.title}</MenuItem>
              ))}
            </TextField>
          </ShipmentSection>

          <ShipmentSection
            title="وزن اقلام"
            description="وزن هر عدد را وارد کنید؛ مجموع وزن کالاها در استعلام به‌کار می‌رود."
          >
            <Stack className="shipment-full-width" spacing={1}>
              {invoice.lines.map((line) => {
                const key = line.variantId ?? line.sku;
                const count = Math.max(1, line.quantity ?? line.requestedQty ?? 1);
                const weight = key ? itemWeights[key] ?? line.weightGrams ?? 0 : line.weightGrams ?? 0;
                return (
                  <Box
                    key={key || line.id}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) 190px' },
                      gap: 1.25,
                      alignItems: 'center',
                      p: 1.25,
                      border: 1,
                      borderColor: weight > 0 ? 'divider' : 'warning.light',
                      borderRadius: 1.5,
                      bgcolor: weight > 0 ? 'background.paper' : 'rgba(var(--mui-palette-warning-mainChannel) / 0.045)',
                    }}
                  >
                    <Stack spacing={0.35} sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={750} sx={{ overflowWrap: 'anywhere' }}>
                        {line.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        تعداد: {count.toLocaleString('fa-IR')} · وزن ردیف: {formatGrams(weight * count)}
                      </Typography>
                    </Stack>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="وزن هر عدد (گرم)"
                      value={weight}
                      error={weight <= 0}
                      helperText={weight <= 0 ? 'برای محاسبهٔ هزینه لازم است.' : undefined}
                      onChange={(event) => {
                        if (!key) return;
                        setItemWeights((previous) => ({
                          ...previous,
                          [key]: Math.max(0, Math.round(Number(event.target.value) || 0)),
                        }));
                        clearQuote();
                      }}
                      inputProps={{ min: 0, inputMode: 'numeric' }}
                    />
                  </Box>
                );
              })}
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 1,
                  pt: 0.5,
                }}
              >
                <Typography variant="body2" color="text.secondary">مجموع وزن کالاها</Typography>
                <Chip label={formatGrams(productWeight)} size="small" color={productWeight > 0 ? 'success' : 'warning'} />
              </Box>
            </Stack>
          </ShipmentSection>

          <ShipmentSection
            title="مقصد و بسته"
            description="مقصد را با نشانی سفارش تطبیق دهید و ابعاد و وزن بستهٔ نهایی را ثبت کنید."
          >
            <TextField
              select fullWidth size="small" label="استان *" value={provinceCode}
              onChange={(event) => { setProvinceCode(Number(event.target.value)); setCityCode(0); clearQuote(); }}
            >
              <MenuItem value={0}>انتخاب استان</MenuItem>
              {options?.states.map((item) => <MenuItem key={item.code} value={item.code}>{item.title}</MenuItem>)}
            </TextField>
            <TextField
              select fullWidth size="small" label="شهر *" value={cityCode}
              onChange={(event) => { setCityCode(Number(event.target.value)); clearQuote(); }}
            >
              <MenuItem value={0}>انتخاب شهر</MenuItem>
              {cities.map((item) => <MenuItem key={item.code} value={item.code}>{item.title}</MenuItem>)}
            </TextField>
            <TextField
              select fullWidth size="small" label="ابعاد جعبه *" value={boxId}
              onChange={(event) => { setBoxId(Number(event.target.value)); clearQuote(); }}
            >
              <MenuItem value={0}>انتخاب جعبه</MenuItem>
              {options?.boxes.map((item) => (
                <MenuItem key={item.pk} value={item.pk}>
                  {item.title}{item.length && item.width && item.height ? ` — ${item.length}×${item.width}×${item.height} سانتی‌متر` : ''}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth size="small" type="number" label="وزن بسته‌بندی (گرم) *" value={packageWeight}
              onChange={(event) => { setPackageWeight(event.target.value === '' ? '' : Math.max(0, Number(event.target.value))); clearQuote(); }}
              inputProps={{ min: 0, inputMode: 'numeric' }}
            />
          </ShipmentSection>

          <ShipmentSection
            title="سرویس و ثبت مرسوله"
            description="نوع ارسال، محتوای بسته و وضعیت اولیهٔ ثبت در تاپین را مشخص کنید."
          >
            <TextField
              select fullWidth size="small" label="نوع سرویس *" value={orderType}
              onChange={(event) => { setOrderType(event.target.value === '' ? '' : Number(event.target.value) as 0 | 1 | 3); clearQuote(); }}
            >
              <MenuItem value="">انتخاب سرویس</MenuItem><MenuItem value={0}>سفارشی</MenuItem><MenuItem value={1}>پیشتاز</MenuItem><MenuItem value={3}>ویژه</MenuItem>
            </TextField>
            <TextField
              select fullWidth size="small" label="محتوای مرسوله *" value={contentType}
              onChange={(event) => { setContentType(event.target.value === '' ? '' : Number(event.target.value) as 1 | 2 | 3 | 4); clearQuote(); }}
            >
              <MenuItem value="">انتخاب محتوا</MenuItem><MenuItem value={1}>عادی</MenuItem><MenuItem value={2}>شکستنی</MenuItem><MenuItem value={3}>مایعات</MenuItem><MenuItem value={4}>غیراستاندارد</MenuItem>
            </TextField>
            <TextField
              select fullWidth size="small" label="بیمهٔ مرسوله *" value={effectiveInsurance === null ? '' : effectiveInsurance ? 'yes' : 'no'}
              disabled={effectivePayType !== 1}
              onChange={(event) => { setHasInsurance(event.target.value === '' ? null : event.target.value === 'yes'); clearQuote(); }}
            >
              <MenuItem value="">انتخاب وضعیت بیمه</MenuItem><MenuItem value="yes">با بیمه</MenuItem><MenuItem value="no">بدون بیمه</MenuItem>
            </TextField>
            <TextField
              select fullWidth size="small" label="وضعیت ثبت در تاپین *" value={registerType}
              onChange={(event) => { setRegisterType(event.target.value === '' ? '' : Number(event.target.value) as 0 | 1 | 2); clearQuote(); }}
            >
              <MenuItem value="">انتخاب وضعیت</MenuItem><MenuItem value={0}>تحت بررسی</MenuItem><MenuItem value={1}>آمادهٔ چاپ</MenuItem><MenuItem value={2}>آمادهٔ ارسال</MenuItem>
            </TextField>
            <TextField
              select fullWidth size="small" label="نحوهٔ پرداخت" value={payType}
              disabled={invoice.shippingPaymentMethod === 'on_delivery'}
              onChange={(event) => { setPayType(event.target.value === '' ? '' : Number(event.target.value) as 0 | 1 | 2 | 3); clearQuote(); }}
            >
              <MenuItem value="">مطابق سفارش</MenuItem><MenuItem value={0}>پرداخت در محل</MenuItem><MenuItem value={1}>آنلاین</MenuItem><MenuItem value={2}>پس‌کرایه</MenuItem><MenuItem value={3}>ارسال رایگان</MenuItem>
            </TextField>
          </ShipmentSection>

          <Accordion
            disableGutters
            elevation={0}
            sx={{
              border: 1,
              borderColor: 'divider',
              borderRadius: '12px !important',
              '&:before': { display: 'none' },
            }}
          >
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />} sx={{ px: { xs: 1.25, sm: 1.75 }, minHeight: 56 }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={800}>گزینه‌های اختیاری</Typography>
                <Typography variant="caption" color="text.secondary">شناسه‌های اختیاری و ارسال به لاکر</Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails sx={{ px: { xs: 1.25, sm: 1.75 }, pb: 1.75 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 1.25 }}>
                {effectivePayType === 0 ? (
                  <TextField
                    fullWidth size="small" type="number" label="پیش‌پرداخت (تومان)" value={prePaidPriceToman}
                    onChange={(event) => { setPrePaidPriceToman(event.target.value === '' ? '' : Math.max(0, Number(event.target.value))); clearQuote(); }}
                    inputProps={{ min: 0, inputMode: 'numeric' }}
                  />
                ) : null}
                <TextField
                  fullWidth size="small" type="number" label="کد ارائه‌دهنده" value={presenterCode}
                  onChange={(event) => { setPresenterCode(event.target.value); clearQuote(); }}
                />
                <TextField
                  fullWidth size="small" type="number" label="کد کارمند" value={employeeCode}
                  onChange={(event) => { setEmployeeCode(event.target.value === '' ? '' : Number(event.target.value)); clearQuote(); }}
                />
                <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }} sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' } }}>
                  <Button
                    variant="outlined"
                    disabled={!provinceCode || !cityCode || !shopId || loading}
                    onClick={loadKiosks}
                    sx={{ minHeight: 44, flexShrink: 0 }}
                  >
                    {loading ? 'در حال دریافت…' : 'دریافت فهرست لاکرها'}
                  </Button>
                  {kiosks.length ? (
                    <TextField
                      select fullWidth size="small" label="لاکر مقصد" value={kioskId}
                      onChange={(event) => { setKioskId(event.target.value === '' ? '' : Number(event.target.value)); clearQuote(); }}
                    >
                      <MenuItem value="">بدون لاکر</MenuItem>
                      {kiosks.map((item) => <MenuItem key={item.pk} value={item.pk}>{item.company} — {item.address}</MenuItem>)}
                    </TextField>
                  ) : null}
                </Stack>
              </Box>
            </AccordionDetails>
          </Accordion>

          {quote ? (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} gap={{ xs: 0.5, sm: 2 }} flexWrap="wrap">
                <span>هزینهٔ ارسال: {formatPrice(quote.total_send_price ?? quote.send_price)}</span>
                <span>مبلغ کل: {formatPrice(quote.total_price)}</span>
                <span>وزن کل: {formatGrams(quote.total_weight)}</span>
              </Stack>
            </Alert>
          ) : null}
          {quote && !quoteIsCurrent ? (
            <Alert severity="warning" sx={{ borderRadius: 2 }}>مشخصات بسته تغییر کرده؛ برای ثبت، دوباره هزینه را استعلام کنید.</Alert>
          ) : null}

          {!ready ? (
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              برای فعال‌شدن استعلام، این موارد را تکمیل کنید: {missingRequiredFields.join('، ')}.
            </Alert>
          ) : null}

          <Stack
            direction={{ xs: 'column-reverse', sm: 'row' }}
            gap={1}
            justifyContent="flex-start"
            sx={{ pt: 0.5 }}
          >
            <Button
              disabled={!ready || loading}
              variant="outlined"
              onClick={() => run('quote')}
              sx={{ minHeight: 46, minWidth: { sm: 150 } }}
            >
              استعلام هزینهٔ ارسال
            </Button>
            <Button
              disabled={!ready || !quoteIsCurrent || loading}
              variant="contained"
              onClick={() => window.confirm('مشخصات گیرنده و بسته تأیید و مرسوله در تاپین ثبت شود؟') && run('register')}
              sx={{ minHeight: 46, minWidth: { sm: 190 } }}
            >
              ثبت مرسوله در تاپین
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function TapinShipmentCard(props: Props) {
  return useTapinShipmentCardView(props);
}
