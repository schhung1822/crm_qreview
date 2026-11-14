import { NextResponse } from 'next/server';
import { guard } from '@/lib/auth/current';
import {
  createDriveLink,
  deleteDriveLink,
  DriveLinkNotFoundError,
  listDriveLinks,
  updateDriveLink,
  validateDriveLinkInput,
} from '@/lib/store/drive-links';

export const dynamic = 'force-dynamic';

function errorResponse(error: unknown) {
  if (error instanceof DriveLinkNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  const message = error instanceof Error ? error.message : 'Không thể xử lý link Drive.';
  return NextResponse.json({ error: message }, { status: 400 });
}

export async function GET(request: Request) {
  const auth = await guard('content:write');
  if ('response' in auth) return auth.response;

  const query = new URL(request.url).searchParams.get('q') ?? '';
  try {
    const links = await listDriveLinks(query);
    return NextResponse.json({ links });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  const auth = await guard('content:write');
  if ('response' in auth) return auth.response;

  try {
    const input = validateDriveLinkInput(await request.json());
    const link = await createDriveLink(input);
    return NextResponse.json({ link }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await guard('content:write');
  if ('response' in auth) return auth.response;

  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object')
      throw new Error('Dữ liệu link Drive không hợp lệ.');
    const record = body as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    if (!id) throw new Error('Thiếu mã link Drive.');
    const input = validateDriveLinkInput(body);
    const link = await updateDriveLink(id, input);
    return NextResponse.json({ link });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await guard('content:write');
  if ('response' in auth) return auth.response;

  const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
  if (!id) return NextResponse.json({ error: 'Thiếu mã link Drive.' }, { status: 400 });

  try {
    await deleteDriveLink(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
