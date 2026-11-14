import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SOCIAL_IMAGE_TEXT_FONT_FAMILY,
  SOCIAL_IMAGE_TEXT_FONT_FILE,
} from '../src/lib/social-publishing/image-processing';

const fontPath = path.join(process.cwd(), SOCIAL_IMAGE_TEXT_FONT_FILE);

describe('font chữ trên ảnh chèn chữ', () => {
  it('dùng file TTF/OTF vì Pango/HarfBuzz không đọc được WOFF/WOFF2', () => {
    const signature = readFileSync(fontPath).subarray(0, 4).toString('latin1');

    expect(['\x00\x01\x00\x00', 'true', 'OTTO']).toContain(signature);
  });

  it('dựng được glyph thật khi server không có font hệ thống', () => {
    // Giả lập server Docker Alpine: fontconfig rỗng, chỉ còn font do renderer tự nạp. Máy dev
    // thường có sẵn font nên lỗi chữ ô vuông chỉ lộ ra trong môi trường này. Chạy ở tiến trình
    // con để biến môi trường có hiệu lực ngay khi fontconfig khởi tạo (kể cả trên Windows).
    const fontconfigDir = mkdtempSync(path.join(os.tmpdir(), 'social-image-fontconfig-'));
    const fontconfigFile = path.join(fontconfigDir, 'fonts.conf');
    writeFileSync(
      fontconfigFile,
      `<?xml version="1.0"?>\n<fontconfig><cachedir>${fontconfigDir}</cachedir></fontconfig>\n`,
    );
    const script = `
      const sharp = require('sharp');
      const [fontfile, family] = process.argv.slice(1);
      const width = (text) =>
        sharp({ text: { text, font: family + ' 40', fontfile, rgba: true } })
          .png()
          .toBuffer({ resolveWithObject: true })
          .then((result) => result.info.width);
      Promise.all([width('i'.repeat(20)), width('W'.repeat(20))]).then(([narrow, wide]) =>
        console.log(JSON.stringify({ narrow, wide })),
      );
    `;
    const child = spawnSync(
      process.execPath,
      ['-e', script, fontPath, SOCIAL_IMAGE_TEXT_FONT_FAMILY],
      {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: { ...process.env, FONTCONFIG_FILE: fontconfigFile },
      },
    );

    expect(child.status, child.stderr).toBe(0);
    const { narrow, wide } = JSON.parse(child.stdout.trim().split('\n').at(-1) ?? '{}');
    // Ô vuông thay glyph luôn rộng bằng nhau; với font thật, "W" rộng hơn "i" nhiều lần.
    expect(wide).toBeGreaterThan(narrow * 2);
  });
});
