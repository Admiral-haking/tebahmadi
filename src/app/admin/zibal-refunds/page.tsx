import { redirect } from 'next/navigation';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import ZibalRefunds from './ZibalRefunds';

export default async function Page({ searchParams }: { searchParams: Promise<{ invoiceId?: string }> }) {
  const user = await requireAuthenticatedUser('/admin/zibal-refunds');
  if (!user?.roles.includes('admin')) redirect('/admin');
  const { invoiceId } = await searchParams;
  return <ZibalRefunds invoiceId={invoiceId && /^[a-f0-9]{24}$/.test(invoiceId) ? invoiceId : ''} />;
}
