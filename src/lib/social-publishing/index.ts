import { safeFetch, safeFetchBuffer } from '../security/safe-fetch';
import type { SocialProvider } from '../connection-providers';
import { splitThreadsText } from './threads-text';

export type SocialMediaType = 'text' | 'image' | 'video';

export interface SocialPublishInput {
  text: string;
  title?: string;
  mediaType: SocialMediaType;
  mediaUrl?: string;
  mediaUrls?: string[];
  linkUrl?: string;
  privacy?: 'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY';
  // Mỗi phần tử được đăng thành MỘT comment riêng dưới bài Facebook vừa đăng.
  // Các nền tảng khác bỏ qua trường này.
  affiliateLinks?: string[];
}

export interface AffiliateCommentSummary {
  total: number;
  posted: number;
  errors: string[];
}

// Threads: phần nội dung vượt 500 ký tự được đăng thành chuỗi câu trả lời dưới bài chính.
export interface ThreadRepliesSummary {
  total: number;
  posted: number;
  errors: string[];
}

export interface SocialPublishResult {
  id: string;
  url?: string;
  status: 'published' | 'processing';
  message?: string;
  affiliateComments?: AffiliateCommentSummary;
  threadReplies?: ThreadRepliesSummary;
}

type Credentials = Record<string, string>;
type JsonObject = Record<string, unknown>;

const META_VERSION = process.env.META_GRAPH_VERSION || 'v23.0';

interface ApiErrorBody {
  message?: string;
  code?: string | number;
  error_subcode?: string | number;
  error_user_title?: string;
  error_user_msg?: string;
  fbtrace_id?: string;
}

// Giữ lại code/subcode để phân biệt lỗi tạm thời của Meta ("An unknown error occurred", code 1/2)
// với lỗi thật, và hiện đủ chi tiết cho người dùng thay vì chỉ một câu chung chung.
export class SocialApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
    // Mã lỗi dạng chữ (TikTok: "url_ownership_unverified", "access_token_invalid"...).
    readonly errorCode?: string,
  ) {
    super(message);
    this.name = 'SocialApiError';
  }
}

async function readJson(res: Response): Promise<JsonObject> {
  const data = (await res.json().catch(() => ({}))) as JsonObject;
  if (!res.ok) {
    const nested = data.error as ApiErrorBody | undefined;
    const base = nested?.message || String(data.message || `API trả về lỗi ${res.status}`);
    const userMsg = nested?.error_user_msg?.trim();
    const codes = [
      nested?.code !== undefined ? `code ${nested.code}` : '',
      nested?.error_subcode !== undefined ? `subcode ${nested.error_subcode}` : '',
      nested?.fbtrace_id ? `trace ${nested.fbtrace_id}` : '',
    ].filter(Boolean);
    const message = [base, userMsg && userMsg !== base ? userMsg : '']
      .filter(Boolean)
      .join('. ') + (codes.length ? ` [${codes.join(', ')}]` : '');
    const code = Number(nested?.code);
    const subcode = Number(nested?.error_subcode);
    throw new SocialApiError(
      message,
      res.status,
      Number.isFinite(code) ? code : undefined,
      Number.isFinite(subcode) ? subcode : undefined,
      typeof nested?.code === 'string' && !Number.isFinite(code) ? nested.code : undefined,
    );
  }
  return data;
}

async function apiJson(url: string, init?: RequestInit): Promise<JsonObject> {
  return readJson(await safeFetch(url, { ...init, timeoutMs: 60_000 }));
}

async function postForm(url: string, values: Record<string, string | number | boolean | undefined>): Promise<JsonObject> {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') body.set(key, String(value));
  return apiJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
}

function required(creds: Credentials, key: string, label = key): string {
  const value = creds[key]?.trim();
  if (!value) throw new Error(`Thiếu ${label}`);
  return value;
}

