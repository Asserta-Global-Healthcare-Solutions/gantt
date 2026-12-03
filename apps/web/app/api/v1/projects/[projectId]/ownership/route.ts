import { projectHandlers } from '../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const params = await context.params;
  return projectHandlers.handle(request, 'transferOwnership', params.projectId);
}
