import { administrationHandlers } from '../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function POST(request: Request) {
  return administrationHandlers.handle(request, 'upsertUser');
}
export function GET(request: Request) {
  return administrationHandlers.handle(request, 'listUsers');
}