export function graphPermissionMessage(provider: string, message: string): string {
  const lower = message.toLowerCase();
  if (provider === 'instagram' && (lower.includes('#10') || lower.includes('permission'))) {
    return `${message}. Tài khoản/app Meta chưa có quyền đăng Instagram. Cần dùng Instagram Professional đã liên kết Facebook Page, token có instagram_basic và instagram_content_publish, app đã được cấp quyền này trong Meta App Review hoặc token được tạo từ user có vai trò trong app.`;
  }
  if (provider === 'facebook' && lower.includes('unpublished posts must be posted to a page as the page itself')) {
    return `${message}. Token hiện tại không phải Page Access Token hợp lệ cho Page này. Hãy dùng Page Access Token có pages_manage_posts/pages_read_engagement hoặc cấp user token có pages_show_list để hệ thống tự lấy Page token.`;
  }
  return message;
}

async function facebookPageAccessToken(creds: Credentials, pageId: string): Promise<string> {
  const token = required(creds, 'accessToken', 'Page Access Token');
  const explicit = creds.pageAccessToken?.trim();
  if (explicit) return explicit;
  const accounts = await apiJson(
    `https://graph.facebook.com/${META_VERSION}/me/accounts?fields=id,name,access_token&access_token=${encodeURIComponent(token)}`,
  ).catch(() => null);
  const rows = Array.isArray(accounts?.data) ? accounts.data as Array<{ id?: string; access_token?: string }> : [];
  const page = rows.find((item) => String(item.id || '') === pageId);
  return page?.access_token || token;
}

function requireMedia(input: SocialPublishInput, provider: string): string {
  if (!input.mediaUrl) throw new Error(`${provider} yêu cầu URL ảnh hoặc video công khai`);
  return input.mediaUrl;
}

function mediaUrls(input: SocialPublishInput): string[] {
  return Array.from(new Set([...(input.mediaUrls ?? []), input.mediaUrl].filter(Boolean).map((url) => url!.trim()).filter(Boolean)));
}

function requireMediaUrls(input: SocialPublishInput, provider: string): string[] {
  const urls = mediaUrls(input);
  if (urls.length === 0) throw new Error(`${provider} yêu cầu URL ảnh hoặc video công khai`);
  return urls;
}

const THREADS_HOST = 'https://graph.threads.net/v1.0';
const THREADS_PUBLISH_RETRIES = 3;
const THREADS_PUBLISH_RETRY_MS = Number(process.env.THREADS_PUBLISH_RETRY_MS) || 5_000;

// code 1 (unknown) / 2 (service unavailable) của Meta thường là lỗi tạm thời → đáng thử lại.
function isTransientMetaError(error: unknown): boolean {
  return error instanceof SocialApiError && (error.code === 1 || error.code === 2 || error.status >= 500);
}

// Gắn tên bước vào lỗi để biết Threads hỏng ở đâu. Lỗi ở bước tạo container/xử lý media với
// ảnh thường do Meta không tải được ảnh → nhắc kiểm tra URL ảnh.
async function threadsStep<T>(step: string, mediaUrl: string | undefined, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = mediaUrl && step !== 'publish'
      ? ` Kiểm tra ảnh/video có mở được công khai (không cần đăng nhập, không bị chặn bot) tại: ${mediaUrl}`
      : '';
    throw new Error(`Threads lỗi ở bước ${step}: ${message}.${hint}`);
  }
}

// Threads User ID phải là ID do graph.threads.net/me trả về cho chính token này.
// Người dùng hay nhập nhầm App ID / Facebook ID / Instagram ID → Meta báo
// "Object with ID ... does not exist". Luôn lấy ID thật từ token và báo rõ nếu lệch.
async function threadsUserIdFromToken(creds: Credentials, token: string): Promise<string> {
  const me = await apiJson(`${THREADS_HOST}/me?fields=id,username&access_token=${encodeURIComponent(token)}`);
  const actualId = String(me.id || '');
  if (!actualId) throw new Error('Threads không trả về User ID cho token này');
  const configured = creds.threadsUserId?.trim();
  if (configured && configured !== 'me' && configured !== actualId) {
    const username = typeof me.username === 'string' ? ` (@${me.username})` : '';
    throw new Error(
      `Threads User ID "${configured}" không khớp với Access Token. Token này thuộc tài khoản Threads${username} có ID ${actualId}. Hãy sửa kết nối: nhập ${actualId} hoặc để trống ô Threads User ID.`,
    );
  }
  return actualId;
}

