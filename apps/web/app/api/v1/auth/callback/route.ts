import { authHandlers } from '../../../../../server/auth/runtime.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = authHandlers.callback;
