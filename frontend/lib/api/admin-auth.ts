import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

function sameSecret(given: string, expected: string): boolean {
  // Hashing first makes both buffers the same length, which timingSafeEqual needs.
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Gate for operator-only routes. Returns a 401 response unless the request
 * carries `Authorization: Bearer <ADMIN_SECRET>`, and null when it does.
 *
 * The rule is the same in every environment. If ADMIN_SECRET is not set the
 * route is closed to everyone; no other secret is accepted in its place.
 */
export function requireAdminSecret(request: NextRequest): NextResponse | null {
  const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const adminSecret = process.env.ADMIN_SECRET;
  if (!adminSecret) {
    console.error('ADMIN_SECRET is not set; operator-only routes are closed');
    return unauthorized();
  }

  const header = request.headers.get('authorization') ?? '';
  const prefix = 'Bearer ';
  if (!header.startsWith(prefix)) return unauthorized();

  return sameSecret(header.slice(prefix.length), adminSecret) ? null : unauthorized();
}