// TikTok access token chỉ sống 24 giờ. Nếu kết nối trỏ tới một bản ghi trong bảng ApiToken
// (apiTokenName), đọc token hiện hành từ DB ở mỗi lần gọi — hệ thống ngoài làm mới nó mỗi 16 giờ.
async function tiktokAccessToken(creds: Credentials): Promise<string> {
  const name = creds.apiTokenName?.trim();
  if (name) return (await import('../store/external-tokens')).resolveExternalAccessToken(name);
  return required(creds, 'accessToken', 'TikTok Access Token');
}

async function youtubeAccessToken(creds: Credentials): Promise<string> {
  if (creds.accessToken?.trim()) return creds.accessToken.trim();
  const data = await postForm('https://oauth2.googleapis.com/token', {
    client_id: required(creds, 'clientId', 'Google Client ID'),
    client_secret: required(creds, 'clientSecret', 'Google Client Secret'),
    refresh_token: required(creds, 'refreshToken', 'Google Refresh Token'),
    grant_type: 'refresh_token',
  });
  return required(data as Credentials, 'access_token', 'access token từ Google');
}

export async function testSocialConnection(
  provider: SocialProvider,
  credentials: Credentials,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (provider === 'facebook') {
      const pageId = required(credentials, 'pageId', 'Page ID');
      const token = await facebookPageAccessToken(credentials, pageId);
      await apiJson(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(pageId)}?fields=id,name&access_token=${encodeURIComponent(token)}`);
    } else if (provider === 'instagram') {
      const userId = required(credentials, 'instagramUserId', 'Instagram User ID');
      const token = required(credentials, 'accessToken', 'Access Token');
      await apiJson(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(userId)}?fields=id,username&access_token=${encodeURIComponent(token)}`);
    } else if (provider === 'threads') {
      const token = required(credentials, 'accessToken', 'Threads Access Token');
      await threadsUserIdFromToken(credentials, token);
    } else if (provider === 'tiktok') {
      const token = await tiktokAccessToken(credentials);
      await apiJson('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url', {
        headers: { Authorization: `Bearer ${token}` },
      });
    } else {
      const token = await youtubeAccessToken(credentials);
      await apiJson('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true', {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Không kết nối được' };
  }
}

// Đăng từng link affiliate thành một comment riêng dưới bài vừa đăng.
// Comment lỗi KHÔNG làm hỏng bài đã đăng — chỉ gom lỗi để báo lại cho người dùng tự xử lý.
async function commentAffiliateLinks(
  postId: string,
  token: string,
  links: string[] | undefined,
): Promise<AffiliateCommentSummary | undefined> {
  const messages = (links ?? []).map((link) => link.trim()).filter(Boolean);
  if (!messages.length) return undefined;
  const errors: string[] = [];
  let posted = 0;
  for (const message of messages) {
    try {
      await postForm(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(postId)}/comments`, {
        access_token: token,
        message,
      });
      posted += 1;
    } catch (error) {
      errors.push(`${message}: ${error instanceof Error ? error.message : 'Không thêm được comment'}`);
    }
  }
  return { total: messages.length, posted, errors };
}

async function publishFacebook(creds: Credentials, input: SocialPublishInput): Promise<SocialPublishResult> {
  const pageId = required(creds, 'pageId', 'Page ID');
  const token = await facebookPageAccessToken(creds, pageId);
  let endpoint = 'feed';
  const payload: Record<string, string | boolean | undefined> = { access_token: token, message: input.text };
  if (input.mediaType === 'image') {
    const urls = requireMediaUrls(input, 'Facebook');
    if (urls.length > 1) {
      const attached: string[] = [];
      for (const url of urls) {
        const photo = await postForm(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(pageId)}/photos`, {
          access_token: token,
          url,
          published: false,
        });
        const mediaId = String(photo.id || '');
        if (!mediaId) throw new Error('Facebook không trả về mã ảnh');
        attached.push(mediaId);
      }
      const body = new URLSearchParams();
      body.set('access_token', token);
      body.set('message', input.text);
      attached.forEach((id, index) => body.set(`attached_media[${index}]`, JSON.stringify({ media_fbid: id })));
      const data = await apiJson(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(pageId)}/feed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const id = String(data.post_id || data.id || '');
      return {
        id,
        url: id ? `https://www.facebook.com/${id}` : undefined,
        status: 'published',
        affiliateComments: id ? await commentAffiliateLinks(id, token, input.affiliateLinks) : undefined,
      };
    }
    endpoint = 'photos';
    payload.url = urls[0];
    payload.caption = input.text;
    delete payload.message;
  } else if (input.mediaType === 'video') {
    endpoint = 'videos';
    payload.file_url = requireMedia(input, 'Facebook');
    payload.description = input.text;
    payload.title = input.title;
    delete payload.message;
  } else if (input.linkUrl) payload.link = input.linkUrl;
  const data = await postForm(`https://graph.facebook.com/${META_VERSION}/${encodeURIComponent(pageId)}/${endpoint}`, payload);
  const id = String(data.post_id || data.id || '');
  return {
    id,
    url: id ? `https://www.facebook.com/${id}` : undefined,
    status: 'published',
    affiliateComments: id ? await commentAffiliateLinks(id, token, input.affiliateLinks) : undefined,
  };
}

