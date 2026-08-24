'use client';

import { BlockStack, Text, TextField } from '@shopify/polaris';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  formatSocialImageTextCopy,
  useSocialImageTextCopy,
} from '@/components/use-social-image-text-copy';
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
  const [overlayTouched, setOverlayTouched] = useState(false);
  const [sourceAspectRatio, setSourceAspectRatio] = useState(1);
  const [previewFontSize, setPreviewFontSize] = useState(6);
  const previewFrameRef = useRef<HTMLDivElement>(null);
  const previewTextBoxRef = useRef<HTMLDivElement>(null);
  const previewTextContentRef = useRef<HTMLDivElement>(null);
  const previewImageUrl = safeImageUrl(imageUrl);
  const previewImage = cssUrl(imageUrl);
  const previewLogoUrl = safeImageUrl(logoUrl) || '/images/qreview_toke.webp';
  const previewLines = socialImageTextLines(overlayText);
  const previewText = previewLines.length ? previewLines : [copy.previewPlaceholder];
  const previewTextKey = previewText.join('\n');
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
      let lowerBound = 6;
      let upperBound = getSocialImageTextMaxFontSize(frame.clientWidth, bandHeight);
      let best = 6;

      while (lowerBound <= upperBound) {
        const candidate = Math.floor((lowerBound + upperBound) / 2);
        textContent.style.fontSize = `${candidate}px`;
        const fits =
          textContent.scrollWidth <= textBox.clientWidth + 1 &&
          textContent.scrollHeight <= textBox.clientHeight + 1;
        if (fits) {
          best = candidate;
          lowerBound = candidate + 1;
        } else {
          upperBound = candidate - 1;
        }
      }

      textContent.style.fontSize = `${best}px`;
      setPreviewFontSize(best);
    };

    fitText();
    const observer = new ResizeObserver(fitText);
    observer.observe(frame);
    void document.fonts?.ready.then(fitText);
    return () => observer.disconnect();
  }, [sourceAspectRatio, previewTextKey, previewBandHeightRatio]);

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
        placeholder={copy.logoPlaceholder}
        helpText={copy.logoHelp}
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
                  fontSize: previewFontSize,
                  fontWeight: 800,
                  lineHeight: 1.18,
                  opacity: previewLines.length ? 1 : 0.55,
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
