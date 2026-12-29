'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  Alert, Box, Button, Checkbox, CircularProgress, Collapse, Divider,
  FormControlLabel, LinearProgress, MenuItem, Stack, TextField, Typography,
} from '@mui/material';
import { Check, ChevronDown, ChevronUp, PackageCheck, ScanLine, Scale } from 'lucide-react';
import {
  getPackingChecklistAction, savePackingEvidenceAction, scanPackingItemAction,
  setPackingChecklistItemAction,
} from '@/app/admin/orders/[id]/actions';
import type { PackingEvidence } from '@/telegram/packing-evidence';

type Checklist = Extract<Awaited<ReturnType<typeof getPackingChecklistAction>>, { ok: true }>;
type PackingLine = { title: string; quantity: number; variantSummary?: string | null };
const FINAL_CHECKS = 4;
const finalLabels: Record<string, string> = {
  'اقلام جانبی': 'اقلام تکمیلی', فاکتور: 'فاکتور سفارش',
  'توضیحات مشتری': 'یادداشت مشتری', 'بررسی نهایی بسته': 'کنترل نهایی بسته',
};

function blankEvidence(quantity: number): PackingEvidence {
  return { quantity, variantConfirmed: false, unitWeightGrams: null, issue: 'none', note: '' };
}

function lineIsReady(line: PackingLine, value: PackingEvidence) {
  return value.issue === 'none' && value.variantConfirmed && value.quantity === line.quantity &&
    typeof value.unitWeightGrams === 'number' && value.unitWeightGrams > 0;
}

function showVariant(value?: string | null) {
  const labels: Record<string, string> = { weightGrams: 'وزن خالص', volumeMl: 'حجم', color: 'رنگ', size: 'اندازه' };
  return (value ?? '').split(/\s*\/\s*/).map((part) => {
    const match = part.match(/^([^:]+)\s*:\s*(.+)$/);
    if (!match || !labels[match[1].trim()]) return part;
    const key = match[1].trim();
    return `${labels[key]}: ${match[2].trim()}${key === 'weightGrams' ? ' گرم' : key === 'volumeMl' ? ' میلی‌لیتر' : ''}`;
  }).filter(Boolean).join('، ');
}

