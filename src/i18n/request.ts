import type { AbstractIntlMessages } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import viMessages from '../messages/vi.json';

export default getRequestConfig(() => ({
  locale: 'vi',
  messages: viMessages as AbstractIntlMessages,
}));
