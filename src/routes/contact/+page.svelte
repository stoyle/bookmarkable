<script lang="ts">
import { contactLimits } from "#lib/contact-input.ts";
import { page } from "$app/state";
import type { PageProps } from "./$types";

let { form }: PageProps = $props();
let fields = $derived(form?.fields);
let values = $derived(form?.values);
let sent = $derived(!form && page.url.searchParams.get("sent") === "1");
</script>

<svelte:head>
  <title>Contact · Bookmarkable</title>
</svelte:head>

<main class="reader account-page">
  <header class="reader-heading">
    <p><a href="/login">Sign in</a> · <a href="/legal">Policies</a></p>
    <h1>Contact</h1>
  </header>

  {#if sent}
    <p role="status">Your message was sent.</p>
    <a href="/contact">Send another message</a>
  {:else}
    <p>Send the operator a support request, privacy request, or copyright report.</p>
    {#if form?.error}
      <p role="alert">{form.error}</p>
    {/if}
    <form class="save-form" method="POST">
      <label for="contact-name">Name</label>
      <input
        id="contact-name"
        name="name"
        autocomplete="name"
        required
        maxlength={contactLimits.name}
        value={values?.name ?? ""}
        aria-invalid={fields?.name ? true : undefined}
        aria-describedby={fields?.name ? "contact-name-error" : undefined}>
      {#if fields?.name}
        <p class="field-error" id="contact-name-error">{fields.name}</p>
      {/if}

      <label for="contact-email">Email</label>
      <input
        id="contact-email"
        name="email"
        type="email"
        autocomplete="email"
        required
        maxlength={contactLimits.email}
        value={values?.email ?? ""}
        aria-invalid={fields?.email ? true : undefined}
        aria-describedby={fields?.email ? "contact-email-error" : undefined}>
      {#if fields?.email}
        <p class="field-error" id="contact-email-error">{fields.email}</p>
      {/if}

      <label for="contact-phone">Phone <span class="optional">(optional)</span></label>
      <input
        id="contact-phone"
        name="phone"
        type="tel"
        autocomplete="tel"
        maxlength={contactLimits.phone}
        value={values?.phone ?? ""}
        aria-invalid={fields?.phone ? true : undefined}
        aria-describedby={fields?.phone ? "contact-phone-error" : undefined}>
      {#if fields?.phone}
        <p class="field-error" id="contact-phone-error">{fields.phone}</p>
      {/if}

      <label for="contact-message">Message</label>
      <textarea
        id="contact-message"
        name="message"
        rows="6"
        required
        maxlength={contactLimits.message}
        value={values?.message ?? ""}
        aria-invalid={fields?.message ? true : undefined}
        aria-describedby={fields?.message
          ? "contact-message-error"
          : "contact-message-limit"}></textarea>
      {#if fields?.message}
        <p class="field-error" id="contact-message-error">{fields.message}</p>
      {/if}
      <small id="contact-message-limit"
        >Up to {contactLimits.message.toLocaleString("en")} characters.</small
      >
      <button type="submit" class="button primary">Send message</button>
      <small
        >Messages are kept for up to 90 days. <a href="/legal/privacy">Privacy notice</a></small
      >
    </form>
  {/if}
</main>

<style>
label {
  margin-top: 0.4rem;
}
textarea {
  min-height: 8rem;
  resize: vertical;
}
small,
.optional {
  color: var(--muted);
}
.field-error {
  margin: 0;
  color: var(--error);
}
</style>
