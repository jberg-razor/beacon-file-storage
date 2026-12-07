// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import z from 'zod';

export const UserSchema = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  email: z.string().optional(),
  username: z.string().optional(),
  isAdmin: z.boolean(),
});

export type User = z.infer<typeof UserSchema>;