export default function PackingChecklist({
  invoiceId, onReadyChange,
}: { invoiceId: string; onReadyChange: (ready: boolean) => void }) {
  const [data, setData] = useState<Checklist | null>(null);
  const [evidence, setEvidence] = useState<Record<string, PackingEvidence>>({});
  const [weight, setWeight] = useState('');
  const [scan, setScan] = useState('');
  const [openLine, setOpenLine] = useState<number | null>(null);
  const [showScan, setShowScan] = useState(false);
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    getPackingChecklistAction(invoiceId).then((result) => {
      if (!active) return;
      if (!result.ok) { setError('دریافت چک‌لیست ممکن نشد.'); return; }
      setData(result);
      if (result.required) {
        setEvidence(result.evidence ?? {});
        setWeight(String(result.packageWeightGrams || ''));
      }
    }).catch(() => { if (active) setError('دریافت چک‌لیست ممکن نشد.'); });
    return () => { active = false; };
  }, [invoiceId]);

  useEffect(() => {
    const ready = Boolean(data && (!data.required || data.overridden || (
      data.items.every((item) => item.done) &&
      (data.lines ?? []).every((line, index) => lineIsReady(line, data.evidence?.[String(index)] ?? blankEvidence(line.quantity))) &&
      Number(data.packageWeightGrams) > 0
    )));
    onReadyChange(ready);
  }, [data, onReadyChange]);

  function updateEvidence(index: number, patch: Partial<PackingEvidence>) {
    const quantity = data?.lines?.[index]?.quantity ?? 0;
    setEvidence((old) => ({ ...old, [index]: { ...(old[index] ?? blankEvidence(quantity)), ...patch } }));
  }

  function refresh() {
    return getPackingChecklistAction(invoiceId).then((fresh) => {
      if (!fresh.ok) return;
      setData(fresh);
      if (fresh.required) {
        setEvidence(fresh.evidence ?? {});
        setWeight(String(fresh.packageWeightGrams || ''));
      }
    });
  }

  function change(index: number, done: boolean) {
    if (!data?.required) return;
    startTransition(async () => {
      setError('');
      try {
        const result = await setPackingChecklistItemAction(invoiceId, data.hash, index, done);
        if (!result.ok) { setError('این مورد ثبت نشد. سفارش را تازه‌سازی و دوباره تلاش کنید.'); return; }
        await refresh();
      } catch { setError('ارتباط برقرار نشد. دوباره تلاش کنید.'); }
    });
  }

  function save(index: number, isPackageWeight = false) {
    if (!data?.required) return;
    const line = data.lines?.[index];
    const item = evidence[index] ?? blankEvidence(line?.quantity ?? 0);
    if (!isPackageWeight && line && item.issue === 'none' && !lineIsReady(line, item)) {
      setError('تعداد و واریانت را تأیید و وزن واقعی هر عدد را وارد کنید.');
      return;
    }
    startTransition(async () => {
      setError('');
      try {
        // Synchronize the stored checklist hash first. Orders with changed lines
        // can still have an older checklist document, and evidence writes use
        // the current hash. Preserve the existing value of the chosen row.
        const syncIndex = isPackageWeight ? Math.max(0, data.items.length - FINAL_CHECKS) : index;
        const synced = await setPackingChecklistItemAction(
          invoiceId,
          data.hash,
          syncIndex,
          data.items[syncIndex]?.done ?? false,
        );
        if (!synced.ok) { setError('چک‌لیست سفارش به‌روز نیست. صفحه را تازه‌سازی و دوباره تلاش کنید.'); return; }
        const result = await savePackingEvidenceAction(invoiceId, data.hash, index, isPackageWeight ? Number(weight) : item, isPackageWeight);
        if (!result.ok) { setError(isPackageWeight ? 'وزن بسته ثبت نشد. عددی بزرگ‌تر از صفر وارد کنید.' : 'بررسی کالا ثبت نشد.'); return; }
        if (!isPackageWeight && line) {
          const checked = await setPackingChecklistItemAction(invoiceId, data.hash, index, lineIsReady(line, item));
          if (!checked.ok) { setError('بررسی ذخیره شد؛ وضعیت چک‌لیست به‌روز نشد. صفحه را تازه‌سازی کنید.'); return; }
        }
        await refresh();
        if (!isPackageWeight) setOpenLine(null);
      } catch { setError('ثبت اطلاعات انجام نشد. دوباره تلاش کنید.'); }
    });
  }

  function scanItem() {
    startTransition(async () => {
      setError('');
      try {
        const result = await scanPackingItemAction(invoiceId, scan);
        if (!result.ok) { setError('شناسه با کالایی از این سفارش تطبیق نداشت.'); return; }
        updateEvidence(result.index, { variantConfirmed: true });
        setOpenLine(result.index);
        setScan('');
        setShowScan(false);
      } catch { setError('بررسی شناسه کالا انجام نشد.'); }
    });
  }

  if (!data) return error ? <Alert severity="warning">{error}</Alert> : <CircularProgress size={18} />;
  if (!data.required) return null;

  const lines = data.lines ?? [];
  const finalStart = Math.max(lines.length, data.items.length - FINAL_CHECKS);
  const gifts = data.items.slice(lines.length, finalStart).map((item, offset) => ({ ...item, index: lines.length + offset }));
  const finalItems = data.items.slice(-FINAL_CHECKS).map((item, offset) => ({ ...item, index: data.items.length - FINAL_CHECKS + offset }));
  const completed = lines.filter((line, index) => data.items[index]?.done && lineIsReady(line, evidence[index] ?? blankEvidence(line.quantity))).length;

  return (
    <Stack spacing={1.5} sx={{ p: { xs: 1.5, sm: 2 }, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
      <Stack spacing={0.75}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Stack direction="row" alignItems="center" spacing={1}><PackageCheck size={19} /><Typography fontWeight={800}>بررسی بسته‌بندی</Typography></Stack>
          <Typography variant="body2" fontWeight={700} color={completed === lines.length ? 'success.main' : 'text.secondary'}>
            {completed.toLocaleString('fa-IR')} از {lines.length.toLocaleString('fa-IR')} کالا
          </Typography>
        </Stack>
        {data.overridden ? <Alert severity="warning">مجوز استثنا برای این سفارش ثبت شده است.</Alert> : <>
          <Typography variant="body2" color="text.secondary">کالاها را تأیید کنید، کنترل پایانی را انجام دهید و وزن بسته را ثبت کنید.</Typography>
          <LinearProgress variant="determinate" value={lines.length ? completed / lines.length * 100 : 100} sx={{ height: 5, borderRadius: 9 }} />
        </>}
      </Stack>

      <Stack spacing={0.75}>
        {lines.map((line, index) => {
          const item = evidence[index] ?? blankEvidence(line.quantity);
          const hasIssue = item.issue !== 'none';
          const done = Boolean(data.items[index]?.done && lineIsReady(line, item));
          const expanded = openLine === index;
          return <Box key={`${line.title}-${index}`} sx={{ border: 1, borderColor: done ? 'success.light' : 'divider', borderRadius: 1.5, overflow: 'hidden' }}>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.25, py: 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography fontWeight={700} sx={{ overflowWrap: 'anywhere' }}>{line.title}</Typography>
                <Typography variant="caption" color="text.secondary">
                  تعداد سفارش {line.quantity.toLocaleString('fa-IR')}{line.variantSummary ? ` · ${showVariant(line.variantSummary)}` : ''}
                </Typography>
                <Typography variant="caption" display="block" color={done ? 'success.main' : hasIssue ? 'error.main' : 'text.secondary'}>
                  {done ? 'بررسی شد' : hasIssue ? 'مغایرت ثبت شده' : 'در انتظار بررسی'}
                </Typography>
              </Box>
              <Button size="small" variant={done ? 'text' : 'outlined'} onClick={() => setOpenLine(expanded ? null : index)}
                endIcon={expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}>
                {done ? 'ویرایش' : 'بررسی'}
              </Button>
            </Stack>
            <Collapse in={expanded} unmountOnExit>
              <Divider />
              <Stack spacing={1} sx={{ p: 1.25, bgcolor: 'action.hover' }}>
                <TextField size="small" type="number" label="وزن واقعی هر عدد، گرم" value={item.unitWeightGrams ?? ''}
                  onChange={(event) => updateEvidence(index, { unitWeightGrams: event.target.value ? Number(event.target.value) : null })}
                  inputProps={{ min: 0, step: 1 }} fullWidth />
                <FormControlLabel sx={{ mx: 0 }} label={<Typography variant="body2">تعداد و واریانت مطابق سفارش است</Typography>}
                  control={<Checkbox size="small" checked={item.variantConfirmed} onChange={(event) => updateEvidence(index, { variantConfirmed: event.target.checked })} />} />
                <FormControlLabel sx={{ mx: 0, mt: -1 }} label={<Typography variant="body2">برای این کالا مغایرت وجود دارد</Typography>}
                  control={<Checkbox size="small" checked={hasIssue} onChange={(event) => updateEvidence(index, { issue: event.target.checked ? 'damaged' : 'none' })} />} />
                <Collapse in={hasIssue} unmountOnExit>
                  <Stack spacing={1}>
                    <TextField select size="small" label="نوع مغایرت" value={item.issue}
                      onChange={(event) => updateEvidence(index, { issue: event.target.value as PackingEvidence['issue'] })} fullWidth>
                      <MenuItem value="damaged">کالا آسیب‌دیده است</MenuItem>
                      <MenuItem value="shortage">کسری تعداد دارد</MenuItem>
                      <MenuItem value="wrong_variant">واریانت متفاوت است</MenuItem>
                    </TextField>
                    <TextField size="small" type="number" label="تعداد بررسی‌شده" value={item.quantity}
                      onChange={(event) => updateEvidence(index, { quantity: Number(event.target.value) })} inputProps={{ min: 0, step: 1 }} fullWidth />
                    <TextField size="small" label="توضیح کوتاه، اختیاری" value={item.note}
                      onChange={(event) => updateEvidence(index, { note: event.target.value })} inputProps={{ maxLength: 250 }} fullWidth />
                  </Stack>
                </Collapse>
                <Stack direction={{ xs: 'column-reverse', sm: 'row' }} justifyContent="space-between" spacing={0.5}>
                  <Button size="small" onClick={() => setOpenLine(null)}>بستن</Button>
                  <Button variant="contained" size="small" disabled={pending || (!hasIssue && (!item.variantConfirmed || !item.unitWeightGrams))}
                    onClick={() => save(index)} startIcon={hasIssue ? undefined : <Check size={16} />}>
                    {hasIssue ? 'ثبت مغایرت' : 'تأیید و ثبت بررسی'}
                  </Button>
                </Stack>
              </Stack>
            </Collapse>
          </Box>;
        })}
      </Stack>

      {gifts.length ? <Stack spacing={0.25}>
        <Typography variant="subtitle2" fontWeight={700}>هدیه‌های سفارش</Typography>
        {gifts.map((item) => <FormControlLabel key={item.index} sx={{ mx: 0 }} label={<Typography variant="body2">{item.label}</Typography>}
          control={<Checkbox size="small" checked={item.done} disabled={pending} onChange={(_, checked) => change(item.index, checked)} />} />)}
      </Stack> : null}

      <Divider />
      <Stack spacing={0.25}>
        <Typography variant="subtitle2" fontWeight={700}>کنترل پایانی</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          {finalItems.map((item) => <FormControlLabel key={item.index} sx={{ mx: 0 }}
            label={<Typography variant="body2">{finalLabels[item.label] ?? item.label}</Typography>}
            control={<Checkbox size="small" checked={item.done} disabled={pending} onChange={(_, checked) => change(item.index, checked)} />} />)}
        </Box>
      </Stack>

      <Box sx={{ p: 1.25, border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }} spacing={1}>
          <Scale size={18} />
          <TextField size="small" type="number" label="وزن نهایی بسته، گرم" value={weight} onChange={(event) => setWeight(event.target.value)}
            inputProps={{ min: 0, step: 1 }} sx={{ flex: 1, minWidth: 0 }} />
          <Button variant="outlined" disabled={pending || !weight} onClick={() => save(0, true)}>ثبت وزن بسته</Button>
        </Stack>
      </Box>

      <Box>
        <Button size="small" color="inherit" startIcon={<ScanLine size={15} />} endIcon={showScan ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          onClick={() => setShowScan((value) => !value)}>اسکن شناسه کالا (اختیاری)</Button>
        <Collapse in={showScan} unmountOnExit>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1 }}>
            <TextField size="small" label="بارکد یا شناسه کالا" value={scan} onChange={(event) => setScan(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); scanItem(); } }} fullWidth />
            <Button variant="outlined" disabled={pending || !scan.trim()} onClick={scanItem}>تطبیق</Button>
          </Stack>
        </Collapse>
      </Box>

      {error ? <Alert severity="error">{error}</Alert> : null}
    </Stack>
  );
}
