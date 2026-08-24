import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  guardAdminRequest: vi.fn(),
  readAdminBody: vi.fn(),
  poolQuery: vi.fn(),
  queryRows: vi.fn(),
  findSiteUserIdByEmail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/qreview/api-security", () => ({
  sanitizeAssetUrl: (value: unknown) => String(value ?? "").trim() || null,
  sanitizeText: (value: unknown, maxLength: number) => {
    const text = String(value ?? "").trim();
    return text ? text.slice(0, maxLength) : null;
  },
  serverErrorResponse: (_context: string, _error: unknown, message: string) =>
    Response.json({ error: message }, { status: 500 }),
}));
vi.mock("@/lib/qreview/api", () => ({
  badRequest: (message: string) => Response.json({ error: message }, { status: 400 }),
  guardAdminRequest: mocks.guardAdminRequest,
  notFound: (message: string) => Response.json({ error: message }, { status: 404 }),
  readAdminBody: mocks.readAdminBody,
  slugifyVietnamese: (value: string) => value.trim().toLowerCase().replace(/\s+/g, "-"),
  toFlag: (value: unknown) => (value ? 1 : 0),
  toIsoDate: (value: unknown) => (value ? new Date(String(value)).toISOString() : null),
  toPositiveInt: (value: unknown) => (/^\d+$/.test(String(value)) ? String(value) : null),
  translateDbError: () => null,
}));
vi.mock("@/lib/qreview/db", () => ({
  getDbPool: () => ({ query: mocks.poolQuery }),
  queryRows: mocks.queryRows,
}));
vi.mock("@/lib/qreview/post-content", () => ({
  sanitizePostContent: (value: unknown) => String(value ?? ""),
}));
vi.mock("@/lib/qreview/site-users", () => ({
  findSiteUserIdByEmail: mocks.findSiteUserIdByEmail,
}));

import { POST } from "@/app/api/qreview/posts/route";

const actor = {
  response: null,
  actorId: "usr_0123456789abcdef",
  actorEmail: "admin@example.com",
};

const payload = {
  title: "Bai viet moi",
  slug: "bai-viet-moi",
  type: "article",
  excerpt: "Mo ta ngan",
  content: "<p>Noi dung</p>",
  status: "draft",
  isFeatured: false,
  products: [],
};

const insertedPost = {
  id: 17,
  title: payload.title,
  slug: payload.slug,
  type: payload.type,
  excerpt: payload.excerpt,
  cover_image: null,
  author_id: null,
  status_: payload.status,
  is_featured: 0,
  view_count: 0,
  seo_title: payload.title,
  seo_description: payload.excerpt,
  product_count: 0,
  published_at: null,
  create_time: null,
  update_time: null,
  author_name: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.guardAdminRequest.mockResolvedValue(actor);
  mocks.readAdminBody.mockResolvedValue({ error: null, data: payload });
  mocks.poolQuery.mockResolvedValueOnce([{ insertId: insertedPost.id }]);
  mocks.poolQuery.mockResolvedValueOnce([{}]);
  mocks.queryRows.mockResolvedValue([insertedPost]);
});

async function createPost() {
  return POST(
    new Request("http://localhost:3000/api/qreview/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

describe("POST /api/qreview/posts", () => {
  it("ghi ID so cua tai khoan website thay cho ID chuoi cua CRM", async () => {
    mocks.findSiteUserIdByEmail.mockResolvedValue(42);

    const response = await createPost();
    const insertParams = mocks.poolQuery.mock.calls[0][1] as unknown[];

    expect(response.status).toBe(201);
    expect(mocks.findSiteUserIdByEmail).toHaveBeenCalledWith(actor.actorEmail);
    expect(insertParams[6]).toBe(42);
    expect(insertParams).not.toContain(actor.actorId);
  });

  it("van tao bai voi author_id null khi CRM email chua co tren website", async () => {
    mocks.findSiteUserIdByEmail.mockResolvedValue(null);

    const response = await createPost();
    const insertParams = mocks.poolQuery.mock.calls[0][1] as unknown[];

    expect(response.status).toBe(201);
    expect(insertParams[6]).toBeNull();
  });
});
