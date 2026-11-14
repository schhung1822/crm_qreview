import { randomBytes } from 'node:crypto';
import { prisma } from '../prisma';

type DriveTableShape = 'drive_id' | 'legacy_drvie_id';

interface DriveColumnRow {
  Field: string;
}

interface RawDriveLinkRow {
  id: string | number | bigint;
  title: string | null;
  url: string | null;
}

let tableShapePromise: Promise<DriveTableShape> | undefined;

export interface DriveLinkRecord {
  id: string;
  title: string;
  url: string;
}

export interface DriveLinkInput {
  title: string;
  url: string;
}

export class DriveLinkNotFoundError extends Error {
  constructor() {
    super('Không tìm thấy link Drive.');
    this.name = 'DriveLinkNotFoundError';
  }
}

export function validateDriveLinkInput(value: unknown): DriveLinkInput {
  if (!value || typeof value !== 'object') {
    throw new Error('Dữ liệu link Drive không hợp lệ.');
  }

  const input = value as Record<string, unknown>;
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const url = typeof input.url === 'string' ? input.url.trim() : '';

  if (!title) throw new Error('Vui lòng nhập tiêu đề.');
  if (title.length > 255) throw new Error('Tiêu đề không được dài quá 255 ký tự.');
  if (!url) throw new Error('Vui lòng nhập link Drive.');
  if (url.length > 4096) throw new Error('Link Drive quá dài.');

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Link Drive không đúng định dạng URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Link Drive phải bắt đầu bằng http:// hoặc https://.');
  }

  return { title, url: parsed.toString() };
}

async function getDriveTableShape(): Promise<DriveTableShape> {
  tableShapePromise ??= prisma
    .$queryRawUnsafe<DriveColumnRow[]>('SHOW COLUMNS FROM drive')
    .then((columns) => {
      const names = new Set(columns.map((column) => column.Field));
      if (names.has('drive_id')) return 'drive_id';
      // Một số database local cũ dùng khóa số `id` và từng đặt nhầm tên `drvie_id`.
      // Giữ nhánh tương thích để môi trường phát triển không cần sửa/xóa dữ liệu cũ.
      if (names.has('id') && names.has('drvie_id')) return 'legacy_drvie_id';
      throw new Error('Bảng drive không có cấu trúc được hỗ trợ.');
    });
  return tableShapePromise;
}

function normalizeRows(rows: RawDriveLinkRow[]): DriveLinkRecord[] {
  return rows
    .map((row) => ({
      id: String(row.id),
      title: row.title?.trim() ?? '',
      url: row.url?.trim() ?? '',
    }))
    .filter((row) => row.title && row.url);
}

function legacyNumericId(id: string): bigint {
  if (!/^\d+$/.test(id)) throw new DriveLinkNotFoundError();
  return BigInt(id);
}

export async function listDriveLinks(search = ''): Promise<DriveLinkRecord[]> {
  const query = search.trim().slice(0, 200);
  const pattern = `%${query}%`;
  const shape = await getDriveTableShape();
  if (shape === 'drive_id') {
    const rows = query
      ? await prisma.$queryRaw<RawDriveLinkRow[]>`
          SELECT drive_id AS id, title, url
          FROM drive
          WHERE title LIKE ${pattern} OR url LIKE ${pattern}
          ORDER BY title ASC, drive_id ASC
        `
      : await prisma.$queryRaw<RawDriveLinkRow[]>`
          SELECT drive_id AS id, title, url
          FROM drive
          ORDER BY title ASC, drive_id ASC
        `;
    return normalizeRows(rows);
  }

  const rows = query
    ? await prisma.$queryRaw<RawDriveLinkRow[]>`
        SELECT CAST(id AS CHAR) AS id, title, url
        FROM drive
        WHERE title IS NOT NULL AND url IS NOT NULL
          AND (title LIKE ${pattern} OR url LIKE ${pattern})
        ORDER BY title ASC, id ASC
      `
    : await prisma.$queryRaw<RawDriveLinkRow[]>`
        SELECT CAST(id AS CHAR) AS id, title, url
        FROM drive
        WHERE title IS NOT NULL AND url IS NOT NULL
        ORDER BY title ASC, id ASC
      `;
  return normalizeRows(rows);
}

export async function createDriveLink(input: DriveLinkInput): Promise<DriveLinkRecord> {
  const storageId = `drv_${randomBytes(16).toString('hex')}`;
  const shape = await getDriveTableShape();
  if (shape === 'drive_id') {
    await prisma.$executeRaw`
      INSERT INTO drive (drive_id, title, url)
      VALUES (${storageId}, ${input.title}, ${input.url})
    `;
    return { id: storageId, ...input };
  }

  await prisma.$executeRaw`
    INSERT INTO drive (drvie_id, title, url)
    VALUES (${storageId}, ${input.title}, ${input.url})
  `;
  const rows = await prisma.$queryRaw<RawDriveLinkRow[]>`
    SELECT CAST(id AS CHAR) AS id, title, url
    FROM drive
    WHERE drvie_id = ${storageId}
    ORDER BY id DESC
    LIMIT 1
  `;
  const [created] = normalizeRows(rows);
  if (!created) throw new Error('Không thể đọc lại link Drive vừa tạo.');
  return created;
}

export async function updateDriveLink(
  id: string,
  input: DriveLinkInput,
): Promise<DriveLinkRecord> {
  const shape = await getDriveTableShape();
  if (shape === 'drive_id') {
    await prisma.$executeRaw`
      UPDATE drive SET title = ${input.title}, url = ${input.url}
      WHERE drive_id = ${id}
    `;
    const rows = await prisma.$queryRaw<RawDriveLinkRow[]>`
      SELECT drive_id AS id, title, url FROM drive WHERE drive_id = ${id} LIMIT 1
    `;
    const [record] = normalizeRows(rows);
    if (!record) throw new DriveLinkNotFoundError();
    return record;
  }

  const numericId = legacyNumericId(id);
  await prisma.$executeRaw`
    UPDATE drive SET title = ${input.title}, url = ${input.url}
    WHERE id = ${numericId}
  `;
  const rows = await prisma.$queryRaw<RawDriveLinkRow[]>`
    SELECT CAST(id AS CHAR) AS id, title, url FROM drive WHERE id = ${numericId} LIMIT 1
  `;
  const [record] = normalizeRows(rows);
  if (!record) throw new DriveLinkNotFoundError();
  return record;
}

export async function deleteDriveLink(id: string): Promise<void> {
  const shape = await getDriveTableShape();
  const deleted =
    shape === 'drive_id'
      ? await prisma.$executeRaw`DELETE FROM drive WHERE drive_id = ${id}`
      : await prisma.$executeRaw`DELETE FROM drive WHERE id = ${legacyNumericId(id)}`;
  if (!deleted) throw new DriveLinkNotFoundError();
}
