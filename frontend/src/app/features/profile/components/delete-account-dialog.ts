import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { ApiError } from '../../../core/api/api-error';
import { authErrorMessage } from '../../../core/auth/auth-errors';
import { AuthService } from '../../../core/auth/auth.service';
import { Button } from '../../../shared/ui/button/button';
import { TextInput } from '../../../shared/ui/input/input';
import { ToastService } from '../../../shared/ui/toast/toast.service';
import { ProfileService } from '../data/profile.service';
import { ReauthForm } from './reauth-form';

/** The word to type, in the UI language, so the confirmation is deliberate. */
export const DELETE_WORD = $localize`:Word typed to confirm deleting the account; keep it one simple word@@account.delete.word:delete`;

/** Compared without case or accents: "xoá" and "xóa", "loschen" and "löschen" all count. */
function plain(text: string): string {
  return text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/**
 * Deleting the account: says what goes, asks to type a word, confirms it's the user if the sign-in
 * is old, then deletes everything and signs out. Each service removes its data from the
 * account-deleted event.
 */
@Component({
  selector: 'app-delete-account-dialog',
  imports: [Button, ReauthForm, TextInput],
  template: `
    <dialog
      #dialog
      class="m-auto w-[min(94vw,440px)] rounded-xl bg-popover p-5 text-ink shadow-pop backdrop:bg-backdrop open:animate-scale-in open:backdrop:animate-fade-in"
      aria-labelledby="delete-title"
      aria-describedby="delete-body"
      (close)="open.set(false)"
    >
      <h2 id="delete-title" class="text-lg font-semibold" i18n="@@account.delete.title">
        Delete your account?
      </h2>
      <div id="delete-body" class="mt-1 text-sm text-muted">
        <p i18n="@@account.delete.body">
          Your pass, lines, progress, cards, tickets and settings are removed from every service.
          This can't be undone.
        </p>
      </div>
      <label class="mt-4 grid gap-1 text-[13px]">
        <span i18n="@@account.delete.type"
          >Type <b class="meta text-ink">{{ word }}</b> to confirm</span
        >
        <input
          appInput
          name="confirm"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          [value]="typed()"
          (input)="typed.set($any($event.target).value)"
        />
      </label>
      @if (reauth()) {
        <app-reauth-form
          class="mt-3 block"
          [email]="email()"
          [password]="hasPassword()"
          [passkey]="hasPasskey()"
          (confirmed)="remove()"
        />
      }
      @if (error(); as message) {
        <p class="mt-2 text-[13px] text-bad" role="alert">{{ message }}</p>
      }
      <div class="mt-5 flex flex-wrap justify-end gap-2">
        <button appButton type="button" (click)="open.set(false)" i18n="@@account.delete.keep">
          Keep my account
        </button>
        <button
          appButton
          variant="danger"
          type="button"
          [disabled]="!confirmed() || busy()"
          (click)="remove()"
          i18n="@@account.delete.confirm"
        >
          Delete account
        </button>
      </div>
    </dialog>
  `,
})
export class DeleteAccountDialog {
  readonly email = input<string | null>(null);
  readonly hasPassword = input(true);
  readonly hasPasskey = input(false);
  readonly open = model(false);

  private readonly profile = inject(ProfileService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly word = DELETE_WORD;
  protected readonly typed = signal('');
  protected readonly busy = signal(false);
  protected readonly reauth = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmed = computed(() => plain(this.typed()) === plain(DELETE_WORD));

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open() && !dialog.open) dialog.showModal();
      else if (!this.open() && dialog.open) dialog.close();
      if (!this.open()) {
        this.typed.set('');
        this.reauth.set(false);
        this.error.set(null);
      }
    });
  }

  protected async remove(): Promise<void> {
    if (!this.confirmed()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.profile.deleteAccount();
      this.open.set(false);
      // The gateway ended the session with the account.
      this.auth.sessionEnded();
      this.toasts.show(
        $localize`:@@account.delete.done:Your account is deleted. Goodbye from Bao!`,
        'info',
      );
      await this.router.navigateByUrl('/auth');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'reauth-required') {
        this.reauth.set(true);
      } else {
        this.error.set(authErrorMessage(error));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
