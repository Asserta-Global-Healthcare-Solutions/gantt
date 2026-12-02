import { administrationHandlers } from '../../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function DELETE(
  request: Request,
  context: { params: Promise<{ teamId: string; userId: string }> },
) {
  const params = await context.params;
  return administrationHandlers.handle(request, 'removeTeamMember', params.teamId, params.userId);
}
