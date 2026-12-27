import type { Metadata } from 'next';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import ConnectTelegram from './connect';

export const metadata: Metadata = {
  title: 'اتصال حساب تلگرام',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
  await requireAuthenticatedUser('/telegram/connect' + (valid ? '?token=' + valid : ''));
  return <ConnectTelegram token={valid} />;
}
