import type { NextRequest } from 'next/server';
import { HttpError, requirePermission } from '@/lib/auth';

export async function requireAssistantAdmin(request: NextRequest) {
  const user = await requirePermission(request, 'users:write');
  if (!user.roles?.includes('admin')) throw new HttpError(403, 'Assistant administration requires an admin role.');
  return user;
}
