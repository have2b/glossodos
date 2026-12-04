import { isPlatformBrowser } from '@angular/common';
import { DOCUMENT, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';

/** Name of the setting, for the theme picker (Profile → App settings, and the top bar). */
export const THEME_LABEL = $localize`:Setting name for light / dark mode@@theme.label:Theme`;

/** The choices in the theme picker, in display order. */
export const THEME_MODES: readonly { value: ThemeMode; label: string }[] = [
  { value: 'system', label: $localize`:Theme follows the device setting@@theme.system:System` },
  { value: 'light', label: $localize`:@@theme.light:Light` },
  { value: 'dark', label: $localize`:@@theme.dark:Dark` },
];

/** Also read by the inline script in src/index.html, so keep the two in sync. */
export const THEME_STORAGE_KEY = 'glossodos.theme';

/**
 * The user's color theme. `system` follows the OS (prefers-color-scheme); `light` and `dark`
 * force a theme by setting data-theme on <html>, which the tokens in src/styles.css react to.
 *
 * The saved choice is applied before first paint by the inline script in src/index.html,
 * so this service only has to keep <html> and localStorage in sync when the mode changes.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _mode = signal<ThemeMode>(this.readStored());
  readonly mode = this._mode.asReadonly();

  constructor() {
    this.apply(this._mode());
  }

  setMode(mode: ThemeMode): void {
    this._mode.set(mode);
    this.store(mode);
    this.apply(mode);
  }

  private apply(mode: ThemeMode): void {
    if (!this.isBrowser) return;
    const root = this.document.documentElement;
    if (mode === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', mode);
    }
  }

  private readStored(): ThemeMode {
    const value = this.storage()?.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  }

  private store(mode: ThemeMode): void {
    const storage = this.storage();
    if (!storage) return;
    try {
      if (mode === 'system') {
        storage.removeItem(THEME_STORAGE_KEY);
      } else {
        storage.setItem(THEME_STORAGE_KEY, mode);
      }
    } catch {
      // Storage full or blocked: the theme still applies for this visit.
    }
  }

  /** localStorage, or null on the server or when the browser blocks it (e.g. some private modes). */
  private storage(): Storage | null {
    if (!this.isBrowser) return null;
    try {
      return this.document.defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  }
}
