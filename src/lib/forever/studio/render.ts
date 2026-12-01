// Bộ vẽ ảnh bằng Canvas 2D. Mỗi thành phần được "dàn trang" thành { height, draw } nên đo
// chiều cao và vẽ dùng chung một code. Xem trước và ảnh xuất ra gọi cùng hàm này.
// CHỈ import kiểu (không phụ thuộc lúc chạy) để thử vẽ được ngoài app.
import type { Block, Design } from './design';

export interface RenderAssets {
  fontFamily: string;
  logo?: CanvasImageSource & { width: number; height: number };
  images: Map<string, CanvasImageSource & { width: number; height: number }>;
  noiseTile?: CanvasImageSource;
}

export interface RenderResult {
  contentScale: number; // < 1: nội dung phải thu nhỏ cho vừa
  overflow: boolean; // thu nhỏ hết mức vẫn không vừa
}

type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;

const WIDTH = 1080;
const HEIGHTS = { portrait: 1350, square: 1080 } as const;
const MARGIN = 72;
const CONTENT_TOP = 192;
const MIN_SCALE = 0.6;
const SHOWCASE_MIN_HEIGHT = 380;

const INK = '#1f1720';
const INK_SOFT = '#4f434a';
const MUTED = '#6a5d63';
const CARD_BORDER = '#f2dce1';
const CALLOUT_BG = '#fff3f5';

