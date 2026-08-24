import "server-only";

import type { RowDataPacket } from "mysql2/promise";

import { getDbPool, queryRows } from "@/lib/qreview/db";

/**
 * Cac tien ich lam viec voi TAI KHOAN CUA WEBSITE Qreview (bang `users` trong
 * CSDL `qreview`) — hoan toan tach biet voi tai khoan dang nhap CRM.
 *
 * Nguoi quan tri dang nhap bang tai khoan CRM; nhung thu ho quan ly o man hinh
 * "Người dùng" lai la doc gia cua website. Hai he tai khoan nay khong lien quan
 * nhau, va file nay chi phuc vu he thu hai.
 */

/**
 * Danh sach email duoc cap quyen admin TREN WEBSITE qua bien moi truong:
 *   QREVIEW_ADMIN_EMAILS="sep@congty.vn, ky-thuat@congty.vn"
 *
 * Man hinh quan ly nguoi dung doc danh sach nay de khong cho ha quyen mot tai
 * khoan von duoc cap admin boi cau hinh — thao tac do se khong co tac dung
 * that su va chi lam nguoi dung bo i roi.
 */
function getAdminEmailsFromEnv() {
  return (process.env.QREVIEW_ADMIN_EMAILS ?? process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined) {
  if (!email) {
    return false;
  }

  return getAdminEmailsFromEnv().includes(email.trim().toLowerCase());
}

type SiteUserIdRow = RowDataPacket & {
  id: number | string;
};

/**
 * Tim ID so cua tai khoan WEBSITE theo email CRM dang thao tac.
 *
 * Hai he tai khoan la doc lap: ID CRM co dang `usr_...`, con cac cot nhu
 * `posts.author_id` lien ket toi `users.id` kieu so cua website. Neu email CRM
 * khong co tai khoan website tuong ung thi tra ve null de cac cot nullable van
 * luu duoc ban ghi, thay vi chen nham ID chuoi va lam MySQL tra 500.
 */
export async function findSiteUserIdByEmail(
  email: string | null | undefined
): Promise<number | null> {
  const normalizedEmail = email?.trim().toLowerCase();

  if (!normalizedEmail) {
    return null;
  }

  const rows = await queryRows<SiteUserIdRow>(
    "SELECT id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1",
    [normalizedEmail]
  );
  const userId = Number(rows[0]?.id);

  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

/** Xoa toan bo phien cua mot tai khoan website (khoa tai khoan, doi vai tro...). */
export async function destroyAllSessionsForUser(userId: string) {
  await getDbPool().query("DELETE FROM user_sessions WHERE user_id = ?", [userId]);
}
