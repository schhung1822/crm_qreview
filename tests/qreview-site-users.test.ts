import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/qreview/db", () => ({
  getDbPool: vi.fn(),
  queryRows: vi.fn(),
}));

import { queryRows } from "@/lib/qreview/db";
import { findSiteUserIdByEmail } from "@/lib/qreview/site-users";

const mockQueryRows = vi.mocked(queryRows);

beforeEach(() => {
  mockQueryRows.mockReset();
});

describe("findSiteUserIdByEmail", () => {
  it("doi chieu email CRM da duoc chuan hoa voi tai khoan website", async () => {
    mockQueryRows.mockResolvedValue([{ id: 42 }] as never);

    await expect(findSiteUserIdByEmail(" Admin@Example.COM ")).resolves.toBe(42);
    expect(mockQueryRows).toHaveBeenCalledWith(
      "SELECT id FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1",
      ["admin@example.com"]
    );
  });

  it("tra ve null khi khong co tai khoan website tuong ung", async () => {
    mockQueryRows.mockResolvedValue([]);

    await expect(findSiteUserIdByEmail("admin@example.com")).resolves.toBeNull();
  });

  it.each([null, undefined, "", "   "])(
    "khong truy van DB khi email rong: %s",
    async (email) => {
      await expect(findSiteUserIdByEmail(email)).resolves.toBeNull();
      expect(mockQueryRows).not.toHaveBeenCalled();
    }
  );

  it.each([0, -1, "khong-phai-id-so"])(
    "khong tra ve ID website khong hop le: %s",
    async (id) => {
      mockQueryRows.mockResolvedValue([{ id }] as never);

      await expect(findSiteUserIdByEmail("admin@example.com")).resolves.toBeNull();
    }
  );
});