async function waitForMetaContainer(containerId: string, token: string, host: string): Promise<void> {
  // Instagram trả trạng thái ở status_code (status là mô tả); Threads trả ở status + error_message.
  const isThreads = host === THREADS_HOST;
  const fields = isThreads ? 'status,error_message' : 'status_code,status';
  for (let attempt = 0; attempt < 12; attempt++) {
    const data = await apiJson(`${host}/${encodeURIComponent(containerId)}?fields=${fields}&access_token=${encodeURIComponent(token)}`);
    const status = String((isThreads ? data.status : data.status_code) || 'FINISHED');
    if (status === 'FINISHED' || status === 'PUBLISHED') return;
    if (status === 'ERROR' || status === 'EXPIRED') {
      const detail = isThreads ? data.error_message : data.status;
      throw new Error(String(detail || `Xử lý media thất bại (${status})`));
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error('Nền tảng vẫn đang xử lý media, vui lòng thử lại sau');
}

async function publishInstagram(creds: Credentials, input: SocialPublishInput): Promise<SocialPublishResult> {
  if (input.mediaType === 'text') throw new Error('Instagram không hỗ trợ bài chỉ có chữ qua API');
  const userId = required(creds, 'instagramUserId', 'Instagram User ID');
  const token = required(creds, 'accessToken', 'Access Token');
  const host = `https://graph.facebook.com/${META_VERSION}`;
  const urls = input.mediaType === 'image' ? requireMediaUrls(input, 'Instagram') : [requireMedia(input, 'Instagram')];
  if (input.mediaType === 'image' && urls.length > 10) throw new Error('Instagram carousel tối đa 10 ảnh');
  if (input.mediaType === 'image' && urls.length > 1) {
    const children: string[] = [];
    for (const imageUrl of urls) {
      const child = await postForm(`${host}/${encodeURIComponent(userId)}/media`, {
        access_token: token,
        image_url: imageUrl,
        is_carousel_item: true,
      });
      const childId = String(child.id || '');
      if (!childId) throw new Error('Instagram không trả về mã ảnh carousel');
      await waitForMetaContainer(childId, token, host);
      children.push(childId);
    }
    const created = await postForm(`${host}/${encodeURIComponent(userId)}/media`, {
      access_token: token,
      caption: input.text,
      media_type: 'CAROUSEL',
      children: children.join(','),
    });
    const containerId = String(created.id || '');
    if (!containerId) throw new Error('Instagram không trả về mã media');
    await waitForMetaContainer(containerId, token, host);
    const published = await postForm(`${host}/${encodeURIComponent(userId)}/media_publish`, {
      access_token: token,
      creation_id: containerId,
    });
    const id = String(published.id || '');
    const detail: JsonObject = id
      ? await apiJson(`${host}/${encodeURIComponent(id)}?fields=permalink&access_token=${encodeURIComponent(token)}`).catch(() => ({}))
      : {};
    return { id, url: typeof detail.permalink === 'string' ? detail.permalink : undefined, status: 'published' };
  }
  const mediaUrl = urls[0];
  const created = await postForm(`${host}/${encodeURIComponent(userId)}/media`, {
    access_token: token,
    caption: input.text,
    media_type: input.mediaType === 'video' ? 'REELS' : undefined,
    image_url: input.mediaType === 'image' ? mediaUrl : undefined,
    video_url: input.mediaType === 'video' ? mediaUrl : undefined,
    share_to_feed: input.mediaType === 'video' ? true : undefined,
  });
  const containerId = String(created.id || '');
  if (!containerId) throw new Error('Instagram không trả về mã media');
  await waitForMetaContainer(containerId, token, host);
  const published = await postForm(`${host}/${encodeURIComponent(userId)}/media_publish`, {
    access_token: token,
    creation_id: containerId,
  });
  const id = String(published.id || '');
  const detail: JsonObject = id
    ? await apiJson(`${host}/${encodeURIComponent(id)}?fields=permalink&access_token=${encodeURIComponent(token)}`).catch(() => ({}))
    : {};
  return { id, url: typeof detail.permalink === 'string' ? detail.permalink : undefined, status: 'published' };
}

async function publishThreads(creds: Credentials, input: SocialPublishInput): Promise<SocialPublishResult> {
  const token = required(creds, 'accessToken', 'Threads Access Token');
  if (input.mediaType === 'image' && mediaUrls(input).length > 1) {
    throw new Error('Threads hiện chỉ hỗ trợ đăng một ảnh mỗi bài trong luồng này');
  }
  const mediaUrl = input.mediaType === 'text' ? undefined : requireMediaUrls(input, 'Threads')[0];
  // Quá 500 ký tự → phần 1 đi cùng ảnh/video ở bài chính, các phần sau thành câu trả lời nối tiếp.
  const [firstText = '', ...replyTexts] = splitThreadsText(input.text);
  const userId = await threadsUserIdFromToken(creds, token);
  const id = await publishThreadsPost(userId, token, mediaUrl, {
    media_type: input.mediaType.toUpperCase(),
    text: firstText,
    image_url: input.mediaType === 'image' ? mediaUrl : undefined,
    video_url: input.mediaType === 'video' ? mediaUrl : undefined,
    link_attachment_url: input.mediaType === 'text' ? input.linkUrl : undefined,
  });
  const threadReplies = replyTexts.length ? await publishThreadsReplies(userId, token, id, replyTexts) : undefined;
  const detail: JsonObject = id
    ? await apiJson(`${THREADS_HOST}/${encodeURIComponent(id)}?fields=permalink&access_token=${encodeURIComponent(token)}`).catch(() => ({}))
    : {};
  return {
    id,
    url: typeof detail.permalink === 'string' ? detail.permalink : undefined,
    status: 'published',
    threadReplies,
    message: threadReplies
      ? `Đã đăng · ${threadReplies.posted}/${threadReplies.total} phần tiếp theo ở câu trả lời${
          threadReplies.errors.length ? ` · ${threadReplies.errors.join(' · ')}` : ''
        }`
      : undefined,
  };
}

// Tạo container → chờ xử lý xong → publish. Trả về ID bài Threads đã đăng.
async function publishThreadsPost(
  userId: string,
  token: string,
  mediaUrl: string | undefined,
  fields: Record<string, string | undefined>,
): Promise<string> {
  const host = THREADS_HOST;
  const created = await threadsStep('tạo container', mediaUrl, () =>
    postForm(`${host}/${encodeURIComponent(userId)}/threads`, { access_token: token, ...fields }),
  );
  const containerId = String(created.id || '');
  if (!containerId) throw new Error('Threads không trả về mã bài đăng');
  // Meta khuyến nghị kiểm tra trạng thái container trước khi publish với mọi loại bài;
  // publish sớm khi container chưa FINISHED là nguyên nhân phổ biến của "An unknown error occurred".
  await threadsStep('xử lý media', mediaUrl, () => waitForMetaContainer(containerId, token, host));
  const published = await threadsStep('publish', mediaUrl, async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await postForm(`${host}/${encodeURIComponent(userId)}/threads_publish`, {
          access_token: token,
          creation_id: containerId,
        });
      } catch (error) {
        if (attempt >= THREADS_PUBLISH_RETRIES || !isTransientMetaError(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, THREADS_PUBLISH_RETRY_MS));
      }
    }
  });
  return String(published.id || '');
}

