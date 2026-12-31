import { NextResponse } from 'next/server';
import { testConnection } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Health check endpoint. Public, so it reports status and nothing else.
 *
 * GET /api/health
 */
export async function GET() {
  let healthy = false;
  try {
    healthy = await testConnection();
  } catch {
    healthy = false;
  }

  return NextResponse.json({ status: healthy ? 'ok' : 'error' }, { status: healthy ? 200 : 503 });
}
