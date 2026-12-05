import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'

export const runtime = 'nodejs'

/**
 * Database bootstrap is intentionally disabled for regular users.
 * Schema changes must be applied through reviewed migrations, not a public API.
 */
export async function POST() {
  try {
    const user = await requireUser()
    if (user.role !== 'ADMIN') {
      return NextResponse.json(
        { success: false, error: { code: 'FORBIDDEN', message: 'Administrator access required.' } },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      { success: false, error: { code: 'BOOTSTRAP_DISABLED', message: 'Runtime database bootstrap is disabled. Apply reviewed database migrations instead.' } },
      { status: 410, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'Authentication required.'
    return NextResponse.json(
      { success: false, error: { code: unauthorized ? 'UNAUTHORIZED' : 'BOOTSTRAP_UNAVAILABLE', message: unauthorized ? 'Authentication required.' : 'Database bootstrap is unavailable.' } },
      { status: unauthorized ? 401 : 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
