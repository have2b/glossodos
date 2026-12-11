import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import {
  DAILY_GOALS,
  NEW_CARDS_PER_DAY,
  type DailyGoalXp,
  type NewCardsPerDay,
  type Settings,
  type SignInMethods,
} from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';
import { SettingsStore } from '../../../core/settings/settings.store';
import { THEME_LABEL } from '../../../core/theme/theme.service';
import { Button } from '../../../shared/ui/button/button';
import { TextInput } from '../../../shared/ui/input/input';
import { LanguageSwitcher } from '../../../shared/ui/language-switcher/language-switcher';
import { Segmented, type SegmentedOption } from '../../../shared/ui/segmented/segmented';
import { Switch } from '../../../shared/ui/switch/switch';
import { ThemeSwitcher } from '../../../shared/ui/theme-switcher/theme-switcher';
import { GOAL_NAMES } from '../../../core/settings/goal-names';

// A settings row as on a dashboard's settings page: what it is on the left, the control on the right.
const row =
  'flex flex-col gap-3 border-t border-line px-4 py-3.5 first-of-type:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6';
const rowLabel = 'text-sm font-medium';
const rowHint = 'mt-0.5 text-[13px] text-muted';
const group = 'block overflow-hidden rounded-lg bg-card shadow-card';
const groupLabel = 'label px-4 pt-3.5 pb-1';

/**
 * The settings, in three groups: Learning (goal, new cards, listening, reminder), App (theme,
 * language, sound, IPA) and Account (sign-in methods, sign out, delete). Learning and App settings
 * save as soon as they change, through `SettingsStore`; theme stays on this device.
 */
@Component({
  selector: 'app-settings-card',
  imports: [Button, LanguageSwitcher, Segmented, Switch, TextInput, ThemeSwitcher],
  host: { class: 'flex flex-col gap-4' },
  template: `
    @if (settings(); as s) {
      <section [class]="group" aria-labelledby="settings-learning">
        <h2 id="settings-learning" [class]="groupLabel" i18n="@@settings.group.learning">
          Learning
        </h2>
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.goal">Daily goal</p>
            <p [class]="rowHint" i18n="@@settings.goal.hint">
              XP to earn each day. Home's ring fills up to it.
            </p>
          </div>
          <app-segmented
            class="sm:w-80"
            i18n-label="@@settings.goal"
            label="Daily goal"
            [options]="goals"
            [value]="s.dailyGoalXp"
            (valueChange)="save({ dailyGoalXp: $event! })"
          />
        </div>
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.newCards">New cards a day</p>
            <p [class]="rowHint" i18n="@@settings.newCards.hint">
              How many new words Review brings in each day.
            </p>
          </div>
          <app-segmented
            class="sm:w-44"
            i18n-label="@@settings.newCards"
            label="New cards a day"
            [options]="newCards"
            [value]="s.newCardsPerDay"
            (valueChange)="save({ newCardsPerDay: $event! })"
          />
        </div>
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.listening">Listening exercises</p>
            <p [class]="rowHint" i18n="@@settings.listening.hint">
              Turn off when you can't play sound, e.g. on a train.
            </p>
          </div>
          <app-switch
            i18n-label="@@settings.listening"
            label="Listening exercises"
            [checked]="s.listeningExercises"
            (checkedChange)="save({ listeningExercises: $event })"
          />
        </div>
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.reminder">Daily reminder</p>
            <p [class]="rowHint" i18n="@@settings.reminder.hint">
              An email at this time on days you haven't practised yet.
            </p>
            @if (nextReminderAt(); as when) {
              <p class="meta mt-1" i18n="@@settings.reminder.next">Next email: {{ when }}</p>
            }
          </div>
          <div class="flex items-center gap-3">
            <input
              appInput
              type="time"
              class="w-28"
              i18n-aria-label="@@settings.reminder.time"
              aria-label="Reminder time"
              [value]="s.reminderTime"
              [disabled]="!s.reminderEnabled"
              (change)="saveTime($any($event.target).value)"
            />
            <app-switch
              i18n-label="@@settings.reminder"
              label="Daily reminder"
              [checked]="s.reminderEnabled"
              (checkedChange)="save({ reminderEnabled: $event })"
            />
          </div>
        </div>
      </section>
    }

    <section [class]="group" aria-labelledby="settings-app">
      <h2 id="settings-app" [class]="groupLabel" i18n="@@settings.group.app">App</h2>
      <div [class]="row">
        <div>
          <p [class]="rowLabel">{{ themeLabel }}</p>
          <p [class]="rowHint" i18n="@@profile.settings.theme.hint">
            Follow your device, or keep Glossodos light or dark.
          </p>
        </div>
        <app-theme-switcher labels class="self-start sm:self-auto" />
      </div>
      <div [class]="row">
        <div>
          <p [class]="rowLabel" i18n="@@profile.settings.language">Language</p>
          <p [class]="rowHint" i18n="@@profile.settings.language.hint">
            The language of menus and explanations.
          </p>
        </div>
        <app-language-switcher appearance="surface" class="self-start sm:self-auto" />
      </div>
      @if (settings(); as s) {
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.sound">Sound effects</p>
            <p [class]="rowHint" i18n="@@settings.sound.hint">
              Chimes for right and wrong answers and new tickets.
            </p>
          </div>
          <app-switch
            i18n-label="@@settings.sound"
            label="Sound effects"
            [checked]="s.soundEffects"
            (checkedChange)="save({ soundEffects: $event })"
          />
        </div>
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@settings.ipa">Show IPA</p>
            <p [class]="rowHint" i18n="@@settings.ipa.hint">
              Pronunciation under words, like /ˈhalo/.
            </p>
          </div>
          <app-switch
            i18n-label="@@settings.ipa"
            label="Show IPA"
            [checked]="s.showIpa"
            (checkedChange)="save({ showIpa: $event })"
          />
        </div>
      }
    </section>

    <section [class]="group" aria-labelledby="settings-account">
      <h2 id="settings-account" [class]="groupLabel" i18n="@@settings.group.account">Account</h2>
      @if (methods(); as m) {
        <div [class]="row">
          <div>
            <p [class]="rowLabel" i18n="@@account.methods.title">Sign-in methods</p>
            <p [class]="rowHint" data-methods>{{ methodsSummary() }}</p>
          </div>
          <button
            appButton
            type="button"
            class="shrink-0 self-start sm:self-auto"
            (click)="manageMethods.emit()"
            i18n="@@account.methods.manage"
          >
            Manage
          </button>
        </div>
      }
      <div [class]="row">
        <div>
          <p [class]="rowLabel" i18n="@@profile.account.signOut">Sign out</p>
          <p [class]="rowHint" i18n="@@profile.account.signOut.hint">
            Ends your session in this browser.
          </p>
        </div>
        <button
          appButton
          type="button"
          class="shrink-0 self-start sm:self-auto"
          (click)="signOut()"
          i18n="@@auth.signOut"
        >
          Sign out
        </button>
      </div>
      <div [class]="row">
        <div>
          <p [class]="rowLabel" i18n="@@account.delete.row">Delete account</p>
          <p [class]="rowHint" i18n="@@account.delete.hint">
            Removes your account and everything you've learned.
          </p>
        </div>
        <button
          appButton
          variant="danger-soft"
          type="button"
          class="shrink-0 self-start sm:self-auto"
          (click)="deleteAccount.emit()"
          i18n="@@account.delete.open"
        >
          Delete account…
        </button>
      </div>
    </section>
  `,
})
export class SettingsCard {
  readonly methods = input<SignInMethods | null>(null);
  /** When the next reminder email goes, as notifications scheduled it (ISO instant). */
  readonly nextReminder = input<string | null>(null);
  readonly manageMethods = output<void>();
  readonly deleteAccount = output<void>();

