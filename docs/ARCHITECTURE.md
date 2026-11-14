# Architecture — SEO-GEO Platform

Tài liệu kiến trúc chi tiết. Đọc cùng [CLAUDE.md](../CLAUDE.md).

## Tổng quan

Next.js full-stack app. UI Polaris (kiểu Shopify, font Inter). Logic nghiệp vụ tách
thành các module trong `src/lib`. Lịch đăng được worker polling gọi qua API nội bộ.

```
Browser (Polaris UI)
      │  Server Components / fetch
      ▼
Next.js Route Handlers (src/app/api)
      ├──► Prisma ──► MySQL CRM
      ├──► mysql2 ──► MySQL website Qreview
      ├──► src/lib/ai (nhiều provider HTTP)
      ├──► src/lib/keywords (DataForSEO)
      ├──► src/lib/seo / src/lib/geo (scoring)
      └──► src/lib/cms (WordPress / Wix)
                    ▲
                    └── scripts/worker.mjs polling /api/jobs/run
```

## Luồng dữ liệu chính

### 1. Bài mới
`seed keyword` → **keyword-research** (DataForSEO + Claude phân cụm) → `KeywordSet`
→ **content-plan** (Claude) → `ContentPlan[PlanItem]`
→ **write-article** (content-writer/Opus) → `Article(draft)`
→ **scoring** (seo-optimizer + geo-optimizer) → điểm + sửa
→ **publish** (cms-publisher, preview+confirm) → CMS.

### 2. Sửa bài cũ
`Connection` → import (`CmsAdapter.getPost`) → tạo `Revision`
→ scoring → đề xuất sửa → **diff + confirm** → `CmsAdapter.updatePost`.

### 3. Bản địa hóa (tạo bản ngôn ngữ khác)
`Article(locale gốc)` → **localize** (agent `localizer` + `KeywordSet` của locale
đích) → `Article(locale đích)` gắn cùng `TranslationGroup` → scoring theo locale đích
→ publish lên `Connection` của locale đó (kèm hreflang).

## Module chính

- **`src/lib/ai`** — adapter HTTP cho nhiều provider. Output có cấu trúc được parse/validate;
  prompt và task routing tách khỏi route/UI.
- **`src/lib/keywords`** — interface `KeywordProvider`; impl mặc định DataForSEO. Dễ
  thay provider khác (Ahrefs, SEMrush) mà không đụng tầng trên.
- **`src/lib/seo` / `src/lib/geo`** — hàm `score(article): { score, breakdown[] }`
  thuần (testable), theo [SEO-GEO-CHECKLIST.md](SEO-GEO-CHECKLIST.md).
- **`src/lib/cms`** — interface `CmsAdapter` + impl `wordpress.ts`, `wix.ts`. Mọi ghi
  qua `PublishJob`.
- **`scripts/worker.mjs`** — tiến trình polling gọi endpoint chạy các job đăng đến hạn.

## Đa ngôn ngữ (i18n)

Hai lớp độc lập:

**1. UI i18n (next-intl)**
- Route `/[locale]/...`; middleware next-intl phát hiện & chuyển hướng locale.
- Message ở `src/messages/{locale}.json`. Thêm ngôn ngữ = thêm file, không sửa code.
- Polaris `AppProvider` nạp gói i18n theo locale; format số/ngày/tiền qua `Intl`.
- RTL: set `dir` ở `<html>`, dùng logical CSS properties.

**2. Content i18n**
- `locale` là trường bắt buộc trên `KeywordSet`, `ContentPlan`, `PlanItem`, `Article`,
  `Keyword`. Nghiên cứu từ khóa **riêng cho từng thị trường** (không dịch máy).
- `TranslationGroup` gom các `Article` là bản dịch của nhau → sinh hreflang đối xứng +
  canonical theo locale, và phát hiện lệch phiên bản giữa bản gốc và bản dịch.
- Bản địa hóa qua agent `localizer` (thích nghi văn hóa + tối ưu SEO/GEO bản địa),
  không phải dịch literal.
- Mỗi locale có thể map tới một `Connection` riêng (site/subdir/subdomain) khi đăng.

```
Article(vi) ─┐
Article(en) ─┼─ TranslationGroup ──► hreflang vi/en/ja + x-default, canonical/locale
Article(ja) ─┘
```

## Bảo mật

- Credential CMS lưu DB **mã hóa AES-256-GCM**, key từ `ENCRYPTION_KEY` (env).
- Secret chỉ từ env. Không log token.
- Mọi ghi lên site cần xác nhận của user (preview/diff).

## Ràng buộc triển khai hiện tại

- Hostinger chạy Node.js 22 và cài production dependencies trước khi build.
- CRM dùng Prisma/MySQL; website Qreview dùng database MySQL riêng qua `mysql2`.
- UI hiện chỉ hỗ trợ tiếng Việt (`vi`).
- Tích hợp CMS/AI được bật theo credential và task routing đã cấu hình.
