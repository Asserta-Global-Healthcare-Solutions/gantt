import { taskHandlers } from '../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const params = await context.params;
  return taskHandlers.handle(request, 'list', params.projectId);
}