// Mỗi phần trả lời vào phần ngay trước nó để người đọc thấy một chuỗi liền mạch.
// Bài chính đã lên rồi nên lỗi ở đây KHÔNG làm hỏng kết quả — dừng tại phần lỗi (đăng tiếp sẽ
// lệch thứ tự) và báo lại để người dùng tự bổ sung.
async function publishThreadsReplies(
  userId: string,
  token: string,
  rootId: string,
  texts: string[],
): Promise<ThreadRepliesSummary> {
  const errors: string[] = [];
  let posted = 0;
  let replyToId = rootId;
  for (const [index, text] of texts.entries()) {
    try {
      replyToId = await publishThreadsPost(userId, token, undefined, {
        media_type: 'TEXT',
        text,
        reply_to_id: replyToId,
      });
      posted += 1;
    } catch (error) {
      errors.push(`Phần ${index + 2} lỗi: ${error instanceof Error ? error.message : 'Không đăng được câu trả lời'}`);
      break;
    }
  }
  return { total: texts.length, posted, errors };
}

async function publishTikTok(creds: Credentials, input: SocialPublishInput): Promise<SocialPublishResult> {
  if (input.mediaType === 'text') throw new Error('TikTok không hỗ trợ bài chỉ có chữ qua Content Posting API');
  const token = await tiktokAccessToken(creds);
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' };
  const creator = await apiJson('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', { method: 'POST', headers });
  const creatorData = (creator.data || {}) as { privacy_level_options?: string[] };
  const allowed = creatorData.privacy_level_options || [];
  const requestedPrivacy = input.privacy || 'SELF_ONLY';
  const privacy = allowed.includes(requestedPrivacy) ? requestedPrivacy : allowed.includes('SELF_ONLY') ? 'SELF_ONLY' : allowed[0];
  if (!privacy) throw new Error('TikTok không trả về quyền riêng tư khả dụng cho tài khoản này');
  const urls = input.mediaType === 'image' ? requireMediaUrls(input, 'TikTok') : [requireMedia(input, 'TikTok')];
  if (input.mediaType === 'image' && urls.length > 35) throw new Error('TikTok photo post tối đa 35 ảnh');
  const endpoint = input.mediaType === 'image'
    ? 'https://open.tiktokapis.com/v2/post/publish/content/init/'
    : 'https://open.tiktokapis.com/v2/post/publish/video/init/';
  const body = input.mediaType === 'image'
    ? {
        media_type: 'PHOTO',
        post_mode: 'DIRECT_POST',
        post_info: {
          title: (input.title || input.text).slice(0, 90),
          description: input.text.slice(0, 4000),
          privacy_level: privacy,
          disable_comment: false,
          auto_add_music: false,
          brand_content_toggle: false,
          brand_organic_toggle: false,
        },
        source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: urls },
      }
    : {
        post_info: {
          title: input.text.slice(0, 2200),
          privacy_level: privacy,
          disable_duet: false,
          disable_stitch: false,
          disable_comment: false,
          brand_content_toggle: false,
          brand_organic_toggle: false,
        },
        source_info: { source: 'PULL_FROM_URL', video_url: urls[0] },
      };
  const publishId = await tiktokWithHints(() => initTikTokPost(endpoint, headers, body, urls, input.mediaType));
  return {
    id: publishId,
    status: 'processing',
    message: 'TikTok đã nhận nội dung và đang kiểm duyệt/xử lý.',
  };
}

