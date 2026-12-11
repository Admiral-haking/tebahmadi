'use client';

import { Box, Card, CardContent, LinearProgress, Stack, Typography } from '@mui/material';
import PaidRoundedIcon from '@mui/icons-material/PaidRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';

import { formatToman, STATUS_LABELS, STATUS_COLORS, type InvoiceStatus } from '../constants';

export interface StatusMetric {
  status: InvoiceStatus;
  count: number;
  revenue: number;
}

interface OrderMetricsProps {
  totalCount: number;
  metrics: StatusMetric[];
}

export default function OrderMetrics({ totalCount, metrics }: OrderMetricsProps) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
          lg: 'repeat(5, minmax(0, 1fr))',
        },
        gap: { xs: 1, sm: 1.25 },
      }}
    >
      {metrics.map((metric) => {
        const { bg, color, border } = STATUS_COLORS[metric.status];
        const share = totalCount > 0 ? Math.round((metric.count / totalCount) * 100) : 0;
        return (
          <Box key={metric.status} sx={{ minWidth: 0 }}>
            <Card
              variant="outlined"
              sx={{
                height: '100%',
                borderColor: border,
                bgcolor: bg,
                borderRadius: 2,
              }}
            >
              <CardContent sx={{ p: { xs: 1.5, lg: 1.75 }, '&:last-child': { pb: { xs: 1.5, lg: 1.75 } } }}>
                <Stack spacing={1.1}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1}>
                    <Typography
                      variant="body2"
                      sx={{ color, fontWeight: 750, minWidth: 0, overflowWrap: 'anywhere' }}
                    >
                      {STATUS_LABELS[metric.status]}
                    </Typography>
                    <Typography variant="h6" sx={{ fontWeight: 850, color, flexShrink: 0 }}>
                      {metric.count.toLocaleString('fa-IR')}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" sx={{ color: `${color}CC` }}>
                    {formatToman(metric.revenue)}
                  </Typography>
                  <LinearProgress
                    variant="determinate"
                    value={share}
                    sx={{
                      height: 4,
                      borderRadius: 999,
                      bgcolor: `${color}22`,
                      '& .MuiLinearProgress-bar': {
                        bgcolor: color,
                        borderRadius: 999,
                      },
                    }}
                  />
                  <Typography variant="caption" sx={{ color: `${color}CC` }}>
                    {`سهم ${share.toLocaleString('fa-IR')}٪ از سفارش‌ها`}
                  </Typography>
                </Stack>
              </CardContent>
            </Card>
          </Box>
        );
      })}
    </Box>
  );
}
