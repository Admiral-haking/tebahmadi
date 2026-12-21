'use client';

import { useState } from 'react';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import type { InvoiceRow } from '../accounting-types';

export default function InvoiceWarehouseReceipt({ invoice, onChange }: { invoice: InvoiceRow; onChange: () => void }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  return <Box component="details" sx={{ mt: 2 }}>
    <summary>ثبت دریافت مرجوعی در انبار</summary>
    <Typography variant="body2" sx={{ my: 1 }}>مقدار تجمعی دریافت‌شده را در واحد فاکتور وارد کنید. ثبت دریافت، موجودی را افزایش می‌دهد و بازپرداخت وجه جداگانه انجام می‌شود.</Typography>
    {invoice.lines.map((line, index) => <Stack key={index} component="form" direction="row" spacing={1}
      useFlexGap flexWrap="wrap" alignItems="center" sx={{ my: 1 }}
      onSubmit={async event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (!confirm('دریافت کالا و افزایش موجودی ثبت شود؟')) return;
        setBusy(index); setMessage('');
        try {
          const response = await fetch('/api/admin/orders/receive', { method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ order: invoice.id, index, target: Number(data.get('target')) }),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? 'ثبت دریافت ناموفق بود.');
          setMessage('دریافت در انبار ثبت شد.'); onChange();
        } catch (error) { setMessage(error instanceof Error ? error.message : 'ثبت دریافت ناموفق بود.'); }
        finally { setBusy(null); }
      }}>
      <Typography variant="body2">{line.title} · {line.unit ?? 'عدد'} · دریافت {line.receivedQty} از {line.orderedQty}</Typography>
      <TextField name="target" label="مقدار تجمعی" type="number" size="small" required
        defaultValue={line.receivedQty || ''} disabled={line.receivedQty >= line.orderedQty}
        slotProps={{ htmlInput: { min: line.receivedQty || undefined, max: line.orderedQty, step: line.priceModel === 'fixed' ? 1 : 'any' } }} />
      <Button type="submit" disabled={busy !== null || line.receivedQty >= line.orderedQty}>ثبت دریافت</Button>
    </Stack>)}
    <Typography role="status" variant="body2">{message}</Typography>
  </Box>;
}
