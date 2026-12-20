const secret = (process.env.SYNC_CRON_SECRET || process.env.CRON_SECRET || '').trim();
if (!secret) {
  console.error('Tapin status sync is not configured: no cron secret is available.');
  process.exit(1);
}

const endpoint = 'http://127.0.0.1:3210/api/sync/tapin-status';
try {
  const response = await fetch(endpoint, {
    headers: { authorization: `Bearer ${secret}`, accept: 'application/json' },
    signal: AbortSignal.timeout(125_000),
  });
  if (!response.ok) {
    throw new Error(`sync endpoint returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.status !== 'succeeded') {
    throw new Error('sync endpoint did not confirm a successful run');
  }

  const result = payload.result ?? {};
  console.log(
    `Tapin status sync completed: checked=${Number(result.checked) || 0}, updated=${Number(result.updated) || 0}, failed=${Number(result.failed) || 0}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Tapin status sync failed.');
  process.exitCode = 1;
}