// Giải thích tiếng Việt cho các mã lỗi TikTok hay gặp khi app còn ở sandbox/chưa audit.
const TIKTOK_ERROR_HINTS: Record<string, string> = {
  unaudited_client_can_only_post_to_private_accounts:
    'App TikTok chưa được kiểm duyệt (sandbox) chỉ đăng được lên tài khoản RIÊNG TƯ. Trong ứng dụng TikTok: Hồ sơ → Menu ☰ → Cài đặt và quyền riêng tư → Quyền riêng tư → bật "Tài khoản riêng tư", rồi đăng lại.',
  access_token_invalid:
    'Access Token TikTok đã hết hạn (token chỉ sống 24 giờ) hoặc không hợp lệ. Hãy lấy token mới bằng refresh_token rồi cập nhật kết nối, hoặc chọn nguồn token từ bảng ApiToken (tự làm mới) khi tạo kết nối.',
  scope_not_authorized: 'Token chưa được cấp scope video.publish. Hãy cấp quyền lại với scope user.info.basic,video.publish.',
  spam_risk_too_many_posts: 'Tài khoản đã chạm giới hạn số bài đăng trong ngày của TikTok. Hãy thử lại sau.',
};

async function tiktokWithHints<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const hint = error instanceof SocialApiError && error.errorCode ? TIKTOK_ERROR_HINTS[error.errorCode] : undefined;
    if (!hint) throw error;
    throw new Error(`${hint} (${error instanceof Error ? error.message : ''})`);
  }
}

