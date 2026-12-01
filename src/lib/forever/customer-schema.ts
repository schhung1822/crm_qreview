import { z } from 'zod';

export const CustomerSchema = z.object({
  name: z.string().trim().min(1).max(191),
  phone: z.string().trim().max(40).default(''),
  email: z.union([z.literal(''), z.string().trim().max(191).email()]).default(''),
  note: z.string().trim().max(5000).default(''),
});
