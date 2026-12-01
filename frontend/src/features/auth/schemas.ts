import { z } from 'zod'

/** Mirrors the backend MAX_PASSWORD_LENGTH; the server stays the authority. */
export const MAX_PASSWORD_CHARS = 128

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your email.')
    .max(320, 'This email is too long.')
    // A light shape check for a helpful message; the server decides who may sign in.
    .refine((value) => /^[^\s@]+@[^\s@]+$/.test(value), 'Enter a valid email address.'),
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(MAX_PASSWORD_CHARS, `The password is too long (maximum ${MAX_PASSWORD_CHARS}).`),
})

export type SignInValues = z.infer<typeof signInSchema>
