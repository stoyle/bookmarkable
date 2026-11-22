import { fail, redirect } from "@sveltejs/kit";
import { z } from "zod";
import { contactInput, contactLimits } from "#lib/contact-input.ts";
import { submitContact } from "#lib/server/contact-messages.ts";
import type { Actions } from "./$types";

// Even percent-encoded multibyte text fits within this request budget.
const maxBytes = 24 * 1024;
type ContactField = keyof typeof contactLimits;
interface ContactFormFailure {
  error: string;
  fields?: Partial<Record<ContactField, string>>;
  values?: Record<ContactField, string>;
}

async function readContactFields(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return new URLSearchParams(text + decoder.decode());
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

export const actions: Actions = {
  default: async ({ request, getClientAddress }) => {
    if (
      request.headers.get("content-type")?.split(";", 1)[0].trim()
        .toLowerCase() !== "application/x-www-form-urlencoded"
    ) {
      return fail<ContactFormFailure>(415, {
        error: "Send your message using the contact form.",
      });
    }
    if (Number(request.headers.get("content-length")) > maxBytes) {
      return fail<ContactFormFailure>(413, {
        error: "The message is too long.",
      });
    }
    const body = await readContactFields(request);
    if (!body) {
      return fail<ContactFormFailure>(413, {
        error: "The message is too long.",
      });
    }

    const values = {
      name: body.get("name") ?? "",
      email: body.get("email") ?? "",
      phone: body.get("phone") ?? "",
      message: body.get("message") ?? "",
    };
    const parsed = contactInput.safeParse(values);
    if (!parsed.success) {
      const fields = z.flattenError(parsed.error).fieldErrors;
      return fail<ContactFormFailure>(400, {
        error: "Check the highlighted fields and try again.",
        fields: {
          name: fields.name &&
            `Enter a name up to ${contactLimits.name} characters.`,
          email: fields.email && "Enter a valid email address.",
          phone: fields.phone &&
            `Enter a phone number up to ${contactLimits.phone} characters.`,
          message: fields.message &&
            `Enter a message up to ${contactLimits.message} characters.`,
        },
        values: {
          name: values.name.slice(0, contactLimits.name),
          email: values.email.slice(0, contactLimits.email),
          phone: values.phone.slice(0, contactLimits.phone),
          message: values.message.replace(/\r\n?/g, "\n").slice(
            0,
            contactLimits.message,
          ),
        },
      });
    }
    if (!await submitContact(parsed.data, getClientAddress())) {
      return fail<ContactFormFailure>(429, {
        error: "Too many messages. Please wait 15 minutes and try again.",
        values: parsed.data,
      });
    }
    redirect(303, "/contact?sent=1");
  },
};
