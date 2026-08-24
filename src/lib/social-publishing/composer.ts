import type { SocialMediaType } from './index';
import {
  SOCIAL_IMAGE_TEXT_COMPOSER_TYPE,
  SOCIAL_IMAGE_TEXT_MODE,
  type SocialImageProcessingMode,
} from './image-overlay';

export type SocialComposerType = SocialMediaType | typeof SOCIAL_IMAGE_TEXT_COMPOSER_TYPE;

export const ALL_SOCIAL_COMPOSER_TYPES: SocialComposerType[] = [
  'text',
  'image',
  SOCIAL_IMAGE_TEXT_COMPOSER_TYPE,
  'video',
];

export function composerTypeMediaType(type: SocialComposerType): SocialMediaType {
  return type === SOCIAL_IMAGE_TEXT_COMPOSER_TYPE ? 'image' : type;
}

export function storedSocialComposerType(
  mediaType: SocialMediaType,
  imageMode?: SocialImageProcessingMode,
): SocialComposerType {
  return mediaType === 'image' && imageMode === SOCIAL_IMAGE_TEXT_MODE
    ? SOCIAL_IMAGE_TEXT_COMPOSER_TYPE
    : mediaType;
}
