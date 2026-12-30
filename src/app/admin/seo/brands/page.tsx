import { buildAdminMetadata } from '@/lib/admin-metadata';
import BrandEditor from './brand-editor';

export async function generateMetadata() {
  return buildAdminMetadata('سئوی برندها');
}

export default function Page() {
  return <BrandEditor />;
}
