'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { toast } from 'sonner';

import type { InvoiceLineView } from './InvoiceLinesTable';
import { requestTapin } from './tapin-shipment-api';
import {
  buildManualTapinPayload,
  calculateTapinProductWeight,
  manualTapinPayloadFingerprint,
  storedTapinUnitWeight,
} from './tapin-shipment-form';
import type {
  ManualTapinFormInput,
  TapinOptionsResponse,
  TapinQuoteResponse,
  TapinShipmentView,
} from './tapin-shipment.types';
import { tapinStatusPresentation } from '@/services/tapin/statuses';
import { normalizeIranMobile } from '@/utils/iran-mobile';

type ShipmentInvoice = {
  id: string;
  number: string;
  shippingPaymentMethod: string;
  addressSnapshot: Record<string, unknown> | null;
  lines: InvoiceLineView[];
};

type Draft = {
  recipient: {
    fname: string;
    lname: string;
    phone: string;
    state: string;
    city: string;
    address: string;
    postalCode: string;
  };
  shopId: string;
  provinceCode: number;
  cityCode: number;
  boxId: number;
  packageWeight: number | '';
  orderType: 0 | 1 | 3 | '';
  contentType: 1 | 2 | 3 | 4 | '';
  payType: 0 | 1 | 2 | 3;
  hasInsurance: boolean;
  prePaidPriceToman: number | '';
  employeeCode: number | '';
  presenterCode: string;
  kioskId: number | '';
  itemWeights: Record<string, number>;
};

type Props = {
  open: boolean;
  invoice: ShipmentInvoice;
  shipment: TapinShipmentView;
  onClose: () => void;
  onSaved: () => void;
};

function isOrderType(value: number | undefined): value is 0 | 1 | 3 {
  return value === 0 || value === 1 || value === 3;
}

