import { HttpClient } from '@angular/common/http';
import {
  Injectable,
  Injector,
  LOCALE_ID,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api/api-base-url';
import type { Settings, UiLanguage } from '../api/models';
import { AuthService } from '../auth/auth.service';
import { browserTimeZone } from '../time/time-zone';
import { ToastService } from '../../shared/ui/toast/toast.service';

const LANGUAGES: readonly UiLanguage[] = ['vi', 'en', 'de'];

/**
 * The learner's settings (`/api/learner/me/settings`), for every page: Profile edits them, Review,
 * Home and Practice read `showIpa`, `SoundService` reads `soundEffects`.
 *
 * - Loaded once signed in (browser only), dropped on sign-out, from when the app shell calls `start()`.
 * - `update()` is optimistic: the change shows at once, and is rolled back with a toast if the
 *   server refuses it.
 * - The browser's time zone and the build's language are sent when they differ, so reminders and
 *   "today" follow the device in use and emails come in the language the app is read in.
 */
@Injectable({ providedIn: 'root' })
export class SettingsStore {
  private readonly http = inject(HttpClient);
  private readonly url = `${inject(API_BASE_URL)}/learner/me/settings`;
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly language = inject(LOCALE_ID).split('-')[0] as UiLanguage;
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly injector = inject(Injector);

  private readonly _settings = signal<Settings | null>(null);
  /** Null until loaded (or when the learner service is down). */
  readonly settings = this._settings.asReadonly();

  /** Defaults while unknown: IPA and sound are on for a new learner too. */
  readonly showIpa = computed(() => this._settings()?.showIpa ?? true);
  readonly soundEffects = computed(() => this._settings()?.soundEffects ?? true);

  /** Increases with every PATCH; only the latest answer replaces the whole object. */
  private sequence = 0;
  private loading = false;

  private started = false;

  /**
   * Follows the session from now on: loads once signed in, forgets on sign-out. The app shell calls
   * it, so a page rendered alone (in a spec) reads the defaults without asking the server.
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    effect(
      () => {
        const status = this.auth.status();
        untracked(() => {
          if (status === 'signed-in') void this.load();
          if (status === 'signed-out') this._settings.set(null);
        });
      },
      { injector: this.injector },
    );
  }

  /** Reads the settings (again). A failure keeps what is there: they are not worth an error. */
  async load(): Promise<void> {
    if (!this.browser || this.loading) return;
    this.loading = true;
    try {
      this.adopt(await firstValueFrom(this.http.get<Settings>(this.url)));
    } catch {
      // Learner may not have the account yet (its event is on the way) or be asleep; the next load tries again.
    } finally {
      this.loading = false;
    }
  }

  /** Settings that arrived another way (the Profile page's aggregate). */
  adopt(settings: Settings): void {
    this._settings.set(settings);
    void this.syncDevice(settings);
  }

  /** Applies `changes` now and saves them; on failure puts the old values back and says so. */
  async update(changes: Partial<Settings>): Promise<boolean> {
    const before = this._settings();
    if (!before) return false;
    const keys = Object.keys(changes) as (keyof Settings)[];
    this._settings.set({ ...before, ...changes });
    const sequence = ++this.sequence;
    try {
      const saved = await firstValueFrom(this.http.patch<Settings>(this.url, changes));
      if (sequence === this.sequence) this._settings.set(saved);
      return true;
    } catch {
      // Undo only this change: a later one may already be showing.
      this._settings.update((now) => {
        if (!now) return now;
        const undone: Record<string, unknown> = { ...now };
        for (const key of keys) undone[key] = before[key];
        return undone as unknown as Settings;
      });
      this.toasts.show(
        $localize`:@@settings.saveFailed:Couldn't save that setting. Check your connection and try again.`,
        'bad',
      );
      return false;
    }
  }

  /** Quietly brings the time zone and language in step with this device and build. */
  private async syncDevice(settings: Settings): Promise<void> {
    const changes: Partial<Settings> = {};
    const zone = browserTimeZone();
    if (zone !== 'UTC' && settings.timezone !== zone) changes.timezone = zone;
    if (LANGUAGES.includes(this.language) && settings.uiLanguage !== this.language) {
      changes.uiLanguage = this.language;
    }
    if (Object.keys(changes).length === 0) return;
    try {
      const saved = await firstValueFrom(this.http.patch<Settings>(this.url, changes));
      if (this._settings() === settings) this._settings.set(saved);
    } catch {
      // Tried again on the next load.
    }
  }
}
