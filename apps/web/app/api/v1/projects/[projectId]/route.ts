import { projectHandlers } from '../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const params = await context.params;
  return projectHandlers.handle(request, 'get', params.projectId);
}
export async function PATCH(request: Request, context: { params: Promise<{ projectId: string }> }) {
  const params = await context.params;
  return projectHandlers.handle(request, 'patch', params.projectId);
}
