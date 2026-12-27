'use client';

import Link from 'next/link';
import { Chip, Stack } from '@mui/material';

import { STATUS_COLORS, STATUS_FILTERS, STATUS_LABELS, type InvoiceStatus } from '../constants';

interface StatusFilterChipsProps {
  currentStatus: 'all' | InvoiceStatus;
  query?: string;
  filters?: string;
  counts?: Partial<Record<InvoiceStatus, number>>;
  totalCount?: number;
}

function buildHref(status: 'all' | InvoiceStatus, query?: string, filters?: string) {
  const params = new URLSearchParams(filters);
  params.delete('status');
  if (query) {
    params.set('q', query);
  }
  if (status !== 'all') {
    params.set('status', status);
  }
  params.set('page', '1');
  const queryString = params.toString();
  return queryString ? `/admin/orders?${queryString}` : '/admin/orders';
}

export default function StatusFilterChips({ currentStatus, query, filters, counts, totalCount }: StatusFilterChipsProps) {
  return (
    <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ minWidth: 0 }}>
      {STATUS_FILTERS.map((option) => {
        const count = option.value === 'all' ? totalCount : counts?.[option.value];
        const label = count === undefined
          ? option.label
          : `${option.label} (${count.toLocaleString('fa-IR')})`;
        if (option.value === 'all') {
          return (
            <Chip
              key={option.value}
              label={label}
              component={Link}
              href={buildHref(option.value, query, filters)}
              clickable
              color={currentStatus === 'all' ? 'primary' : 'default'}
              variant={currentStatus === 'all' ? 'filled' : 'outlined'}
              sx={{ height: 36, fontWeight: currentStatus === 'all' ? 800 : 600 }}
            />
          );
        }

        const { bg, color, border } = STATUS_COLORS[option.value];
        const active = currentStatus === option.value;

        return (
          <Chip
            key={option.value}
            label={label}
            component={Link}
            href={buildHref(option.value, query, filters)}
            clickable
            sx={{
              bgcolor: active ? color : bg,
              color: active ? '#fff' : color,
              border: '1px solid',
              borderColor: active ? color : border,
              fontWeight: active ? 700 : 500,
              height: 36,
            }}
          />
        );
      })}
    </Stack>
  );
}