function isContentType(value: number | undefined): value is 1 | 2 | 3 | 4 {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function makeInitialDraft(invoice: ShipmentInvoice, shipment: TapinShipmentView): Draft {
  const address = invoice.addressSnapshot ?? {};
  const payType = invoice.shippingPaymentMethod === 'on_delivery'
    ? 2
    : shipment.payType === 0 || shipment.payType === 1 || shipment.payType === 2 || shipment.payType === 3
      ? shipment.payType
      : 1;

  return {
    recipient: {
      fname: String(address.fname ?? ''),
      lname: String(address.lname ?? ''),
      phone: String(address.phone ?? ''),
      state: String(address.state ?? ''),
      city: String(address.city ?? ''),
      address: String(address.address ?? ''),
      postalCode: String(address.postalCode ?? ''),
    },
    shopId: shipment.shopId ?? '',
    provinceCode: shipment.provinceCode ?? 0,
    cityCode: shipment.cityCode ?? 0,
    boxId: shipment.boxId ?? 0,
    packageWeight: shipment.packageWeight ?? '',
    orderType: isOrderType(shipment.orderType) ? shipment.orderType : '',
    contentType: isContentType(shipment.contentType) ? shipment.contentType : '',
    payType,
    hasInsurance: payType === 1 ? shipment.hasInsurance ?? true : false,
    prePaidPriceToman: shipment.prePaidPrice === undefined
      ? ''
      : Math.max(0, Math.round(shipment.prePaidPrice / 10)),
    employeeCode: shipment.employeeCode ?? -1,
    presenterCode: shipment.presenterCode ? String(shipment.presenterCode) : '',
    kioskId: shipment.kioskId ?? '',
    itemWeights: Object.fromEntries(
      invoice.lines.map((line) => {
        const key = line.variantId ?? line.sku;
        const saved = shipment.itemWeights?.find((item) => item.variantId === line.variantId);
        return key ? [key, saved?.weightGrams ?? storedTapinUnitWeight(line)] : null;
      }).filter((entry): entry is [string, number] => Boolean(entry)),
    ),
  };
}

function formatPrice(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value / 10).toLocaleString('fa-IR')} تومان`
    : '—';
}

function cleanVariant(value?: string) {
  return value?.replace(/\s*\/\s*weightGrams:\s*\d+/gi, '').replace(/\s+/g, ' ').trim();
}

function normalizeDigits(value: string) {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
}

export default function TapinShipmentEditDialog({ open, invoice, shipment, onClose, onSaved }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('sm'));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [options, setOptions] = useState<TapinOptionsResponse['data']>();
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [quote, setQuote] = useState<Record<string, number> | null>(null);
  const [quoteFingerprint, setQuoteFingerprint] = useState<string | null>(null);
  const [kiosks, setKiosks] = useState<Array<{ pk: number; company: string; address: string }>>([]);
  const optionsRequestRef = useRef(0);

  const loadOptions = useCallback(async (shopId: string) => {
    const requestId = ++optionsRequestRef.current;
    setOptionsLoading(true);
    setOptionsError('');
    try {
      const result = await requestTapin<TapinOptionsResponse>(
        `/api/admin/tapin/options?shopId=${encodeURIComponent(shopId)}`,
      );
      if (requestId !== optionsRequestRef.current) return;
      setOptions(result.data);
      if (result.data) {
        setDraft((current) => {
          if (!current) return current;
          const province = result.data?.states.find((state) => state.code === current.provinceCode);
          const city = province?.cities.find((item) => item.code === current.cityCode);
          return {
            ...current,
            recipient: {
              ...current.recipient,
              state: province?.title ?? current.recipient.state,
              city: city?.title ?? current.recipient.city,
            },
          };
        });
      }
    } catch (error) {
      if (requestId === optionsRequestRef.current) {
        setOptionsError(error instanceof Error ? error.message : 'دریافت تنظیمات تاپین ناموفق بود.');
      }
    } finally {
      if (requestId === optionsRequestRef.current) setOptionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraft(makeInitialDraft(invoice, shipment));
    setQuote(null);
    setQuoteFingerprint(null);
    setReason('');
    setDescription(shipment.description ?? `سفارش ${invoice.number}`);
    setKiosks([]);
    void loadOptions(shipment.shopId ?? '');
    return () => {
      optionsRequestRef.current += 1;
    };
  }, [open, invoice, shipment, loadOptions]);

  const change = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setQuote(null);
    setQuoteFingerprint(null);
  };
  const changeRecipient = <K extends keyof Draft['recipient']>(key: K, value: Draft['recipient'][K]) => {
    setDraft((current) => current
      ? { ...current, recipient: { ...current.recipient, [key]: value } }
      : current);
    setQuote(null);
    setQuoteFingerprint(null);
  };

  const cities = useMemo(
    () => options?.states.find((state) => state.code === draft?.provinceCode)?.cities ?? [],
    [draft?.provinceCode, options?.states],
  );
  const productWeight = draft ? calculateTapinProductWeight(invoice.lines, draft.itemWeights) : 0;
  const missingWeights = draft ? invoice.lines.some((line) => {
    const key = line.variantId ?? line.sku;
    return !key || Math.max(0, Math.round(draft.itemWeights[key] ?? storedTapinUnitWeight(line))) <= 0;
  }) : true;

  const formInput: ManualTapinFormInput | null = draft ? {
    invoiceId: invoice.id,
    shopId: draft.shopId,
    provinceCode: draft.provinceCode,
    cityCode: draft.cityCode,
    boxId: draft.boxId,
    packageWeight: draft.packageWeight,
    orderType: draft.orderType,
    registerType: 0,
    contentType: draft.contentType,
    hasInsurance: draft.payType === 1 ? draft.hasInsurance : false,
    payType: draft.payType,
    employeeCode: draft.employeeCode,
    prePaidPrice: draft.prePaidPriceToman === '' ? '' : Math.round(draft.prePaidPriceToman * 10),
    presenterCode: draft.presenterCode ? Number(draft.presenterCode) : '',
    kioskId: draft.kioskId,
    itemWeights: invoice.lines
      .filter((line) => line.variantId)
      .map((line) => ({
        variantId: line.variantId!,
        weightGrams: Math.max(0, Math.round(draft.itemWeights[line.variantId!] ?? storedTapinUnitWeight(line))),
      })),
  } : null;
  const payload = formInput ? buildManualTapinPayload(formInput) : null;
  const recipientReady = Boolean(draft &&
    draft.recipient.fname.trim() &&
    draft.recipient.lname.trim() &&
    normalizeIranMobile(draft.recipient.phone) &&
    draft.recipient.state.trim() &&
    draft.recipient.city.trim() &&
    draft.recipient.address.trim() &&
    /^\d{10}$/.test(normalizeDigits(draft.recipient.postalCode).replace(/\D/g, '')));
  const payloadFingerprint = payload && draft
    ? `${manualTapinPayloadFingerprint(payload)}:${JSON.stringify(draft.recipient)}`
    : null;
  const quoteSendPrice = quote?.total_send_price ?? quote?.send_price;
  const quoteIsCurrent = Boolean(
    quote && payloadFingerprint && quoteFingerprint === payloadFingerprint &&
    Number.isFinite(quote.total_price) && Number.isFinite(quoteSendPrice),
  );

  const missingFields = draft ? [
    !draft.recipient.fname.trim() && 'نام گیرنده',
    !draft.recipient.lname.trim() && 'نام خانوادگی گیرنده',
    !normalizeIranMobile(draft.recipient.phone) && 'شمارهٔ همراه معتبر',
    !draft.recipient.state.trim() && 'استان گیرنده',
    !draft.recipient.city.trim() && 'شهر گیرنده',
    !draft.recipient.address.trim() && 'نشانی کامل',
    !/^\d{10}$/.test(normalizeDigits(draft.recipient.postalCode).replace(/\D/g, '')) && 'کدپستی ۱۰ رقمی',
    !draft.shopId && 'فروشگاه تاپین',
    !draft.provinceCode && 'استان',
    !draft.cityCode && 'شهر',
    !draft.boxId && 'جعبهٔ بسته‌بندی',
    draft.packageWeight === '' && 'وزن بسته‌بندی',
    draft.orderType === '' && 'نوع سرویس',
    draft.contentType === '' && 'محتوای مرسوله',
    productWeight <= 0 && 'وزن کالاها',
    missingWeights && 'وزن هر کالا',
  ].filter((field): field is string => Boolean(field)) : [];
  const ready = Boolean(payload && recipientReady && missingFields.length === 0);

  const loadKiosks = async () => {
    if (!draft?.provinceCode || !draft.cityCode || !draft.shopId) return;
    setLoading(true);
    try {
      const result = await requestTapin<{ data?: { list?: typeof kiosks } }>(
        `/api/admin/tapin/kiosks?provinceCode=${draft.provinceCode}&cityCode=${draft.cityCode}&shopId=${encodeURIComponent(draft.shopId)}`,
      );
      setKiosks(result.data?.list ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'دریافت فهرست لاکرها ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  const requestQuote = async () => {
    if (!payload || !ready || !payloadFingerprint) return;
    setLoading(true);
    try {
      const result = await requestTapin<TapinQuoteResponse>('/api/admin/tapin/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, recipient: draft?.recipient }),
      });
      if (!result.data) throw new Error('تاپین هزینهٔ جدید را برنگرداند.');
      setQuote(result.data);
      setQuoteFingerprint(payloadFingerprint);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'استعلام هزینه ناموفق بود.');
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!payload || !quote || !quoteIsCurrent || !payloadFingerprint) return;
    if (reason.trim().length < 5) { toast.error('دلیل ویرایش را وارد کنید.'); return; }
    if (!window.confirm('گیرنده، نشانی، مشخصات بسته و هزینهٔ تازه در همین مرسولهٔ تاپین ذخیره شود؟')) return;
    setLoading(true);
    try {
      const saved = await requestTapin<{ warnings?: string[] }>(`/api/admin/tapin/shipments/${invoice.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          description: description.trim(),
          reason: reason.trim(),
          recipient: draft?.recipient,
          presenterCode: draft?.presenterCode ? Number(draft.presenterCode) : null,
          kioskId: draft?.kioskId === '' ? null : draft?.kioskId,
          expectedQuote: {
            sendPrice: Math.round(quoteSendPrice ?? 0),
            totalPrice: Math.round(quote.total_price ?? 0),
          },
        }),
      });
      if (saved.warnings?.length) toast.warning(saved.warnings.join('، '));
      else toast.success('مشخصات مرسوله و گیرنده ذخیره شد.');
      onClose();
      onSaved();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ویرایش مرسوله ناموفق بود.';
      if (message.includes('هزینهٔ تاپین تغییر کرده')) {
        setQuote(null);
        setQuoteFingerprint(null);
      }
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const status = tapinStatusPresentation(shipment.status);

  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      fullScreen={fullScreen}
      fullWidth
      maxWidth="md"
      aria-labelledby="tapin-shipment-edit-title"
    >
      <DialogTitle id="tapin-shipment-edit-title" sx={{ pb: 1 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
          <Box>
            <Typography variant="h6" fontWeight={850}>ویرایش مشخصات مرسوله</Typography>
            <Typography variant="body2" color="text.secondary">سفارش {invoice.number}</Typography>
          </Box>
          <Chip size="small" color="info" label={status.label} />
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {!draft || optionsLoading ? (
          <Stack alignItems="center" justifyContent="center" spacing={1.5} sx={{ minHeight: 220 }}>
            <CircularProgress size={28} />
            <Typography color="text.secondary">در حال دریافت تنظیمات تاپین…</Typography>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ py: 0.5 }}>
            <Alert severity="info">
              این عملیات همان مرسولهٔ ثبت‌شده را ویرایش می‌کند و سفارش تازه یا هزینهٔ ثبت تکراری نمی‌سازد. اطلاعات گیرنده از سفارش خوانده می‌شود.
            </Alert>
            <Stack spacing={0.75}>
              <Typography fontWeight={700}>مقایسه مشخصات بسته</Typography>
              <Typography variant="body2">وزن قبلی · {(shipment.packageWeight ?? 0).toLocaleString('fa-IR')} گرم</Typography>
              <Typography variant="body2">وزن جدید · {Number(draft.packageWeight || 0).toLocaleString('fa-IR')} گرم</Typography>
              <Typography variant="body2">هزینه قبلی · {formatPrice(shipment.sendPrice)}</Typography>
              <TextField label="دلیل ویرایش" value={reason} onChange={e => setReason(e.target.value)}
                inputProps={{ maxLength: 250 }} fullWidth />
              <TextField label="توضیحات مرسوله برای تاپین" value={description}
                onChange={e => setDescription(e.target.value)} inputProps={{ maxLength: 250 }} fullWidth />
            </Stack>
            {optionsError ? <Alert severity="error">{optionsError}</Alert> : null}
            {options?.warnings?.length ? <Alert severity="warning">{options.warnings.join('، ')}</Alert> : null}

            <Stack spacing={1.25}>
              <Box>
                <Typography variant="subtitle1" fontWeight={850}>اطلاعات گیرنده و نشانی</Typography>
                <Typography variant="body2" color="text.secondary">
                  این اطلاعات هم در مرسولهٔ تاپین و هم در جزئیات همین سفارش ذخیره می‌شود.
                </Typography>
              </Box>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                  gap: 1.25,
                }}
              >
                <TextField
                  fullWidth label="نام گیرنده *" value={draft.recipient.fname} disabled={loading}
                  onChange={(event) => changeRecipient('fname', event.target.value)}
                />
                <TextField
                  fullWidth label="نام خانوادگی *" value={draft.recipient.lname} disabled={loading}
                  onChange={(event) => changeRecipient('lname', event.target.value)}
                />
                <TextField
                  fullWidth label="شمارهٔ همراه *" value={draft.recipient.phone} disabled={loading}
                  inputProps={{ inputMode: 'tel', dir: 'ltr', maxLength: 15 }}
                  onChange={(event) => changeRecipient('phone', event.target.value)}
                />
                <TextField
                  fullWidth label="کدپستی ۱۰ رقمی *" value={draft.recipient.postalCode} disabled={loading}
                  inputProps={{ inputMode: 'numeric', dir: 'ltr', maxLength: 10 }}
                  onChange={(event) => changeRecipient('postalCode', event.target.value)}
                />
                <TextField
                  className="shipment-full-width"
                  fullWidth label="نشانی کامل، پلاک و واحد *" value={draft.recipient.address} disabled={loading}
                  multiline minRows={2} inputProps={{ maxLength: 300 }}
                  sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' } }}
                  onChange={(event) => changeRecipient('address', event.target.value)}
                />
              </Box>
            </Stack>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                gap: 1.25,
              }}
            >
              <TextField
                select fullWidth label="فروشگاه تاپین" value={draft.shopId} disabled={loading}
                onChange={(event) => {
                  const shopId = event.target.value;
                  change('shopId', shopId);
                  change('boxId', 0);
                  change('kioskId', '');
                  setKiosks([]);
                  void loadOptions(shopId);
                }}
              >
                {draft.shopId && !options?.shops.some((shop) => shop.id === draft.shopId) ? (
                  <MenuItem value={draft.shopId}>فروشگاه فعلی ({draft.shopId})</MenuItem>
                ) : null}
                <MenuItem value="">انتخاب فروشگاه</MenuItem>
                {options?.shops.map((shop) => <MenuItem key={shop.id} value={shop.id}>{shop.title}</MenuItem>)}
              </TextField>
              <TextField
                select fullWidth label="استان مقصد" value={draft.provinceCode} disabled={loading}
                onChange={(event) => {
                  const provinceCode = Number(event.target.value);
                  setDraft((current) => current ? {
                    ...current,
                    provinceCode,
                    cityCode: 0,
                    kioskId: '',
                    recipient: {
                      ...current.recipient,
                      state: options?.states.find((state) => state.code === provinceCode)?.title ?? '',
                      city: '',
                    },
                  } : current);
                  setQuote(null);
                  setQuoteFingerprint(null);
                  setKiosks([]);
                }}
              >
                <MenuItem value={0}>انتخاب استان</MenuItem>
                {draft.provinceCode && !options?.states.some((state) => state.code === draft.provinceCode) ? (
                  <MenuItem value={draft.provinceCode}>استان فعلی — {draft.recipient.state || draft.provinceCode}</MenuItem>
                ) : null}
                {options?.states.map((state) => <MenuItem key={state.code} value={state.code}>{state.title}</MenuItem>)}
              </TextField>
              <TextField
                select fullWidth label="شهر مقصد" value={draft.cityCode} disabled={loading || !cities.length}
                onChange={(event) => {
                  const cityCode = Number(event.target.value);
                  setDraft((current) => current ? {
                    ...current,
                    cityCode,
                    kioskId: '',
                    recipient: {
                      ...current.recipient,
                      city: cities.find((city) => city.code === cityCode)?.title ?? '',
                    },
                  } : current);
                  setQuote(null);
                  setQuoteFingerprint(null);
                  setKiosks([]);
                }}
              >
                <MenuItem value={0}>انتخاب شهر</MenuItem>
                {draft.cityCode && !cities.some((city) => city.code === draft.cityCode) ? (
                  <MenuItem value={draft.cityCode}>شهر فعلی — {draft.recipient.city || draft.cityCode}</MenuItem>
                ) : null}
                {cities.map((city) => <MenuItem key={city.code} value={city.code}>{city.title}</MenuItem>)}
              </TextField>
              <TextField
                select fullWidth label="جعبهٔ بسته‌بندی" value={draft.boxId} disabled={loading}
                onChange={(event) => change('boxId', Number(event.target.value))}
              >
                {draft.boxId && !options?.boxes.some((box) => box.pk === draft.boxId) ? (
                  <MenuItem value={draft.boxId}>جعبهٔ فعلی ({draft.boxId})</MenuItem>
                ) : null}
                <MenuItem value={0}>انتخاب جعبه</MenuItem>
                {options?.boxes.map((box) => (
                  <MenuItem key={box.pk} value={box.pk}>
                    {box.title}{box.length && box.width && box.height ? ` — ${box.length}×${box.width}×${box.height} سانتی‌متر` : ''}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                fullWidth type="number" label="وزن بسته‌بندی (گرم)" value={draft.packageWeight}
                disabled={loading} inputProps={{ min: 0, inputMode: 'numeric' }}
                onChange={(event) => change('packageWeight', event.target.value === '' ? '' : Math.max(0, Number(event.target.value)))}
              />
              <TextField
                select fullWidth label="نوع سرویس" value={draft.orderType} disabled={loading}
                onChange={(event) => change('orderType', event.target.value === '' ? '' : Number(event.target.value) as Draft['orderType'])}
              >
                <MenuItem value="">انتخاب سرویس</MenuItem>
                <MenuItem value={0}>سفارشی</MenuItem><MenuItem value={1}>پیشتاز</MenuItem><MenuItem value={3}>ویژه</MenuItem>
              </TextField>
              <TextField
                select fullWidth label="محتوای مرسوله" value={draft.contentType} disabled={loading}
                onChange={(event) => change('contentType', event.target.value === '' ? '' : Number(event.target.value) as Draft['contentType'])}
              >
                <MenuItem value="">انتخاب محتوا</MenuItem>
                <MenuItem value={1}>عادی</MenuItem><MenuItem value={2}>شکستنی</MenuItem><MenuItem value={3}>مایعات</MenuItem><MenuItem value={4}>غیراستاندارد</MenuItem>
              </TextField>
              <TextField
                select fullWidth label="نحوهٔ پرداخت" value={draft.payType}
                disabled={loading || invoice.shippingPaymentMethod === 'on_delivery'}
                onChange={(event) => {
                  const next = Number(event.target.value) as Draft['payType'];
                  change('payType', next);
                  if (next !== 1) change('hasInsurance', false);
                }}
              >
                <MenuItem value={0}>پرداخت در محل</MenuItem><MenuItem value={1}>پرداخت آنلاین</MenuItem><MenuItem value={2}>پس‌کرایه</MenuItem><MenuItem value={3}>ارسال رایگان</MenuItem>
              </TextField>
              <TextField
                select fullWidth label="بیمهٔ مرسوله" value={draft.hasInsurance ? 'yes' : 'no'}
                disabled={loading || draft.payType !== 1}
                onChange={(event) => change('hasInsurance', event.target.value === 'yes')}
              >
                <MenuItem value="yes">با بیمه</MenuItem><MenuItem value="no">بدون بیمه</MenuItem>
              </TextField>
              {draft.payType === 0 ? (
                <TextField
                  fullWidth type="number" label="پیش‌پرداخت (تومان)" value={draft.prePaidPriceToman}
                  disabled={loading} inputProps={{ min: 0, inputMode: 'numeric' }}
                  onChange={(event) => change('prePaidPriceToman', event.target.value === '' ? '' : Math.max(0, Number(event.target.value)))}
                />
              ) : null}
              <TextField
                fullWidth type="number" label="کد کارمند" value={draft.employeeCode} disabled={loading}
                onChange={(event) => change('employeeCode', event.target.value === '' ? '' : Number(event.target.value))}
              />
              <TextField
                fullWidth type="number" label="کد ارائه‌دهنده (اختیاری)" value={draft.presenterCode} disabled={loading}
                inputProps={{ min: 1 }} onChange={(event) => change('presenterCode', event.target.value)}
              />
            </Box>

            <Divider />
            <Stack spacing={1}>
              <Typography variant="subtitle1" fontWeight={850}>وزن و مشخصات کالاها</Typography>
              <Typography variant="body2" color="text.secondary">
                نام و مشخصات واریانت از ردیف‌های سفارش ساخته و همراه هر کالا به تاپین فرستاده می‌شود.
              </Typography>
              {invoice.lines.map((line) => {
                const key = line.variantId ?? line.sku;
                const quantity = Math.max(1, line.quantity ?? line.requestedQty ?? 1);
                const weight = key ? draft.itemWeights[key] ?? storedTapinUnitWeight(line) : 0;
                const variant = cleanVariant(line.variantSummary);
                return (
                  <Box
                    key={line.id}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 190px' },
                      gap: 1.25,
                      alignItems: 'center',
                      p: 1.25,
                      border: 1,
                      borderColor: weight > 0 ? 'divider' : 'warning.light',
                      borderRadius: 2,
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={750}>{line.title}</Typography>
                      {variant ? <Typography variant="caption" color="text.secondary">واریانت: {variant}</Typography> : null}
                      <Typography variant="caption" color="text.secondary" display="block">
                        تعداد {quantity.toLocaleString('fa-IR')} · وزن ردیف {Math.round(weight * quantity).toLocaleString('fa-IR')} گرم
                      </Typography>
                    </Box>
                    <TextField
                      fullWidth size="small" type="number" label="وزن هر عدد (گرم)" value={weight}
                      disabled={loading} error={weight <= 0} inputProps={{ min: 0, inputMode: 'numeric' }}
                      onChange={(event) => {
                        if (!key) return;
                        change('itemWeights', {
                          ...draft.itemWeights,
                          [key]: Math.max(0, Math.round(Number(event.target.value) || 0)),
                        });
                      }}
                    />
                  </Box>
                );
              })}
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography color="text.secondary">مجموع وزن کالاها</Typography>
                <Chip size="small" color={productWeight > 0 ? 'success' : 'warning'} label={`${productWeight.toLocaleString('fa-IR')} گرم`} />
              </Stack>
            </Stack>

            <Divider />
            <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems={{ sm: 'center' }}>
              <Button
                variant="outlined" disabled={loading || !draft.provinceCode || !draft.cityCode || !draft.shopId}
                onClick={() => void loadKiosks()}
              >
                دریافت فهرست لاکرها
              </Button>
              {draft.kioskId !== '' && !kiosks.some((kiosk) => kiosk.pk === draft.kioskId) ? (
                <Chip size="small" variant="outlined" label={`لاکر فعلی: ${draft.kioskId}`} />
              ) : null}
              {kiosks.length ? (
                <TextField
                  select fullWidth size="small" label="لاکر مقصد" value={draft.kioskId} disabled={loading}
                  onChange={(event) => change('kioskId', event.target.value === '' ? '' : Number(event.target.value))}
                >
                  <MenuItem value="">بدون لاکر</MenuItem>
                  {kiosks.map((kiosk) => <MenuItem key={kiosk.pk} value={kiosk.pk}>{kiosk.company} — {kiosk.address}</MenuItem>)}
                </TextField>
              ) : null}
            </Stack>

            <Alert severity="info" variant="outlined">
              گیرندهٔ فعلی: {[draft.recipient.fname, draft.recipient.lname].filter(Boolean).join(' ') || 'ثبت نشده'}؛
              تلفن {draft.recipient.phone || 'ثبت نشده'}؛ کدپستی {draft.recipient.postalCode || 'ثبت نشده'}.
            </Alert>
            {quote ? (
              <Alert severity={quoteIsCurrent ? 'success' : 'warning'}>
                <Stack direction={{ xs: 'column', sm: 'row' }} gap={{ xs: 0.25, sm: 2 }}>
                  <span>هزینهٔ ارسال: {formatPrice(quoteSendPrice)}</span>
                  <span>مبلغ کل تاپین: {formatPrice(quote.total_price)}</span>
                  <span>وزن کل: {Number(quote.total_weight ?? 0).toLocaleString('fa-IR')} گرم</span>
                </Stack>
              </Alert>
            ) : null}
            {missingFields.length ? (
              <Alert severity="warning">برای استعلام این موارد را تکمیل کنید: {missingFields.join('، ')}.</Alert>
            ) : null}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 2, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
        <Button onClick={onClose} disabled={loading}>انصراف</Button>
        <Button variant="outlined" onClick={() => void requestQuote()} disabled={!ready || loading || optionsLoading}>
          {loading ? <CircularProgress size={18} sx={{ ml: 1 }} /> : null}
          استعلام هزینهٔ جدید
        </Button>
        <Button variant="contained" onClick={() => void save()} disabled={!ready || !quoteIsCurrent || reason.trim().length < 5 || loading || optionsLoading}>
          ذخیرهٔ تغییرات در تاپین
        </Button>
      </DialogActions>
    </Dialog>
  );
}
