import { taskHandlers } from '../../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string; taskId: string }> },
) {
  const params = await context.params;
  return taskHandlers.handle(request, 'move', params.projectId, params.taskId);
}
