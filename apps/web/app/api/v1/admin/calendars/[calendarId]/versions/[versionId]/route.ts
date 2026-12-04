import { calendarHandlers } from '../../../../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(
  request: Request,
  context: { params: Promise<{ calendarId: string; versionId: string }> },
) {
  const { calendarId, versionId } = await context.params;
  return calendarHandlers.handle(request, 'getVersion', calendarId, versionId);
}
