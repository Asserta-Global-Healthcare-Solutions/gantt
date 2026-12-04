import { calendarHandlers } from '../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ calendarId: string }> }) {
  return calendarHandlers.handle(request, 'publish', (await context.params).calendarId);
}
