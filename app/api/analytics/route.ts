import { NextResponse } from 'next/server'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'

export async function GET() {
  try {
    const user = await requireUser()
    const [summary] = await db.execute(sql`
      select
        count(*)::int as total,
        count(*) filter (where s.risk_level = 'LOW')::int as low,
        count(*) filter (where s.risk_level = 'MEDIUM')::int as medium,
        count(*) filter (where s.risk_level = 'HIGH')::int as high,
        count(*) filter (where s.risk_level = 'CRITICAL')::int as critical,
        count(*) filter (where s.status = 'MANUAL_REVIEW')::int as manual_reviews,
        coalesce(round(avg(s.risk_score)::numeric, 1), 0)::float as average_score
      from screenings s
      inner join documents d on d.id = s.document_id
      where d.owner_id = ${user.id} and s.requested_by = ${user.id}
    `)
    const daily = await db.execute(sql`
      select date_trunc('day', s.created_at)::date as day, count(*)::int as screened,
        count(*) filter (where s.status = 'MANUAL_REVIEW')::int as flagged
      from screenings s
      inner join documents d on d.id = s.document_id
      where d.owner_id = ${user.id} and s.requested_by = ${user.id}
        and s.created_at >= now() - interval '30 days'
      group by 1 order by 1
    `)
    return NextResponse.json({ success: true, data: { summary, daily }, message: 'Analytics loaded' })
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'Authentication required.'
    return NextResponse.json({ success: false, error: { code: unauthorized ? 'UNAUTHORIZED' : 'DATABASE_UNAVAILABLE', message: unauthorized ? 'Authentication required.' : 'Analytics are temporarily unavailable.' } }, { status: unauthorized ? 401 : 503 })
  }
}
