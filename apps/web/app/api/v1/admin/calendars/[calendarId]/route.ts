import { calendarHandlers } from '../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: { params: Promise<{ calendarId: string }> }) {
  return calendarHandlers.handle(request, 'get', (await context.params).calendarId);
}
