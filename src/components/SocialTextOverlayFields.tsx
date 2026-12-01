'use client';

import { BlockStack, Text, TextField } from '@shopify/polaris';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useBrand } from '@/components/BrandProvider';
import {
  formatSocialImageTextCopy,
  useSocialImageTextCopy,
} from '@/components/use-social-image-text-copy';
import { BRAND_CONFIG } from '@/lib/brands';
import {
  SOCIAL_IMAGE_TEXT_COLOR,
  SOCIAL_IMAGE_TEXT_FADE_RATIO,
  SOCIAL_IMAGE_TEXT_LOGO_MAX_HEIGHT_RATIO,
  SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO,
  SOCIAL_IMAGE_TEXT_MAX_LENGTH,
  SOCIAL_IMAGE_TEXT_TEXT_HEIGHT_RATIO,
  SOCIAL_IMAGE_TEXT_TEXT_WIDTH_RATIO,
  getSocialImageTextLayout,
  getSocialImageTextMaxFontSize,
  normalizeSocialImageText,
  pickSocialImageTextFit,
  socialImageTextLineOptions,
  socialImageTextLines,
} from '@/lib/social-publishing/image-overlay';

interface Props {
  imageUrl: string;
  overlayText: string;
  logoUrl: string;
  onOverlayTextChange: (value: string) => void;
  onLogoUrlChange: (value: string) => void;
}

