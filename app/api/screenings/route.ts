import { NextRequest, NextResponse } from 'next/server'
import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/lib/db'
import { documents, screenings } from '@/lib/db/schema'
import { requireUser } from '@/lib/auth'

const createScreeningSchema = z.object({
  originalFilename: z.string().min(1).max(255),
  mimeType: z.enum(['application/pdf', 'image/jpeg', 'image/png']),
  fileSize: z.number().int().positive().max(10 * 1024 * 1024),
  documentType: z.string().min(1).max(80),
})

export async function GET() {
  try {
    const user = await requireUser()
    const rows = await db.select({ screening: screenings, document: documents })
      .from(screenings)
      .innerJoin(documents, and(eq(screenings.documentId, documents.id), eq(documents.ownerId, user.id)))
      .where(eq(screenings.requestedBy, user.id))
      .orderBy(desc(screenings.createdAt))
      .limit(50)
    return NextResponse.json({ success: true, data: rows, message: 'Screenings loaded' })
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'Authentication required.'
    return NextResponse.json({ success: false, error: { code: unauthorized ? 'UNAUTHORIZED' : 'DATABASE_UNAVAILABLE', message: unauthorized ? 'Authentication required.' : 'Screenings are temporarily unavailable.' } }, { status: unauthorized ? 401 : 503 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser()
    const payload = createScreeningSchema.parse(await request.json())
    const [document] = await db.insert(documents).values({
      ownerId: user.id,
      originalFilename: payload.originalFilename,
      storedFilename: crypto.randomUUID(),
      mimeType: payload.mimeType,
      fileSize: payload.fileSize,
      documentType: payload.documentType,
      fileHash: 'pending',
      storageKey: `private/${crypto.randomUUID()}`,
    }).returning()
    const [screening] = await db.insert(screenings).values({ documentId: document.id, requestedBy: user.id }).returning()
    return NextResponse.json({ success: true, data: { document, screening }, message: 'Screening queued' }, { status: 201 })
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === 'Authentication required.'
    const invalid = error instanceof z.ZodError
    return NextResponse.json({ success: false, error: { code: unauthorized ? 'UNAUTHORIZED' : invalid ? 'INVALID_SCREENING' : 'SCREENING_FAILED', message: unauthorized ? 'Authentication required.' : invalid ? 'Invalid screening payload.' : 'Unable to queue screening.' } }, { status: unauthorized ? 401 : invalid ? 400 : 503 })
  }
}
