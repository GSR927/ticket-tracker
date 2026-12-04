import { z } from 'zod'
import {
  DESCRIPTION_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  ticketPrioritySchema,
  ticketStatusSchema,
} from '../api/schemas'

/**
 * Client-side validation mirrors the server rules (title required, max 120; description max 2000)
 * so people get instant feedback. The server still validates everything — this is for UX, not security.
 */
export const ticketFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Add a title so the team knows what this is about.')
    .max(TITLE_MAX_LENGTH, `Keep the title to ${TITLE_MAX_LENGTH} characters or fewer.`),
  description: z
    .string()
    .trim()
    .max(DESCRIPTION_MAX_LENGTH, `Keep the description to ${DESCRIPTION_MAX_LENGTH} characters or fewer.`),
  priority: ticketPrioritySchema,
  status: ticketStatusSchema,
})

export type TicketFormInput = z.input<typeof ticketFormSchema>
export type TicketFormValues = z.output<typeof ticketFormSchema>

export const signInSchema = z.object({
  email: z.string().trim().min(1, 'Enter your e-mail address.').max(256, 'That e-mail address is too long.'),
  password: z.string().min(1, 'Enter your password.').max(128, 'Passwords are at most 128 characters.'),
})

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your e-mail address.')
    .max(256, 'That e-mail address is too long.')
    .pipe(z.email('Enter a valid e-mail address, like name@company.com.')),
  password: z
    .string()
    .min(8, 'Use at least 8 characters. A short phrase works well.')
    .max(128, 'Passwords are at most 128 characters.'),
})

export type CredentialsInput = z.input<typeof signInSchema>
