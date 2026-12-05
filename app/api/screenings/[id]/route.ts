import { NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { documents, screenings, ocrResults, forensicResults, validationResults, riskFactors } from '@/lib/db/schema'
import { requireUser } from '@/lib/auth'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser()
    const { id } = await params
    const [screening] = await db.select({ screening: screenings, document: documents })
      .from(screenings)
      .innerJoin(documents, eq(screenings.documentId, documents.id))
      .where(and(eq(screenings.id, id), eq(documents.ownerId, user.id), eq(screenings.requestedBy, user.id)))
      .limit(1)
    if (!screening) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: 'Screening not found.' } }, { status: 404 })

    const [ocr, forensic, validation, factors] = await Promise.all([
      db.select().from(ocrResults).where(eq(ocrResults.screeningId, id)).limit(1),
      db.select().from(forensicResults).where(eq(forensicResults.screeningId, id)).limit(1),
      db.select().from(validationResults).where(eq(validationResults.screeningId, id)).limit(1),
      db.select().from(riskFactors).where(eq(riskFactors.screeningId, id)),
    ])
    return NextResponse.json({ success: true, data: { ...screening, ocr: ocr[0] ?? null, forensic: forensic[0] ?? null, validation: validation[0] ?? null, factors }, message: 'Screening detail loaded' })
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'Authentication required.'
    return NextResponse.json({ success: false, error: { code: unauthorized ? 'UNAUTHORIZED' : 'DATABASE_UNAVAILABLE', message: unauthorized ? 'Authentication required.' : 'Screening detail is temporarily unavailable.' } }, { status: unauthorized ? 401 : 503 })
  }
}