async function initTikTokPost(
  endpoint: string,
  headers: Record<string, string>,
  body: { post_info: JsonObject; source_info: JsonObject },
  urls: string[],
  mediaType: SocialMediaType,
): Promise<string> {
  try {
    const data = await apiJson(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    const publishData = (data.data || {}) as { publish_id?: string };
    if (!publishData.publish_id) throw new Error(String((data.error as JsonObject | undefined)?.message || 'TikTok không trả về mã xuất bản'));
    return publishData.publish_id;
  } catch (error) {
    // PULL_FROM_URL bắt buộc xác minh sở hữu tên miền chứa media trong app TikTok. Video thì tự
    // tải về rồi đẩy lên bằng FILE_UPLOAD (không cần xác minh); ảnh chỉ có PULL_FROM_URL.
    if (!(error instanceof SocialApiError && error.errorCode === 'url_ownership_unverified')) throw error;
    if (mediaType === 'image') {
      throw new Error(
        `${error.message}. TikTok chỉ nhận ảnh qua URL đã xác minh: vào app TikTok for Developers → URL properties, xác minh tên miền ${new URL(urls[0]).hostname}.`,
      );
    }
    return uploadTikTokVideo(headers, endpoint, body.post_info, urls[0]);
  }
}

const TIKTOK_MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const TIKTOK_SINGLE_CHUNK_MAX_BYTES = 64 * 1024 * 1024;
const TIKTOK_CHUNK_BYTES = 10 * 1024 * 1024;

// Quy tắc chia phần của TikTok: mỗi phần 5–64 MB, phần cuối được lớn hơn (tối đa 128 MB) để
// gánh phần dư, total_chunk_count = floor(size / chunk_size). Video ≤ 64 MB gửi một lần cho gọn.
export function tiktokChunkPlan(size: number): { chunkSize: number; totalChunks: number } {
  if (size <= TIKTOK_SINGLE_CHUNK_MAX_BYTES) return { chunkSize: size, totalChunks: 1 };
  return { chunkSize: TIKTOK_CHUNK_BYTES, totalChunks: Math.floor(size / TIKTOK_CHUNK_BYTES) };
}

async function uploadTikTokVideo(
  headers: Record<string, string>,
  endpoint: string,
  postInfo: JsonObject,
  videoUrl: string,
): Promise<string> {
  const media = await safeFetchBuffer(videoUrl, { timeoutMs: 120_000 }, TIKTOK_MAX_VIDEO_BYTES);
  const size = media.buffer.length;
  if (!size) throw new Error('Không tải được video để gửi lên TikTok');
  const { chunkSize, totalChunks } = tiktokChunkPlan(size);
  const init = await apiJson(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      post_info: postInfo,
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: chunkSize, total_chunk_count: totalChunks },
    }),
  });
  const initData = (init.data || {}) as { publish_id?: string; upload_url?: string };
  if (!initData.publish_id || !initData.upload_url) throw new Error('TikTok không trả về URL tải video');
  const mime = media.contentType?.split(';')[0].trim();
  const contentType = mime?.startsWith('video/') ? mime : 'video/mp4';
  for (let index = 0; index < totalChunks; index++) {
    const start = index * chunkSize;
    const end = index === totalChunks - 1 ? size : start + chunkSize;
    const chunk = media.buffer.subarray(start, end);
    const res = await safeFetch(initData.upload_url, {
      method: 'PUT',
      timeoutMs: 10 * 60_000,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(chunk.length),
        'Content-Range': `bytes ${start}-${end - 1}/${size}`,
      },
      body: new Uint8Array(chunk),
    });
    // 206 = còn phần tiếp theo, 201 = đã nhận đủ và TikTok bắt đầu đăng.
    if (res.status !== 201 && res.status !== 206 && !res.ok) {
      throw new Error(`TikTok từ chối phần video ${index + 1}/${totalChunks} (HTTP ${res.status}${res.status === 403 ? ', upload_url đã hết hạn' : ''})`);
    }
  }
  return initData.publish_id;
}

