import {
  Component,
  ElementRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideKeyRound, LucidePencil, LucideTrash2, LucideX } from '@lucide/angular';
import { ApiError } from '../../../core/api/api-error';
import type { Passkey, SignInMethods } from '../../../core/api/models';
import { authErrorMessage } from '../../../core/auth/auth-errors';
import { AuthService, PasskeyCancelled } from '../../../core/auth/auth.service';
import { Button } from '../../../shared/ui/button/button';
import { IconButton } from '../../../shared/ui/icon-button/icon-button';
import { TextInput } from '../../../shared/ui/input/input';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { ProfileService } from '../data/profile.service';
import { ReauthForm } from './reauth-form';

const dialogClass =
  'm-auto w-[min(94vw,480px)] rounded-xl bg-popover p-0 text-ink shadow-pop backdrop:bg-backdrop open:animate-scale-in open:backdrop:animate-fade-in';

/**
 * The account's ways in: the password (set, change, remove) and passkeys (add, rename, remove).
 * Identity refuses to remove the last one, and asks for a recent sign-in before removing one or
 * setting a first password; then the dialog shows "Confirm it's you" and retries.
 */
@Component({
  selector: 'app-sign-in-methods-dialog',
  imports: [
    Button,
    IconButton,
    LucideKeyRound,
    LucidePencil,
    LucideTrash2,
    LucideX,
    ReauthForm,
    TextInput,
  ],
  template: `
    <dialog #dialog [class]="dialogClass" aria-labelledby="methods-title" (close)="open.set(false)">
      <div class="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
        <h2 id="methods-title" class="text-base font-semibold" i18n="@@account.methods.title">
          Sign-in methods
        </h2>
        <button
          appIconButton
          tone="rail"
          type="button"
          i18n-aria-label="@@ui.close"
          aria-label="Close"
          (click)="open.set(false)"
        >
          <svg lucideX [size]="16"></svg>
        </button>
      </div>

      <div class="flex flex-col gap-5 px-5 py-4">
        <section aria-labelledby="password-title">
          <div class="flex items-center justify-between gap-3">
            <div>
              <h3 id="password-title" class="text-sm font-medium" i18n="@@auth.password">
                Password
              </h3>
              <p class="text-[13px] text-muted">
                @if (methods().password) {
                  <ng-container i18n="@@account.methods.password.set">Set</ng-container>
                } @else {
                  <ng-container i18n="@@account.methods.password.none"
                    >Not set: you sign in with a passkey.</ng-container
                  >
                }
              </p>
            </div>
            <div class="flex shrink-0 gap-1.5">
              @if (methods().password && methods().passkeys.length > 0) {
                <button
                  appButton
                  variant="ghost"
                  type="button"
                  [disabled]="busy()"
                  (click)="removePassword()"
                  i18n="@@account.methods.remove"
                >
                  Remove
                </button>
              }
              <button
                appButton
                type="button"
                [disabled]="busy()"
                (click)="editingPassword.set(!editingPassword())"
              >
                @if (methods().password) {
                  <ng-container i18n="@@account.methods.password.change">Change</ng-container>
                } @else {
                  <ng-container i18n="@@account.methods.password.add">Set a password</ng-container>
                }
              </button>
            </div>
          </div>
          @if (editingPassword()) {
            <form class="mt-3 grid gap-2" (submit)="$event.preventDefault(); savePassword()">
              @if (methods().password) {
                <label class="grid gap-1 text-[13px]">
                  <span class="text-muted" i18n="@@account.methods.password.current"
                    >Current password</span
                  >
                  <input
                    appInput
                    type="password"
                    name="current"
                    autocomplete="current-password"
                    [value]="current()"
                    (input)="current.set($any($event.target).value)"
                  />
                </label>
              }
              <label class="grid gap-1 text-[13px]">
                <span class="text-muted" i18n="@@account.methods.password.new">New password</span>
                <input
                  appInput
                  type="password"
                  name="new"
                  autocomplete="new-password"
                  minlength="8"
                  [value]="next()"
                  (input)="next.set($any($event.target).value)"
                />
              </label>
              <div class="flex justify-end">
                <button
                  appButton
                  variant="primary"
                  type="submit"
                  [disabled]="busy() || next().length < 8 || (methods().password && !current())"
                  i18n="@@account.methods.password.save"
                >
                  Save password
                </button>
              </div>
            </form>
          }
        </section>

        <section aria-labelledby="passkeys-title">
          <div class="flex items-center justify-between gap-3">
            <h3 id="passkeys-title" class="text-sm font-medium" i18n="@@account.methods.passkeys">
              Passkeys
            </h3>
            @if (passkeysSupported()) {
              <button
                appButton
                variant="soft"
                type="button"
                [disabled]="busy()"
                (click)="addPasskey()"
              >
                <svg lucideKeyRound [size]="14" aria-hidden="true"></svg>
                <ng-container i18n="@@auth.passkey.add">Add a passkey</ng-container>
              </button>
            }
          </div>
          @if (methods().passkeys.length === 0) {
            <p class="mt-1 text-[13px] text-muted" i18n="@@account.methods.passkeys.none">
              None yet. A passkey signs you in with your fingerprint, face or screen lock.
            </p>
          } @else {
            <ul class="mt-2 divide-y divide-line rounded-md shadow-card">
              @for (passkey of methods().passkeys; track passkey.id) {
                <li class="flex items-center gap-2 px-3 py-2">
                  @if (renaming() === passkey.id) {
                    <form
                      class="flex flex-1 gap-2"
                      (submit)="$event.preventDefault(); rename(passkey)"
                    >
                      <input
                        appInput
                        class="flex-1"
                        name="name"
                        maxlength="60"
                        i18n-aria-label="@@account.methods.passkeys.name"
                        aria-label="Passkey name"
                        [value]="name()"
                        (input)="name.set($any($event.target).value)"
                      />
                      <button
                        appButton
                        variant="primary"
                        type="submit"
                        [disabled]="busy() || !name().trim()"
                        i18n="@@account.methods.save"
                      >
                        Save
                      </button>
                    </form>
                  } @else {
                    <svg
                      lucideKeyRound
                      [size]="16"
                      class="shrink-0 text-muted"
                      aria-hidden="true"
                    ></svg>
                    <div class="min-w-0 flex-1">
                      <p class="truncate text-sm">{{ passkey.name || unnamed }}</p>
                      <p class="meta text-[11px] text-muted">{{ added(passkey) }}</p>
                    </div>
                    <button
                      appIconButton
                      tone="rail"
                      type="button"
                      i18n-aria-label="@@account.methods.passkeys.rename"
                      aria-label="Rename passkey"
                      [disabled]="busy()"
                      (click)="startRename(passkey)"
                    >
                      <svg lucidePencil [size]="14"></svg>
                    </button>
                    @if (canRemovePasskey()) {
                      <button
                        appIconButton
                        tone="rail"
                        type="button"
                        i18n-aria-label="@@account.methods.passkeys.remove"
                        aria-label="Remove passkey"
                        [disabled]="busy()"
                        (click)="removePasskey(passkey)"
                      >
                        <svg lucideTrash2 [size]="14"></svg>
                      </button>
                    }
                  }
                </li>
              }
            </ul>
          }
        </section>

        @if (reauth()) {
          <app-reauth-form
            [email]="email()"
            [password]="methods().password"
            [passkey]="methods().passkeys.length > 0"
            (confirmed)="retry()"
          />
        }
        @if (error(); as message) {
          <p class="text-[13px] text-bad" role="alert">{{ message }}</p>
        }
      </div>
    </dialog>
  `,
})
export class SignInMethodsDialog {
  readonly methods = input.required<SignInMethods>();
  readonly email = input<string | null>(null);
  readonly open = model(false);
  /** Something changed: the page reloads the methods. */
  readonly changed = output<void>();

