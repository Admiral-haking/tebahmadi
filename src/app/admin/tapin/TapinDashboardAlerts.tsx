import { Alert } from '@mui/material';
import { memo } from 'react';
import { formatJalali } from '@/lib/jalali';

type SyncHealth = {
  enabled: boolean;
  apiLastSuccessAt?: string | null;
  running?: boolean;
  lastSuccessAt?: string | null;
  lastResult: { error?: string; at: string; updated: number; checked?: number; failed?: number; durationMs?: number | null } | null;
};

export const TapinDashboardAlerts = memo(function TapinDashboardAlerts({
  error,
  warnings,
  syncHealth,
}: {
  error: string;
  warnings?: string[];
  syncHealth?: SyncHealth;
}) {
  return (
    <>
      {error ? <Alert severity="error">{error}</Alert> : null}
      {warnings?.length ? (
        <Alert severity="warning">
          برخی بخش‌های جانبی موقتاً پاسخ ندادند: {warnings.join('، ')}
        </Alert>
      ) : null}
      {syncHealth ? (
        <Alert
          severity={
            syncHealth.lastResult?.error || syncHealth.lastResult?.failed ? 'error' :
              !syncHealth.enabled || !syncHealth.lastSuccessAt || Date.now() - new Date(syncHealth.lastSuccessAt).getTime() > 15 * 60_000 ? 'warning' : 'success'
          }
        >
          همگام‌سازی خودکار: {syncHealth.enabled ? 'فعال' : 'غیرفعال'}
          {syncHealth.running ? ' · در حال اجرا' : ''}
          <div>آخرین اجرای موفق · {syncHealth.lastSuccessAt ? formatJalali(syncHealth.lastSuccessAt, {time:true}) : 'ثبت نشده'}</div>
          <div>آخرین پاسخ موفق تاپین · {syncHealth.apiLastSuccessAt ? formatJalali(syncHealth.apiLastSuccessAt, {time:true}) : 'ثبت نشده'}</div>
          {syncHealth.lastResult ? <div>
            آخرین اجرا · {formatJalali(syncHealth.lastResult.at, {time:true})} · بررسی {Number(syncHealth.lastResult.checked ?? 0).toLocaleString('fa-IR')} · تغییر {syncHealth.lastResult.updated.toLocaleString('fa-IR')} · خطا {Number(syncHealth.lastResult.failed ?? 0).toLocaleString('fa-IR')}
            {typeof syncHealth.lastResult.durationMs === 'number' && <> · مدت اجرا {(syncHealth.lastResult.durationMs / 1000).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} ثانیه</>}
          </div> : null}
          {syncHealth.enabled && (!syncHealth.lastSuccessAt || Date.now() - new Date(syncHealth.lastSuccessAt).getTime() > 15 * 60_000)
            ? <div>اجرای زمان‌بندی‌شده را در سرور بررسی کنید.</div> : null}
          {syncHealth.lastResult?.error ? ` — ${syncHealth.lastResult.error}` : ''}
        </Alert>
      ) : null}
    </>
  );
});
