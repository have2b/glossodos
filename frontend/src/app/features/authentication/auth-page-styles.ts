/** Shared classes of the small auth pages (forgot / reset password), matching the sign-in form. */
export const AUTH_INPUT =
  'text-ink w-full rounded-lg border bg-card px-3 py-2.5 transition-shadow outline-none focus:ring-3 focus:ring-accent/25';

/**
 * The column with the form: plain on phones and beside the hero from 1024px; on tablets
 * (640–1023px) a card below the hero, so the form doesn't float in a wide empty page.
 */
export const AUTH_FORM_WRAPPER =
  'w-full max-w-sm sm:max-w-md sm:rounded-xl sm:border sm:border-line sm:bg-card sm:p-8 lg:max-w-sm lg:border-0 lg:bg-transparent lg:p-0';
