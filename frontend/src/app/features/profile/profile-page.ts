import { Component, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { LucideTriangleAlert } from '@lucide/angular';
import type { Profile } from '../../core/api/models';
import { SettingsStore } from '../../core/settings/settings.store';
import { PageTitleStrategy } from '../../core/title/page-title.strategy';
import { Button } from '../../shared/ui/button/button';
import { Card } from '../../shared/ui/card/card';
import { MissingPart } from '../../shared/ui/missing-part/missing-part';
import { DeleteAccountDialog } from './components/delete-account-dialog';
import { PassCard } from './components/pass-card';
import { SettingsCard } from './components/settings-card';
import { SignInMethodsDialog } from './components/sign-in-methods-dialog';
import { TicketsCard } from './components/tickets-card';
import { ProfileService } from './data/profile.service';

/**
 * Profile: the pass and tickets on the left (380px on desktop), the settings on the right; one
 * column below 1024px. One call (`GET /api/profile`); a part whose service didn't answer says so.
 * Settings save through `SettingsStore`, sign-in methods and deletion through dialogs.
 */
@Component({
  imports: [
    Button,
    Card,
    DeleteAccountDialog,
    LucideTriangleAlert,
    MissingPart,
    PassCard,
    SettingsCard,
    SignInMethodsDialog,
    TicketsCard,
  ],
  selector: 'app-profile-page',
  host: { class: 'mx-auto block max-w-280' },
  template: `
    <h1 class="sr-only">{{ title() }}</h1>
    @if (data(); as p) {
      <div
        class="grid items-start gap-4 lg:grid-cols-[380px_1fr] lg:gap-6"
        [attr.aria-busy]="profile.isLoading()"
      >
        <div class="flex flex-col gap-4 lg:gap-6">
          <app-pass-card [profile]="p" />
          @if (p.tickets; as tickets) {
            <app-tickets-card
              [tickets]="tickets.items"
              [earned]="tickets.earned"
              [total]="tickets.total"
            />
          } @else {
            <app-missing-part />
          }
        </div>
        <div class="flex flex-col gap-4">
          @if (!settings.settings() && p.missing.includes('learner')) {
            <app-missing-part />
          }
          <app-settings-card
            [methods]="p.signInMethods"
            [nextReminder]="p.nextReminder"
            (manageMethods)="methodsOpen.set(true)"
            (deleteAccount)="deleteOpen.set(true)"
          />
        </div>
      </div>

      @if (p.signInMethods; as methods) {
        <app-sign-in-methods-dialog
          [methods]="methods"
          [email]="p.email"
          [(open)]="methodsOpen"
          (changed)="profile.reload()"
        />
      }
      <app-delete-account-dialog
        [email]="p.email"
        [hasPassword]="p.signInMethods?.password ?? true"
        [hasPasskey]="(p.signInMethods?.passkeys?.length ?? 0) > 0"
        [(open)]="deleteOpen"
      />
    } @else if (profile.error()) {
      <app-card role="alert">
        <div class="flex items-start gap-3">
          <svg
            lucideTriangleAlert
            [size]="20"
            class="mt-0.5 shrink-0 text-accent-ink"
            aria-hidden="true"
          ></svg>
          <div>
            <p class="font-semibold" i18n="@@profile.error">Your profile couldn't be loaded.</p>
            <button appButton type="button" class="mt-3" (click)="profile.reload()">
              <ng-container i18n="@@progress.retry">Try again</ng-container>
            </button>
          </div>
        </div>
      </app-card>
    } @else {
      <div class="grid gap-4 lg:grid-cols-[380px_1fr] lg:gap-6" role="status" aria-busy="true">
        <span class="sr-only" i18n="@@profile.loading">Loading your profile…</span>
        <div class="flex flex-col gap-4" aria-hidden="true">
          <span class="h-72 animate-pulse rounded-xl bg-soft"></span>
          <span class="h-64 animate-pulse rounded-lg bg-soft"></span>
        </div>
        <span class="h-96 animate-pulse rounded-lg bg-soft" aria-hidden="true"></span>
      </div>
    }
  `,
})
export class ProfilePage {
  private readonly service = inject(ProfileService);
  protected readonly settings = inject(SettingsStore);
  protected readonly title = inject(PageTitleStrategy).pageTitle;

  protected readonly methodsOpen = signal(false);
  protected readonly deleteOpen = signal(false);

  protected readonly profile = rxResource({ stream: () => this.service.profile() });

  /** The last answer, kept while the page reloads after a change so nothing blinks. */
  protected readonly data = linkedSignal<Profile | undefined, Profile | undefined>({
    source: () => (this.profile.hasValue() ? this.profile.value() : undefined),
    computation: (next, previous) => next ?? previous?.value,
  });

  constructor() {
    // The aggregate brings the settings too: the store (and every page reading it) gets the fresh ones.
    effect(() => {
      const settings = this.data()?.settings;
      if (settings) untracked(() => this.settings.adopt(settings));
    });
  }
}
