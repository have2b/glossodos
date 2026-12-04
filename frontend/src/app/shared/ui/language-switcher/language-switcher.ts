import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** Must match the locales in angular.json → projects.glossodos.i18n. */
export const LANGUAGES = [
  { code: 'vi', short: 'VI', name: 'Tiếng Việt' },
  { code: 'en', short: 'EN', name: 'English' },
  { code: 'de', short: 'DE', name: 'Deutsch' },
] as const;

const appearances = {
  /** On the sidebar-colored rail (auth hero). */
  rail: {
    group: 'bg-rail-hover',
    current: 'text-rail bg-rail-ink',
    other: 'text-rail-muted hover:text-rail-ink',
  },
  /** On the page background (top bar on tablet and up). */
  surface: {
    group: 'bg-soft border border-line',
    current: 'text-ink bg-card shadow-[inset_0_0_0_1px_var(--line-strong)]',
    other: 'text-muted hover:text-ink',
  },
};

export type LanguageSwitcherAppearance = keyof typeof appearances;

/**
 * Each language is a separate build served under its own path (/vi/, /en/, /de/),
 * so switching is a plain link that reloads the page in the other build.
 * Language names stay in their own language, so people can always find theirs.
 */
@Component({
  selector: 'app-language-switcher',
  templateUrl: './language-switcher.html',
})
export class LanguageSwitcher {
  private readonly router = inject(Router);

  readonly appearance = input<LanguageSwitcherAppearance>('rail');
  protected readonly styles = computed(() => appearances[this.appearance()]);

  protected readonly languages = LANGUAGES;

  /** 'en-US' → 'en', so it matches the codes above. */
  protected readonly current = inject(LOCALE_ID).split('-')[0];

  /** The current in-app path, e.g. '/courses/3', kept when switching language. */
  private readonly path = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected href(code: string): string {
    return `/${code}${this.path()}`;
  }
}
