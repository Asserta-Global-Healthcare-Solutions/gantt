import { administrationHandlers } from '../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ userId: string }> }) {
  const params = await context.params;
  return administrationHandlers.handle(request, 'revokeUserSessions', params.userId);
}
