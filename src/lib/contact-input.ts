import { z } from "zod";

export const contactLimits = {
  name: 120,
  email: 254,
  phone: 40,
  message: 2000,
};

const singleLine = /^[^\p{Cc}]*$/u;
export const contactInput = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(contactLimits.name)
    .regex(singleLine),
  email: z
    .string()
    .trim()
    .max(contactLimits.email)
    .pipe(z.email("Enter a valid email address.")),
  phone: z.string().trim().max(contactLimits.phone).regex(singleLine),
  message: z
    .string()
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(1, "Enter your message.")
        .max(contactLimits.message)
        .refine((value) => !value.includes("\0")),
    ),
});
