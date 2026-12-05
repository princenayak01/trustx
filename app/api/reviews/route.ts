import { NextRequest, NextResponse } from 'next/server'
import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { auditLogs, documents, reviews, screenings } from '@/lib/db/schema'
import { requireUser } from '@/lib/auth'

export async function POST(request: NextRequest) {
  try {
    const reviewer = await requireUser()
    if (!['ADMIN', 'REVIEWER'].includes(reviewer.role)) {
      return NextResponse.json({ success:false, error:{ code:'FORBIDDEN', message:'Reviewer permissions required.' } }, { status:403, headers:{ 'Cache-Control':'private, no-store, max-age=0' } })
    }
    const body = await request.json()
    const screeningId = String(body.screeningId || '')
    const decision = String(body.decision || '').toUpperCase()
    const notes = body.notes ? String(body.notes).slice(0, 4000) : null
    if (!/^[0-9a-f-]{36}$/i.test(screeningId)) return NextResponse.json({ success:false, error:{ code:'INVALID_SCREENING', message:'A valid screeningId is required.' } }, { status:400 })
    if (!['APPROVE','REJECT','ESCALATE','REQUEST_REVERIFICATION'].includes(decision)) return NextResponse.json({ success:false, error:{ code:'INVALID_DECISION', message:'Unsupported review decision.' } }, { status:400 })
    const [screening] = await db.select({ screening: screenings }).from(screenings)
      .innerJoin(documents, eq(screenings.documentId, documents.id))
      .where(and(eq(screenings.id, screeningId), eq(documents.ownerId, reviewer.id), eq(screenings.requestedBy, reviewer.id))).limit(1)
    if (!screening) return NextResponse.json({ success:false, error:{ code:'NOT_FOUND', message:'Screening not found.' } }, { status:404 })
    const priority = screening.screening.riskLevel === 'CRITICAL' ? 'CRITICAL' : screening.screening.riskLevel === 'HIGH' ? 'HIGH' : 'NORMAL'
    const [review] = await db.insert(reviews).values({ screeningId, reviewerId:reviewer.id, decision, priority, notes }).returning()
    const nextStatus = decision === 'ESCALATE' || decision === 'REQUEST_REVERIFICATION' ? 'MANUAL_REVIEW' : 'COMPLETED'
    await db.update(screenings).set({ status:nextStatus }).where(and(eq(screenings.id, screeningId), eq(screenings.requestedBy, reviewer.id)))
    await db.insert(auditLogs).values({ userId:reviewer.id, action:`REVIEW_${decision}`, resourceType:'SCREENING', resourceId:screeningId, metadata:{ decision, priority } })
    return NextResponse.json({ success:true, data:{ review, status:nextStatus }, message:'Review decision recorded.' }, { status:201 })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to record review.'
    const unauthorized = message === 'Authentication required.'
    return NextResponse.json({ success:false, error:{ code:unauthorized ? 'UNAUTHORIZED' : 'REVIEW_FAILED', message:unauthorized ? 'Authentication required.' : 'Unable to record review.' } }, { status:unauthorized ? 401 : 400 })
  }
}

export async function GET() {
  try {
    const user = await requireUser()
    const rows = await db.select({ review: reviews }).from(reviews)
      .innerJoin(screenings, eq(reviews.screeningId, screenings.id))
      .innerJoin(documents, eq(screenings.documentId, documents.id))
      .where(and(eq(documents.ownerId, user.id), eq(screenings.requestedBy, user.id)))
      .orderBy(desc(reviews.createdAt))
    return NextResponse.json({ success:true, data:rows.map(row => row.review) }, { headers:{ 'Cache-Control':'private, no-store, max-age=0' } })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Reviews are temporarily unavailable.'
    const unauthorized = message === 'Authentication required.'
    return NextResponse.json({ success:false, error:{ code:unauthorized ? 'UNAUTHORIZED' : 'DATABASE_UNAVAILABLE', message:unauthorized ? 'Authentication required.' : 'Reviews are temporarily unavailable.' } }, { status:unauthorized ? 401 : 503 })
  }
}
