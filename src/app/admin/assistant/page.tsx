import { buildAdminMetadata } from '@/lib/admin-metadata';
import AssistantPanel from './AssistantPanel';

export async function generateMetadata() {
  return buildAdminMetadata('دستیار فروشگاه');
}

export default async function Page({ searchParams }: { searchParams?: Promise<{ plan?: string }> }) {
  const params = await searchParams;
  return <AssistantPanel initialPlanId={params?.plan} />;
}
