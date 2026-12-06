import { z } from 'zod';

export const avatar = z.object({
  avatarPresetId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
  clothingColorId: z.string().regex(/^[a-z0-9_-]{1,32}$/),
});
export const displayName = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[^\p{Cc}]+$/u);
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{1,64}$/);
export const employeePassword = z.string().min(14).max(256);