  private readonly profile = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly toasts = inject(ToastService);
  private readonly dates = new Intl.DateTimeFormat(inject(LOCALE_ID), { dateStyle: 'medium' });
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly dialogClass = dialogClass;
  protected readonly unnamed = $localize`:@@account.methods.passkeys.unnamed:Passkey`;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reauth = signal(false);
  protected readonly editingPassword = signal(false);
  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly renaming = signal<string | null>(null);
  protected readonly name = signal('');
  protected readonly passkeysSupported = signal(false);

  /** The last passkey can go only while there is a password. */
  protected readonly canRemovePasskey = computed(
    () => this.methods().password || this.methods().passkeys.length > 1,
  );

  /** What to retry once the user has confirmed it's them. */
  private pending: (() => Promise<void>) | null = null;

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open() && !dialog.open) {
        this.passkeysSupported.set(this.auth.passkeysSupported());
        dialog.showModal();
      } else if (!this.open() && dialog.open) {
        dialog.close();
      }
      if (!this.open()) this.reset();
    });
  }

  protected added(passkey: Passkey): string {
    return $localize`:@@account.methods.passkeys.added:Added ${this.dates.format(new Date(passkey.createdAt))}:date:`;
  }

  protected startRename(passkey: Passkey): void {
    this.renaming.set(passkey.id);
    this.name.set(passkey.name ?? '');
  }

  protected rename(passkey: Passkey): Promise<void> {
    const name = this.name().trim();
    return this.run(
      () => this.profile.renamePasskey(passkey.id, name),
      $localize`:@@account.methods.passkeys.renamed:Passkey renamed.`,
    );
  }

  protected removePasskey(passkey: Passkey): Promise<void> {
    return this.run(
      () => this.profile.removePasskey(passkey.id),
      $localize`:@@account.methods.passkeys.removed:Passkey removed.`,
    );
  }

  protected removePassword(): Promise<void> {
    return this.run(
      () => this.profile.removePassword(),
      $localize`:@@account.methods.password.removed:Password removed. Sign in with your passkey from now on.`,
    );
  }

  protected savePassword(): Promise<void> {
    const current = this.methods().password ? this.current() : undefined;
    const next = this.next();
    return this.run(
      () => this.profile.setPassword(next, current),
      $localize`:@@account.methods.password.saved:Password saved.`,
    );
  }

  protected async addPasskey(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.addPasskey();
      this.done(
        $localize`:@@auth.passkey.added:Passkey added. Next time, sign in with it instead of your password.`,
      );
    } catch (error) {
      if (!(error instanceof PasskeyCancelled)) this.error.set(authErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async retry(): Promise<void> {
    this.reauth.set(false);
    const pending = this.pending;
    if (pending) await pending();
  }

  /** Runs a change; a stale sign-in asks to confirm and keeps the change to retry. */
  private async run(change: () => Promise<void>, success: string): Promise<void> {
    const attempt = async () => {
      this.busy.set(true);
      this.error.set(null);
      try {
        await change();
        this.pending = null;
        this.done(success);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'reauth-required') {
          this.pending = attempt;
          this.reauth.set(true);
        } else {
          this.error.set(authErrorMessage(error));
        }
      } finally {
        this.busy.set(false);
      }
    };
    await attempt();
  }

  private done(message: string): void {
    this.toasts.show(message, 'good');
    this.editingPassword.set(false);
    this.renaming.set(null);
    this.current.set('');
    this.next.set('');
    this.changed.emit();
  }

  private reset(): void {
    this.error.set(null);
    this.reauth.set(false);
    this.pending = null;
    this.editingPassword.set(false);
    this.renaming.set(null);
    this.current.set('');
    this.next.set('');
  }
}
