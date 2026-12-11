/** The language of a course or word id (`de-a1`, `de-kaffee` → `de`), for `lang` attributes and speech. */
export function languageOf(id: string): string {
  return id.split('-')[0];
}
