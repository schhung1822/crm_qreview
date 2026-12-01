// Lớp trừu tượng kho dữ liệu (repository) - tách logic nghiệp vụ khỏi nơi lưu trữ.
// Hiện có 2 driver: 'file' (mặc định, .data/*.json) và 'prisma' (Postgres, ráp khi có
// DATABASE_URL). Hợp đồng ở MỨC LƯU TRỮ (CRUD record), logic nghiệp vụ (mã hóa, băm
// mật khẩu, bảo vệ owner…) vẫn ở store/auth gọi xuống đây.
import type { UserRecord } from '../../auth/users';
import type { ArticleRecord } from '../../store/articles';
import type { Brand } from '../../brands';
import type { ConnectionRecord } from '../../store/connections';
import type { ForeverCustomerRecord, ForeverSiteRecord } from '../../store/forever';
import type { ImageConfig } from '../../store/image-config';
import type { KeywordSetRecord } from '../../store/keywordsets';
import type { PlanRecord } from '../../store/plans';
import type { SocialPostType } from '../../social-publishing/post-type';
import type { SocialPostRecord } from '../../store/social-posts';

export interface SessionRow {
  token: string;
  userId: string;
  expiresAt: number; // epoch ms
}

export interface UsersRepo {
  all(): Promise<UserRecord[]>;
  getById(id: string): Promise<UserRecord | null>;
  getByEmail(email: string): Promise<UserRecord | null>;
  count(): Promise<number>;
  insert(record: UserRecord): Promise<void>;
  update(id: string, patch: Partial<UserRecord>): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface SessionsRepo {
  insert(row: SessionRow): Promise<void>;
  userIdFor(token: string): Promise<string | null>;
  removeByToken(token: string): Promise<void>;
  removeByUser(userId: string): Promise<void>;
}

export interface ConnectionsRepo {
  all(): Promise<ConnectionRecord[]>;
  get(id: string): Promise<ConnectionRecord | null>;
  insert(record: ConnectionRecord): Promise<void>;
  setStatus(id: string, status: 'active' | 'error'): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface ArticlesRepo {
  all(): Promise<ArticleRecord[]>;
  get(id: string): Promise<ArticleRecord | null>;
  insert(record: ArticleRecord): Promise<void>;
  update(id: string, patch: Partial<ArticleRecord>): Promise<ArticleRecord | null>;
  remove(id: string): Promise<void>;
}

export interface KeywordSetsRepo {
  all(): Promise<KeywordSetRecord[]>;
  get(id: string): Promise<KeywordSetRecord | null>;
  insert(record: KeywordSetRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface PlansRepo {
  all(): Promise<PlanRecord[]>;
  get(id: string): Promise<PlanRecord | null>;
  insert(record: PlanRecord): Promise<void>;
  remove(id: string): Promise<void>;
}

// Bộ lọc bài đăng mạng xã hội. Rỗng = không lọc theo tiêu chí đó.
export interface SocialPostFilter {
  // Bỏ trống = mọi thương hiệu.
  brand?: Brand;
  // Chuyên mục (cột type): 1 = tin công nghệ, 2 = tin kinh tế, chính trị.
  type?: SocialPostType;
  provider?: string;
  status?: string;
  // Khóa nguồn (xem lib/social-publishing/source.ts). NO_SOURCE_KEY = chỉ lấy bài CHƯA có nguồn.
  sourceKey?: string;
  search?: string;
}

export interface SocialPostSource {
  key: string;
  label: string;
  count: number;
}

// Phân trang theo LẦN ĐĂNG (batchId) chứ không theo từng hàng: một lần đăng nhiều kênh sinh
// nhiều hàng, cắt theo hàng sẽ xé đôi nhóm giữa hai trang.
export interface SocialPostPage {
  rows: SocialPostRecord[];
  totalBatches: number;
}

export const NO_SOURCE_KEY = '__none__';

export interface SocialPostsRepo {
  page(filter: SocialPostFilter, limit: number, offset: number): Promise<SocialPostPage>;
  batch(id: string): Promise<SocialPostRecord[]>;
  since(createdAtIso: string): Promise<SocialPostRecord[]>;
  // type: chỉ đếm nguồn trong một chuyên mục (bỏ trống = mọi chuyên mục).
  sources(type?: SocialPostType, brand?: Brand): Promise<{ rows: SocialPostSource[]; missing: number }>;
  insertMany(records: SocialPostRecord[]): Promise<void>;
  remove(id: string): Promise<void>;
  count(): Promise<number>;
}

// Khách hàng Forever và trang theme của họ. Mỗi trang là duy nhất theo (themeKey, slug).
export interface ForeverRepo {
  customers(): Promise<ForeverCustomerRecord[]>;
  customer(id: string): Promise<ForeverCustomerRecord | null>;
  saveCustomer(record: ForeverCustomerRecord): Promise<void>;
  // Xóa khách đồng thời bỏ gán các trang của khách (không xóa trang).
  removeCustomer(id: string): Promise<void>;
  sites(): Promise<ForeverSiteRecord[]>;
  site(themeKey: string, slug: string): Promise<ForeverSiteRecord | null>;
  saveSite(record: ForeverSiteRecord): Promise<void>;
  removeSite(themeKey: string, slug: string): Promise<void>;
}

export interface ConfigRepo {
  get<T>(key: string, fallback: T): Promise<T>;
  set<T>(key: string, value: T): Promise<void>;
}

export interface Repositories {
  users: UsersRepo;
  sessions: SessionsRepo;
  connections: ConnectionsRepo;
  articles: ArticlesRepo;
  keywordSets: KeywordSetsRepo;
  plans: PlansRepo;
  socialPosts: SocialPostsRepo;
  forever: ForeverRepo;
  config: ConfigRepo;
}

export type { ImageConfig };
