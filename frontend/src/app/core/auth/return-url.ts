/**
 * Where to go after signing in. Only paths inside the app are allowed (no `//host`, no `/\host`,
 * no absolute URLs), so a crafted link can't send the user to another site.
 */
export function safeReturnUrl(value: string | null | undefined, fallback = '/home'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback;
  }
  // Never back to the sign-in pages themselves.
  return value === '/auth' || value.startsWith('/auth?') || value.startsWith('/auth/')
    ? fallback
    : value;
}
