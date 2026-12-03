import { projectHandlers } from '../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  return projectHandlers.handle(request, 'list');
}
export async function POST(request: Request) {
  return projectHandlers.handle(request, 'create');
}