async function publishYouTube(creds: Credentials, input: SocialPublishInput): Promise<SocialPublishResult> {
  if (input.mediaType !== 'video') throw new Error('YouTube Data API chỉ hỗ trợ đăng video');
  const token = await youtubeAccessToken(creds);
  const mediaUrl = requireMedia(input, 'YouTube');
  const media = await safeFetchBuffer(mediaUrl, { timeoutMs: 120_000 }, 200 * 1024 * 1024);
  const metadata = {
    snippet: { title: (input.title || input.text || 'Video mới').slice(0, 100), description: input.text.slice(0, 5000) },
    status: { privacyStatus: creds.privacyStatus || 'private', selfDeclaredMadeForKids: false },
  };
  const init = await safeFetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    timeoutMs: 60_000,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(media.buffer.length),
      'X-Upload-Content-Type': media.contentType,
    },
    body: JSON.stringify(metadata),
  });
  if (!init.ok) await readJson(init);
  const uploadUrl = init.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube không trả về URL tải video');
  const uploadResponse = await safeFetch(uploadUrl, {
    method: 'PUT',
    timeoutMs: 10 * 60_000,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': media.contentType, 'Content-Length': String(media.buffer.length) },
    body: new Uint8Array(media.buffer),
  });
  const uploaded = await readJson(uploadResponse);
  const id = String(uploaded.id || '');
  return { id, url: id ? `https://www.youtube.com/watch?v=${id}` : undefined, status: 'published' };
}

export async function publishSocial(
  provider: SocialProvider,
  credentials: Credentials,
  input: SocialPublishInput,
): Promise<SocialPublishResult> {
  if (provider === 'facebook') return publishFacebook(credentials, input);
  if (provider === 'instagram') return publishInstagram(credentials, input);
  if (provider === 'threads') return publishThreads(credentials, input);
  if (provider === 'tiktok') return publishTikTok(credentials, input);
  return publishYouTube(credentials, input);
}
