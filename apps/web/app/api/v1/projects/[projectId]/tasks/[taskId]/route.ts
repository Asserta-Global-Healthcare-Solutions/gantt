import { taskHandlers } from '../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  context: { params: Promise<{ projectId: string; taskId: string }> },
) {
  const params = await context.params;
  return taskHandlers.handle(request, 'get', params.projectId, params.taskId);
}
export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string; taskId: string }> },
) {
  const params = await context.params;
  return taskHandlers.handle(request, 'patch', params.projectId, params.taskId);
}
