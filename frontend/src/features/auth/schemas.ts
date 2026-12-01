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

/** Mirrors the backend MIN_PASSWORD_LENGTH; the server checks every rule again. */
export const MIN_PASSWORD_CHARS = 12

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password.'),
    new_password: z
      .string()
      .min(MIN_PASSWORD_CHARS, `Use at least ${MIN_PASSWORD_CHARS} characters.`)
      .max(MAX_PASSWORD_CHARS, `Use at most ${MAX_PASSWORD_CHARS} characters.`),
    confirm_password: z.string().min(1, 'Type the new password again.'),
  })
  .refine((values) => values.new_password === values.confirm_password, {
    path: ['confirm_password'],
    message: 'The two new passwords do not match.',
  })
  .refine((values) => values.new_password !== values.current_password, {
    path: ['new_password'],
    message: 'Choose a password different from your current one.',
  })

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>
