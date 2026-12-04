import { calendarHandlers } from '../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return calendarHandlers.handle(request, 'list');
}
export function POST(request: Request) {
  return calendarHandlers.handle(request, 'create');
}