// ─────────────────────── Màu ───────────────────────
function channels(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function mix(hex: string, other: string, ratio: number): string {
  const a = channels(hex);
  const b = channels(other);
  return `#${a
    .map((value, index) => Math.round(value + (b[index] - value) * ratio))
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, from: string, to: string) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  gradient.addColorStop(0, from);
  gradient.addColorStop(1, to);
  return gradient;
}

// ─────────────────────── Chữ ───────────────────────
export interface Font {
  size: number;
  weight: number;
  spacing?: number; // letter-spacing, px
}

interface Segment {
  text: string;
  font: Font;
  tone?: string; // nhãn để người gọi chọn màu
}

interface Run {
  text: string;
  font: Font;
  tone?: string;
  width: number;
}

export interface Line {
  runs: Run[];
  width: number;
}

function setFont(ctx: Ctx, family: string, font: Font) {
  ctx.font = `${font.weight} ${font.size}px ${family}`;
  ctx.letterSpacing = `${font.spacing ?? 0}px`;
}

// Ngắt dòng cho đoạn chữ nhiều kiểu. "\n" là ngắt dòng bắt buộc; từ dài hơn khung bị cắt
// theo ký tự.
export function wrapText(ctx: Ctx, family: string, segments: Segment[], maxWidth: number): Line[] {
  const lines: Line[] = [{ runs: [], width: 0 }];
  const current = () => lines[lines.length - 1];
  const newLine = () => lines.push({ runs: [], width: 0 });

  function place(token: string, segment: Segment) {
    setFont(ctx, family, segment.font);
    const width = ctx.measureText(token).width;
    const isSpace = !token.trim();
    const line = current();
    if (isSpace && !line.runs.length) return;
    if (line.width + width > maxWidth && line.runs.length) {
      newLine();
      if (isSpace) return;
    }
    if (width > maxWidth && token.length > 1) {
      for (const character of Array.from(token)) place(character, segment);
      return;
    }
    current().runs.push({ text: token, font: segment.font, tone: segment.tone, width });
    current().width += width;
  }

  for (const segment of segments) {
    segment.text.split('\n').forEach((part, index) => {
      if (index > 0) newLine();
      for (const token of part.split(/(\s+)/)) if (token) place(token, segment);
    });
  }
  // Bỏ khoảng trắng cuối dòng để canh giữa chính xác.
  for (const line of lines) {
    while (line.runs.length && !line.runs[line.runs.length - 1].text.trim()) {
      line.width -= line.runs.pop()!.width;
    }
  }
  return lines.some((line) => line.runs.length) ? lines : [];
}

interface TextBlockOptions {
  x: number;
  y: number;
  lineHeight: number;
  paint: (tone?: string) => Paint;
  align?: 'left' | 'center' | 'right';
}

function drawLines(ctx: Ctx, family: string, lines: Line[], options: TextBlockOptions) {
  const { x, y, lineHeight, paint, align = 'left' } = options;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  lines.forEach((line, index) => {
    const size = Math.max(0, ...line.runs.map((run) => run.font.size));
    const baseline = y + index * lineHeight + lineHeight / 2 + size * 0.36;
    let cursor = align === 'center' ? x - line.width / 2 : align === 'right' ? x - line.width : x;
    for (const run of line.runs) {
      setFont(ctx, family, run.font);
      ctx.fillStyle = paint(run.tone);
      ctx.fillText(run.text, cursor, baseline);
      cursor += run.width;
    }
  });
}

// Một đoạn chữ một kiểu: đo trước, vẽ sau.
function paragraph(
  ctx: Ctx,
  family: string,
  value: string,
  font: Font,
  maxWidth: number,
  lineRatio: number,
) {
  const lines = value.trim() ? wrapText(ctx, family, [{ text: value.trim(), font }], maxWidth) : [];
  const lineHeight = Math.round(font.size * lineRatio);
  return {
    height: lines.length * lineHeight,
    draw(x: number, y: number, paint: Paint, align: 'left' | 'center' | 'right' = 'left') {
      drawLines(ctx, family, lines, { x, y, lineHeight, align, paint: () => paint });
    },
  };
}

// "**đậm**" → các đoạn thường và đậm.
export function parseBold(value: string): Array<{ text: string; bold: boolean }> {
  return value
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((part) =>
      /^\*\*[^*]+\*\*$/.test(part)
        ? { text: part.slice(2, -2), bold: true }
        : { text: part, bold: false },
    );
}

// ─────────────────────── Hình ───────────────────────
function roundedPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: Paint, border?: string) {
  roundedPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

// Thẻ có vạch màu nhấn cong theo góc trái.
function accentCard(ctx: Ctx, x: number, y: number, w: number, h: number, accent: string, fill: string) {
  box(ctx, x, y, w, h, 24, accent);
  box(ctx, x + 7, y, w - 7, h, 20, fill);
  roundedPath(ctx, x, y, w, h, 24);
  ctx.strokeStyle = CARD_BORDER;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawCover(
  ctx: Ctx,
  image: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const scale = Math.max(w / image.width, h / image.height);
  const sw = w / scale;
  const sh = h / scale;
  // Cắt giữa theo chiều ngang, giữ phần trên theo chiều dọc (ảnh chụp thiệp, điện thoại).
  ctx.drawImage(image, (image.width - sw) / 2, 0, sw, sh, x, y, w, h);
}

// ─────────────────────── Thành phần ───────────────────────
interface Theme {
  family: string;
  bold: boolean;
  accent: string;
  accentEnd: string;
}

interface Laid {
  height: number;
  draw(y: number): void; // vẽ tại x = 0 trong hệ tọa độ vùng nội dung
}

const GAP_ITEMS = 24;

function stack(parts: Laid[], gap: number): Laid {
  const visible = parts.filter((part) => part.height > 0);
  return {
    height:
      visible.reduce((sum, part) => sum + part.height, 0) + gap * Math.max(0, visible.length - 1),
    draw(y) {
      let cursor = y;
      for (const part of visible) {
        part.draw(cursor);
        cursor += part.height + gap;
      }
    },
  };
}

const EMPTY: Laid = { height: 0, draw: () => {} };

function layoutBlock(ctx: Ctx, theme: Theme, block: Block, width: number): Laid {
  const { family, bold, accent, accentEnd } = theme;
  const badge = (x: number, y: number, size: number) =>
    linear(ctx, x, y, x + size, y + size, mix(accent, '#ffb08a', 0.55), accentEnd);

  switch (block.type) {
    case 'heading': {
      const size = block.size === 'large' ? 84 : 66;
      const font: Font = { size, weight: 800, spacing: -size * 0.032 };
      const main = block.text.trim();
      const highlight = block.highlight.trim();
      const segments: Segment[] = [];
      if (main) segments.push({ text: main, font });
      if (highlight) {
        const joint = main ? (block.newline ? '\n' : ' ') : '';
        segments.push({ text: joint + highlight, font, tone: 'accent' });
      }
      const lines = segments.length ? wrapText(ctx, family, segments, width) : [];
      const lineHeight = Math.round(size * 1.13);
      return {
        height: lines.length * lineHeight,
        draw(y) {
          const gradient = linear(ctx, 0, y, width * 0.85, y + lines.length * lineHeight, accent, accentEnd);
          drawLines(ctx, family, lines, {
            x: 0,
            y,
            lineHeight,
            paint: (tone) => (bold ? '#ffffff' : tone === 'accent' ? gradient : INK),
          });
        },
      };
    }

    case 'text': {
      const body = paragraph(ctx, family, block.text, { size: 34, weight: 400 }, width, 1.4);
      return { height: body.height, draw: (y) => body.draw(0, y, bold ? '#ffffff' : MUTED) };
    }

    case 'cards':
      return stack(
        block.items.map((entry) => {
          const inner = width - 46 - 32;
          const title = paragraph(ctx, family, entry.title, { size: 42, weight: 800, spacing: -1 }, inner, 1.22);
          const desc = paragraph(ctx, family, entry.desc, { size: 29, weight: 400 }, inner, 1.38);
          const between = title.height && desc.height ? 8 : 0;
          const content = title.height + desc.height + between;
          if (!content) return EMPTY;
          const height = content + 60;
          return {
            height,
            draw(y) {
              accentCard(ctx, 0, y, width, height, accent, '#ffffff');
              title.draw(46, y + 30, INK);
              desc.draw(46, y + 30 + title.height + between, INK_SOFT);
            },
          };
        }),
        GAP_ITEMS,
      );

    case 'list':
      return stack(
        block.items.map((entry, index) => {
          const inner = width - 140 - 32;
          const title = paragraph(ctx, family, entry.title, { size: 41, weight: 800, spacing: -1 }, inner, 1.22);
          const desc = paragraph(ctx, family, entry.desc, { size: 28, weight: 400 }, inner, 1.38);
          const between = title.height && desc.height ? 4 : 0;
          const content = title.height + desc.height + between;
          if (!content) return EMPTY;
          const height = Math.max(132, content + 48);
          const marker = block.marker === 'letter' ? String.fromCharCode(65 + index) : String(index + 1);
          return {
            height,
            draw(y) {
              box(ctx, 0, y, width, height, 26, '#ffffff', CARD_BORDER);
              const centerY = y + height / 2;
              ctx.beginPath();
              ctx.arc(72, centerY, 38, 0, Math.PI * 2);
              ctx.fillStyle = badge(34, centerY - 38, 76);
              ctx.fill();
              paragraph(ctx, family, marker, { size: 34, weight: 800 }, 76, 1).draw(
                72,
                centerY - 17,
                '#ffffff',
                'center',
              );
              const top = y + (height - content) / 2;
              title.draw(140, top, INK);
              desc.draw(140, top + title.height + between, INK_SOFT);
            },
          };
        }),
        20,
      );

    case 'grid': {
      const column = (width - GAP_ITEMS) / 2;
      const cells = block.items
        .filter((entry) => entry.title.trim() || entry.desc.trim())
        .map((entry) => {
          const inner = column - 72;
          const title = paragraph(ctx, family, entry.title, { size: 40, weight: 800, spacing: -1 }, inner, 1.22);
          const desc = paragraph(ctx, family, entry.desc, { size: 28, weight: 400 }, inner, 1.4);
          const between = title.height && desc.height ? 16 : 0;
          return { title, desc, between, content: title.height + desc.height + between };
        });
      const rows: Laid[] = [];
      for (let start = 0; start < cells.length; start += 2) {
        const pair = cells.slice(start, start + 2);
        const height = Math.max(...pair.map((cell) => cell.content)) + 64;
        rows.push({
          height,
          draw(y) {
            pair.forEach((cell, index) => {
              const x = index * (column + GAP_ITEMS);
              box(ctx, x, y, column, height, 26, '#ffffff', CARD_BORDER);
              cell.title.draw(x + 36, y + 32, INK);
              cell.desc.draw(x + 36, y + 32 + cell.title.height + cell.between, INK_SOFT);
            });
          },
        });
      }
      return stack(rows, GAP_ITEMS);
    }

    case 'callout': {
      if (!block.text.trim()) return EMPTY;
      const segments = parseBold(block.text.trim()).map((part) => ({
        text: part.text,
        font: { size: 31, weight: part.bold ? 800 : 400 },
      }));
      const lines = wrapText(ctx, family, segments, width - 46 - 40);
      const lineHeight = 43;
      const height = lines.length * lineHeight + 62;
      return {
        height,
        draw(y) {
          accentCard(ctx, 0, y, width, height, accent, CALLOUT_BG);
          drawLines(ctx, family, lines, { x: 46, y: y + 31, lineHeight, paint: () => INK });
        },
      };
    }

    case 'stat': {
      // Số lớn tự thu lại nếu dài hơn khung.
      let size = 270;
      const value = block.value.trim();
      const font = () => ({ size, weight: 800, spacing: -size * 0.035 });
      if (value) {
        setFont(ctx, family, font());
        const measured = ctx.measureText(value).width;
        if (measured > width) size = Math.floor((size * width) / measured);
      }
      const number = paragraph(ctx, family, value, font(), width * 1.05, 0.98);
      const label = paragraph(ctx, family, block.label, { size: 60, weight: 800, spacing: -2 }, width * 0.9, 1.16);
      const between = number.height && label.height ? 12 : 0;
      return {
        height: number.height + label.height + between,
        draw(y) {
          number.draw(0, y, bold ? '#ffffff' : linear(ctx, 0, y, width * 0.65, y, accent, accentEnd));
          label.draw(0, y + number.height + between, bold ? '#ffffff' : INK);
        },
      };
    }

    case 'coupon': {
      const inner = width - 112;
      const label = paragraph(ctx, family, block.label, { size: 30, weight: 400 }, inner, 1.4);
      const note = paragraph(ctx, family, block.note, { size: 28, weight: 400 }, inner, 1.4);
      const code = block.code.trim();
      let size = 64;
      let codeWidth = 0;
      if (code) {
        setFont(ctx, family, { size, weight: 800 });
        codeWidth = ctx.measureText(code).width;
        if (codeWidth > inner - 100) {
          size = Math.floor((size * (inner - 100)) / codeWidth);
          codeWidth = inner - 100;
        }
      }
      const codeText = paragraph(ctx, family, code, { size, weight: 800 }, inner, 1.2);
      const codeBox = code ? 134 : 0;
      const parts = [label.height, codeBox, note.height].filter(Boolean);
      if (!parts.length) return EMPTY;
      const height = parts.reduce((sum, part) => sum + part, 0) + 26 * (parts.length - 1) + 112;
      return {
        height,
        draw(y) {
          box(ctx, 0, y, width, height, 28, '#ffffff', bold ? undefined : CARD_BORDER);
          let cursor = y + 56;
          if (label.height) {
            label.draw(width / 2, cursor, INK_SOFT, 'center');
            cursor += label.height + 26;
          }
          if (codeBox) {
            const boxWidth = Math.min(inner, codeWidth + 96);
            roundedPath(ctx, (width - boxWidth) / 2, cursor, boxWidth, codeBox, 18);
            ctx.strokeStyle = accent;
            ctx.lineWidth = 3;
            ctx.setLineDash([12, 8]);
            ctx.stroke();
            ctx.setLineDash([]);
            codeText.draw(width / 2, cursor + (codeBox - codeText.height) / 2, accent, 'center');
            cursor += codeBox + 26;
          }
          note.draw(width / 2, cursor, INK_SOFT, 'center');
        },
      };
    }

    case 'images':
      // Khối ảnh luôn nằm ở đáy khung, vẽ riêng bởi drawShowcase.
      return EMPTY;
  }
}

function drawShowcase(
  ctx: Ctx,
  assets: RenderAssets,
  sources: string[],
  top: number,
  bottom: number,
  bleed: boolean,
) {
  const images = sources
    .map((source) => assets.images.get(source))
    .filter((image): image is NonNullable<typeof image> => Boolean(image));
  if (!images.length || bottom - top < 80) return;
  const frames =
    images.length === 1
      ? [{ x: 540, w: 600, drop: 0, angle: 0, image: images[0] }]
      : images.length === 2
        ? [
            { x: 330, w: 410, drop: 40, angle: -5, image: images[0] },
            { x: 750, w: 410, drop: 40, angle: 5, image: images[1] },
          ]
        : [
            // Ảnh giữa vẽ sau cùng để nằm trên.
            { x: 220, w: 330, drop: 90, angle: -8, image: images[0] },
            { x: 860, w: 330, drop: 90, angle: 8, image: images[2] },
            { x: 540, w: 354, drop: 0, angle: 0, image: images[1] },
          ];
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top - 40, WIDTH, bottom - top + 40);
  ctx.clip();
  for (const frame of frames) {
    // Tràn mép: kéo khung dài quá đáy để không lộ cạnh dưới (kể cả khi bị xoay).
    const height = Math.max(frame.w * 1.95, bleed ? bottom - top + 80 : 0);
    ctx.save();
    ctx.translate(frame.x, top + frame.drop);
    ctx.rotate((frame.angle * Math.PI) / 180);
    ctx.shadowColor = 'rgba(60, 20, 35, 0.18)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 12;
    box(ctx, -frame.w / 2, 0, frame.w, height, 34, '#ffffff');
    ctx.shadowColor = 'transparent';
    roundedPath(ctx, -frame.w / 2 + 8, 8, frame.w - 16, height - 16, 28);
    ctx.clip();
    drawCover(ctx, frame.image, -frame.w / 2 + 8, 8, frame.w - 16, height - 16);
    ctx.restore();
  }
  ctx.restore();
}

// ─────────────────────── Nền, đầu và chân ảnh ───────────────────────
function corner(direction: Design['direction'], height: number) {
  const x = direction === 'tl' || direction === 'bl' ? 0 : WIDTH;
  const y = direction === 'tl' || direction === 'tr' ? 0 : height;
  return { x, y, oppositeX: WIDTH - x, oppositeY: height - y };
}

function drawBackground(ctx: Ctx, design: Design, height: number, noiseTile?: CanvasImageSource) {
  const at = corner(design.direction, height);
  if (design.style === 'bold') {
    const [from, to] = design.palette.bold;
    ctx.fillStyle = linear(ctx, at.x, at.y, at.oppositeX, at.oppositeY, from, to);
    ctx.fillRect(0, 0, WIDTH, height);
  } else {
    ctx.fillStyle = '#fbf8f7';
    ctx.fillRect(0, 0, WIDTH, height);
    const [first, second] = design.palette.soft;
    for (const [x, y, tint] of [
      [at.x, at.y, first],
      [at.oppositeX, at.oppositeY, second],
    ] as const) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, height * 0.72);
      glow.addColorStop(0, rgba(tint, 0.95));
      glow.addColorStop(0.55, rgba(tint, 0.35));
      glow.addColorStop(1, rgba(tint, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, WIDTH, height);
    }
  }
  if (noiseTile && design.noise > 0) {
    const pattern = ctx.createPattern(noiseTile, 'repeat');
    if (pattern) {
      ctx.save();
      ctx.globalAlpha = design.noise / 100;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, WIDTH, height);
      ctx.restore();
    }
  }
}

function drawHeader(ctx: Ctx, design: Design, theme: Theme, assets: RenderAssets) {
  const { family, bold, accent } = theme;
  const centerY = 100;
  let cursor = MARGIN;
  if (design.brand.showLogo) {
    const logo = assets.logo;
    if (logo && logo.width && logo.height) {
      const scale = Math.min(60 / logo.height, 340 / logo.width);
      const w = logo.width * scale;
      const h = logo.height * scale;
      ctx.drawImage(logo, cursor, centerY - h / 2, w, h);
      cursor += w + 18;
    } else if (design.brand.name.trim()) {
      // Chưa có file logo: dùng chữ cái đầu trong vòng tròn.
      ctx.beginPath();
      ctx.arc(cursor + 29, centerY, 29, 0, Math.PI * 2);
      ctx.fillStyle = linear(ctx, cursor, centerY - 29, cursor + 58, centerY + 29, mix(accent, '#ffb08a', 0.55), design.palette.accent[1]);
      ctx.fill();
      paragraph(ctx, family, Array.from(design.brand.name.trim())[0].toUpperCase(), { size: 32, weight: 800 }, 80, 1).draw(
        cursor + 29,
        centerY - 16,
        '#ffffff',
        'center',
      );
      cursor += 76;
    }
  }
  if (design.brand.showName && design.brand.name.trim()) {
    paragraph(ctx, family, design.brand.name.trim(), { size: 40, weight: 800, spacing: -1.2 }, 520, 1.2).draw(
      cursor,
      centerY - 24,
      bold ? '#ffffff' : INK,
    );
  }

  const tag = design.tag.text.trim();
  if (design.tag.show && tag) {
    const font: Font = { size: 26, weight: 700 };
    setFont(ctx, family, font);
    const textWidth = Math.min(ctx.measureText(tag).width, 360);
    const w = textWidth + 46;
    const x = WIDTH - MARGIN - w;
    box(
      ctx,
      x,
      centerY - 26,
      w,
      52,
      26,
      bold ? 'rgba(255, 255, 255, 0.2)' : '#ffffff',
      bold ? 'rgba(255, 255, 255, 0.45)' : CARD_BORDER,
    );
    setFont(ctx, family, font);
    ctx.fillStyle = bold ? '#ffffff' : accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(tag, x + w / 2, centerY + 9, textWidth);
  }
}

// Vẽ chân ảnh, trả về tọa độ trên cùng của nó (giới hạn dưới của phần nội dung).
function drawFooter(ctx: Ctx, design: Design, theme: Theme, height: number): number {
  const { family, bold, accent } = theme;
  const footer = design.footer;
  const right = WIDTH - MARGIN;

  if (footer.type === 'link') {
    const caption = footer.showCaption ? footer.caption.trim() : '';
    const website = footer.showWebsite ? footer.website.trim() : '';
    if (!caption && !website) return height - 48;
    const site = paragraph(ctx, family, website, { size: 27, weight: 800 }, 430, 1.3);
    let siteWidth = 0;
    if (website) {
      setFont(ctx, family, { size: 27, weight: 800 });
      siteWidth = Math.min(430, ctx.measureText(website).width) + 32;
    }
    const note = paragraph(ctx, family, caption, { size: 24, weight: 400 }, WIDTH - MARGIN * 2 - siteWidth, 1.35);
    const block = Math.max(site.height, note.height);
    const top = height - 56 - block;
    note.draw(MARGIN, top + block - note.height, bold ? '#ffffff' : MUTED);
    site.draw(right, top + block - site.height, bold ? '#ffffff' : accent, 'right');
    return top;
  }

  if (footer.type === 'cta') {
    const cta = footer.showCta ? footer.ctaText.trim() : '';
    const label = footer.showContact ? footer.contactLabel.trim() : '';
    const value = footer.showContact ? footer.contactValue.trim() : '';
    if (!cta && !label && !value) return height - 48;
    const top = height - 60 - 80;
    if (cta) {
      const font: Font = { size: 30, weight: 800 };
      setFont(ctx, family, font);
      const textWidth = Math.min(ctx.measureText(cta).width, label || value ? 560 : 860);
      const w = textWidth + 68;
      box(ctx, MARGIN, top, w, 80, 20, '#ffffff', bold ? undefined : CARD_BORDER);
      setFont(ctx, family, font);
      ctx.fillStyle = accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(cta, MARGIN + 34, top + 51, textWidth);
    }
    const small = paragraph(ctx, family, label, { size: 26, weight: 400 }, 330, 1.3);
    const big = paragraph(ctx, family, value, { size: 34, weight: 800 }, 330, 1.25);
    const start = top + (80 - small.height - big.height) / 2;
    small.draw(right, start, bold ? '#ffffff' : MUTED, 'right');
    big.draw(right, start + small.height, bold ? '#ffffff' : accent, 'right');
    return top;
  }

  return height - 48;
}

// ─────────────────────── Dàn trang toàn ảnh ───────────────────────
function layoutContent(ctx: Ctx, theme: Theme, blocks: Block[], width: number): Laid {
  const parts = blocks
    .map((block) => ({ type: block.type, laid: layoutBlock(ctx, theme, block, width) }))
    .filter((part) => part.laid.height > 0);
  // Chữ mô tả dính sát tiêu đề hơn; sau tiêu đề thì thoáng hơn.
  const gapBefore = (index: number) => {
    if (index === 0) return 0;
    const previous = parts[index - 1].type;
    if (previous === 'heading') return parts[index].type === 'text' ? 28 : 56;
    return previous === 'text' || previous === 'stat' ? 48 : GAP_ITEMS;
  };
  return {
    height: parts.reduce((sum, part, index) => sum + part.laid.height + gapBefore(index), 0),
    draw(y) {
      let cursor = y;
      parts.forEach((part, index) => {
        cursor += gapBefore(index);
        part.laid.draw(cursor);
        cursor += part.laid.height;
      });
    },
  };
}

// Vẽ toàn bộ thiết kế trong hệ tọa độ rộng 1080; người gọi tự đặt ctx.scale khi xuất ảnh lớn.
export function renderDesign(ctx: Ctx, design: Design, assets: RenderAssets): RenderResult {
  const height = HEIGHTS[design.size];
  const theme: Theme = {
    family: assets.fontFamily,
    bold: design.style === 'bold',
    accent: design.palette.accent[0],
    accentEnd: design.palette.accent[1],
  };

  ctx.save();
  drawBackground(ctx, design, height, assets.noiseTile);
  drawHeader(ctx, design, theme, assets);
  const footerTop = drawFooter(ctx, design, theme, height);
  const hasFooter = footerTop < height - 48;

  const showcase = design.blocks.flatMap((block) => (block.type === 'images' ? block.images : []));
  const hasShowcase = showcase.some((source) => assets.images.has(source));
  const limit = footerTop - (hasFooter ? 36 : 0);
  const available = limit - CONTENT_TOP - (hasShowcase ? SHOWCASE_MIN_HEIGHT : 0);
  const contentWidth = WIDTH - MARGIN * 2;

  // Thu nhỏ dần phần nội dung cho tới khi vừa; khung rộng ra tương ứng nên vẫn kín bề ngang.
  let scale = 1;
  let content = layoutContent(ctx, theme, design.blocks, contentWidth);
  while (content.height * scale > available && scale > MIN_SCALE) {
    scale = Math.max(MIN_SCALE, Math.round((scale - 0.02) * 100) / 100);
    content = layoutContent(ctx, theme, design.blocks, contentWidth / scale);
  }
  const used = content.height * scale;
  const overflow = used > available + 1;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, CONTENT_TOP - 20, WIDTH, Math.max(0, limit - CONTENT_TOP + 28));
  ctx.clip();
  ctx.translate(MARGIN, CONTENT_TOP);
  ctx.scale(scale, scale);
  content.draw(0);
  ctx.restore();

  if (hasShowcase) {
    // Không có chân ảnh thì cho ảnh tràn xuống mép dưới.
    drawShowcase(
      ctx,
      assets,
      showcase,
      CONTENT_TOP + used + 56,
      hasFooter ? limit + 12 : height,
      !hasFooter,
    );
  }
  ctx.restore();
  return { contentScale: scale, overflow };
}
