import { planHandlers } from '../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  return planHandlers.handle(request, 'preview', (await context.params).projectId);
}