  private readonly store = inject(SettingsStore);
  private readonly auth = inject(AuthService);
  private readonly locale = inject(LOCALE_ID);

  protected readonly settings = this.store.settings;
  protected readonly row = row;
  protected readonly rowLabel = rowLabel;
  protected readonly rowHint = rowHint;
  protected readonly group = group;
  protected readonly groupLabel = groupLabel;
  protected readonly themeLabel = THEME_LABEL;

  protected readonly goals: SegmentedOption<DailyGoalXp>[] = DAILY_GOALS.map((xp) => ({
    value: xp,
    label: GOAL_NAMES[xp],
    sub: `${xp} XP`,
  }));
  protected readonly newCards: SegmentedOption<NewCardsPerDay>[] = NEW_CARDS_PER_DAY.map((n) => ({
    value: n,
    label: String(n),
  }));

  /**
   * "Fri, 12 Dec, 19:30" in the learner's zone. Hidden once the settings no longer match it: a new time
   * is scheduled a few seconds later, and the page shows it next time it loads.
   */
  protected readonly nextReminderAt = computed(() => {
    const s = this.settings();
    const at = this.nextReminder();
    return s?.reminderEnabled && at
      ? reminderLabel(at, s.reminderTime, s.timezone, this.locale)
      : null;
  });

  protected readonly methodsSummary = computed(() => {
    const m = this.methods();
    if (!m) return '';
    const passkeys = m.passkeys.length;
    const parts = [];
    if (m.password) parts.push($localize`:@@account.methods.summary.password:Password`);
    if (passkeys > 0) {
      // $localize has no plural rules; en, de and vi need only "one" and "other".
      parts.push(
        passkeys === 1
          ? $localize`:@@account.methods.summary.onePasskey:1 passkey`
          : $localize`:@@account.methods.summary.passkeys:${passkeys}:count: passkeys`,
      );
    }
    return parts.join(' · ');
  });

  protected save(changes: Partial<Settings>): void {
    void this.store.update(changes);
  }

  /** The time input reports on commit (change), not per keystroke, so this saves once. */
  protected saveTime(value: string): void {
    if (/^\d{2}:\d{2}$/.test(value) && value !== this.settings()?.reminderTime) {
      this.save({ reminderTime: value });
    }
  }

  protected signOut(): Promise<void> {
    return this.auth.logout();
  }
}

/** `at` as weekday, date and time in `timeZone`, or null when it isn't at `time` (`HH:mm`) there. */
export function reminderLabel(
  at: string,
  time: string,
  timeZone: string,
  locale: string,
): string | null {
  try {
    const when = new Date(at);
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    if (clock.format(when) !== time) return null;
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(when);
  } catch {
    // An unknown time zone.
    return null;
  }
}
