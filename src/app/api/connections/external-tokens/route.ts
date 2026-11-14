import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import { listExternalTokens } from '@/lib/store/external-tokens';

export const dynamic = 'force-dynamic';

// GET /api/connections/external-tokens → các nguồn token trong bảng ApiToken (đã che, không lộ refresh token).
export async function GET() {
  const g = await guard('connections:manage');
  if ('response' in g) return g.response;
  try {
    return NextResponse.json({ tokens: await listExternalTokens() });
  } catch (error) {
    console.error(
      '[connections] list external tokens failed:',
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { tokens: [], error: 'Không đọc được bảng ApiToken' },
      { status: 500 },
    );
  }
}
