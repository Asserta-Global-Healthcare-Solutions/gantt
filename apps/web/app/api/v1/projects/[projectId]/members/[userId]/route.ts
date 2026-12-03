import { projectHandlers } from '../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function DELETE(
  request: Request,
  context: { params: Promise<{ projectId: string; userId: string }> },
) {
  const params = await context.params;
  return projectHandlers.handle(request, 'removeMember', params.projectId, params.userId);
}