function safeImageUrl(value: string): string | undefined {
  const url = value.trim();
  if (
    !url ||
    (!/^https?:\/\//i.test(url) && !url.startsWith('/') && !url.startsWith('data:image/'))
  ) {
    return undefined;
  }
  return url;
}

function cssUrl(value: string): string | undefined {
  const url = safeImageUrl(value);
  return url ? `url(${JSON.stringify(url)})` : undefined;
}

export function SocialTextOverlayFields({
  imageUrl,
  overlayText,
  logoUrl,
  onOverlayTextChange,
  onLogoUrlChange,
}: Props) {
  const copy = useSocialImageTextCopy();
  const brandConfig = BRAND_CONFIG[useBrand()];
  const [overlayTouched, setOverlayTouched] = useState(false);
  const [sourceAspectRatio, setSourceAspectRatio] = useState(1);
  // Cách chia dòng + cỡ chữ đã đo cho nội dung `source` (cùng quy tắc chọn với renderer).
  const [previewFit, setPreviewFit] = useState<{
    source: string;
    lines: string[];
    fontSize: number;
  }>({ source: '', lines: [], fontSize: 6 });
  const previewFrameRef = useRef<HTMLDivElement>(null);
  const previewTextBoxRef = useRef<HTMLDivElement>(null);
  const previewTextContentRef = useRef<HTMLDivElement>(null);
  const previewImageUrl = safeImageUrl(imageUrl);
  const previewImage = cssUrl(imageUrl);
  const previewLogoUrl = safeImageUrl(logoUrl) || brandConfig.defaultLogoUrl;
  const hasOverlayText = Boolean(normalizeSocialImageText(overlayText));
  const previewSource = normalizeSocialImageText(overlayText) || copy.previewPlaceholder;
  // Trước khi đo xong (lần render đầu / vừa gõ) tạm dùng cách chia mặc định để chữ không nháy.
  const previewText =
    previewFit.source === previewSource
      ? previewFit.lines
      : socialImageTextLines(previewSource);
  // Dung chung cong thuc voi renderer de preview cung them padding ma khong cat anh.
  const previewLayout = getSocialImageTextLayout(sourceAspectRatio * 1000, 1000);
  const previewPhotoLeftRatio = previewLayout.photoLeft / previewLayout.outputWidth;
  const previewPhotoTopRatio = previewLayout.photoTop / previewLayout.outputHeight;
  const previewPhotoWidthRatio = previewLayout.photoWidth / previewLayout.outputWidth;
  const previewPhotoHeightRatio = previewLayout.photoHeight / previewLayout.outputHeight;
  const previewBandHeightRatio = previewLayout.bandHeight / previewLayout.outputHeight;
  const previewGradientHeightRatio =
    (previewLayout.photoHeight * SOCIAL_IMAGE_TEXT_FADE_RATIO) /
    previewLayout.outputHeight;
  const previewGradientTopRatio =
    (previewLayout.photoTop +
      previewLayout.photoHeight * (1 - SOCIAL_IMAGE_TEXT_FADE_RATIO)) /
    previewLayout.outputHeight;

  useEffect(() => {
    setSourceAspectRatio(1);
    if (!previewImageUrl) return;

    let active = true;
    const image = new window.Image();
    image.onload = () => {
      if (active && image.naturalWidth > 0 && image.naturalHeight > 0) {
        setSourceAspectRatio(image.naturalWidth / image.naturalHeight);
      }
    };
    image.src = previewImageUrl;
    return () => {
      active = false;
    };
  }, [previewImageUrl]);

  useLayoutEffect(() => {
    const frame = previewFrameRef.current;
    const textBox = previewTextBoxRef.current;
    const textContent = previewTextContentRef.current;
    if (!frame || !textBox || !textContent) return;

    const fitText = () => {
      const bandHeight = frame.clientHeight * previewBandHeightRatio;
      const maximumFontSize = getSocialImageTextMaxFontSize(frame.clientWidth, bandHeight);
      // Đo trên bản sao ẩn (không đụng DOM do React quản lý) cho từng cách chia 1 → 4 dòng,
      // rồi chọn giống hệt renderer: chữ to nhất, gần ngang nhau thì ít dòng hơn.
      const probe = textContent.cloneNode(false) as HTMLDivElement;
      probe.setAttribute('aria-hidden', 'true');
      probe.style.position = 'absolute';
      probe.style.left = '0';
      probe.style.top = '0';
      probe.style.visibility = 'hidden';
      probe.style.opacity = '1';
      textBox.appendChild(probe);

      const fits = socialImageTextLineOptions(previewSource).map((lines) => {
        probe.replaceChildren(
          ...lines.map((line) => {
            const span = document.createElement('span');
            span.style.display = 'block';
            span.style.whiteSpace = 'nowrap';
            span.textContent = line;
            return span;
          }),
        );
        let lowerBound = 6;
        let upperBound = maximumFontSize;
        let best = 6;
        while (lowerBound <= upperBound) {
          const candidate = Math.floor((lowerBound + upperBound) / 2);
          probe.style.fontSize = `${candidate}px`;
          const fits =
            probe.scrollWidth <= textBox.clientWidth + 1 &&
            probe.scrollHeight <= textBox.clientHeight + 1;
          if (fits) {
            best = candidate;
            lowerBound = candidate + 1;
          } else {
            upperBound = candidate - 1;
          }
        }
        return { lines, fontSize: best };
      });
      probe.remove();

      const selected = pickSocialImageTextFit(fits) ?? {
        lines: socialImageTextLines(previewSource),
        fontSize: 6,
      };
      setPreviewFit({ source: previewSource, ...selected });
    };

    fitText();
    const observer = new ResizeObserver(fitText);
    observer.observe(frame);
    void document.fonts?.ready.then(fitText);
    return () => observer.disconnect();
  }, [sourceAspectRatio, previewSource, previewBandHeightRatio]);

  return (
    <BlockStack gap="300">
      <TextField
        label={copy.overlayLabel}
        value={overlayText}
        onChange={onOverlayTextChange}
        onBlur={() => setOverlayTouched(true)}
        multiline={3}
        autoComplete="off"
        requiredIndicator
        showCharacterCount
        maxLength={SOCIAL_IMAGE_TEXT_MAX_LENGTH}
        error={overlayTouched && !overlayText.trim() ? copy.overlayRequired : undefined}
        helpText={formatSocialImageTextCopy(copy.overlayHelp, {
          max: SOCIAL_IMAGE_TEXT_MAX_LENGTH,
        })}
      />
      <TextField
        label={copy.logoLabel}
        value={logoUrl}
        onChange={onLogoUrlChange}
        autoComplete="off"
        placeholder={formatSocialImageTextCopy(copy.logoPlaceholder, { brand: brandConfig.name })}
        helpText={formatSocialImageTextCopy(copy.logoHelp, { brand: brandConfig.name })}
      />
      <Text as="p" tone="subdued">
        {formatSocialImageTextCopy(copy.layoutHelp, { color: SOCIAL_IMAGE_TEXT_COLOR })}
      </Text>
      <BlockStack gap="150">
        <Text as="h4" variant="headingXs">
          {copy.previewTitle}
        </Text>
        <div
          ref={previewFrameRef}
          role="img"
          aria-label={copy.previewAria}
          style={{
            aspectRatio: `${previewLayout.outputWidth} / ${previewLayout.outputHeight}`,
            background: '#111111',
            border: '1px solid #dcdcdc',
            borderRadius: 8,
            maxWidth: 440,
            overflow: 'hidden',
            position: 'relative',
            width: '100%',
          }}
        >
          <div
            style={{
              backgroundColor: '#4b4b4b',
              backgroundImage:
                previewImage ||
                'linear-gradient(135deg, #777777 0%, #3f3f3f 52%, #252525 100%)',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
              backgroundSize: 'contain',
              height: `${previewPhotoHeightRatio * 100}%`,
              left: `${previewPhotoLeftRatio * 100}%`,
              position: 'absolute',
              top: `${previewPhotoTopRatio * 100}%`,
              width: `${previewPhotoWidthRatio * 100}%`,
            }}
          />
          <div
            aria-hidden="true"
            style={{
              background:
                'linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.15) 55%, rgba(0, 0, 0, 0.5) 82%, #000000 100%)',
              height: `${previewGradientHeightRatio * 100}%`,
              left: `${previewPhotoLeftRatio * 100}%`,
              position: 'absolute',
              top: `${previewGradientTopRatio * 100}%`,
              width: `${previewPhotoWidthRatio * 100}%`,
            }}
          />
          {/* URL logo do người dùng nhập có thể thuộc bất kỳ host nào nên không dùng next/image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            aria-hidden="true"
            src={previewLogoUrl}
            style={{
              height: 'auto',
              maxHeight: `${SOCIAL_IMAGE_TEXT_LOGO_MAX_HEIGHT_RATIO * previewPhotoHeightRatio * 100}%`,
              maxWidth: `${SOCIAL_IMAGE_TEXT_LOGO_MAX_WIDTH_RATIO * previewPhotoWidthRatio * 100}%`,
              objectFit: 'contain',
              position: 'absolute',
              right: `${
                ((previewLayout.outputWidth -
                  previewLayout.photoLeft -
                  previewLayout.photoWidth +
                  previewLayout.photoWidth * 0.022) /
                  previewLayout.outputWidth) *
                100
              }%`,
              top: `${
                ((previewLayout.photoTop + previewLayout.photoHeight * 0.022) /
                  previewLayout.outputHeight) *
                100
              }%`,
              width: 'auto',
            }}
          />
          <div
            style={{
              alignItems: 'center',
              background: '#000000',
              bottom: 0,
              display: 'flex',
              height: `${previewBandHeightRatio * 100}%`,
              justifyContent: 'center',
              left: 0,
              position: 'absolute',
              width: '100%',
            }}
          >
            <div
              ref={previewTextBoxRef}
              style={{
                alignItems: 'center',
                display: 'flex',
                height: `${SOCIAL_IMAGE_TEXT_TEXT_HEIGHT_RATIO * 100}%`,
                justifyContent: 'center',
                overflow: 'hidden',
                width: `${SOCIAL_IMAGE_TEXT_TEXT_WIDTH_RATIO * 100}%`,
              }}
            >
              <div
                ref={previewTextContentRef}
                style={{
                  alignItems: 'center',
                  color: SOCIAL_IMAGE_TEXT_COLOR,
                  display: 'inline-flex',
                  flexDirection: 'column',
                  fontSize: previewFit.fontSize,
                  fontWeight: 800,
                  lineHeight: 1.18,
                  opacity: hasOverlayText ? 1 : 0.55,
                  textAlign: 'center',
                }}
              >
                {previewText.map((line, index) => (
                  <span
                    key={`${line}-${index}`}
                    style={{
                      display: 'block',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {line}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </BlockStack>
    </BlockStack>
  );
}
