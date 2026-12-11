import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { Profile } from '../../../core/api/models';
import { initials } from '../../../layout/app-shell/shell-data.service';
import { lineColor } from '../../lines/line-color';
import { LANGUAGES } from '../../../shared/ui/language-switcher/language-switcher';

/**
 * The learner's pass, shaped like an ID card: an ink band with the pass number, the avatar overlapping
 * it, the name in the display face, email and native language, the lines they ride, and three facts.
 */
@Component({
  selector: 'app-pass-card',
  host: { class: 'block overflow-hidden rounded-xl bg-card shadow-card' },
  template: `
    <div class="flex items-center justify-between bg-ink px-4 pt-3 pb-9 text-bg">
      <p class="label text-bg/70" i18n="@@profile.pass.label">Glossodos pass</p>
      @if (profile().pass; as pass) {
        <p class="meta text-xs text-bg/90" data-pass-number>№ {{ pass.number }}</p>
      }
    </div>
    <div class="px-4 pb-4">
      <div
        class="-mt-7 grid size-14 place-items-center rounded-full bg-accent text-lg font-semibold text-on-accent ring-4 ring-card"
        aria-hidden="true"
      >
        {{ avatar() }}
      </div>
      <h2 class="display mt-2 text-2xl leading-tight break-words">{{ profile().name }}</h2>
      @if (profile().email; as email) {
        <p class="text-sm text-muted break-all">{{ email }}</p>
      }
      <dl class="mt-3 grid gap-1 text-[13px]">
        @if (speaks(); as language) {
          <div class="flex gap-1.5">
            <dt class="text-muted" i18n="@@profile.pass.speaks">Speaks</dt>
            <dd [attr.lang]="profile().nativeLanguage">{{ language }}</dd>
          </div>
        }
        @if (since(); as date) {
          <div class="flex gap-1.5">
            <dt class="text-muted" i18n="@@profile.pass.since">Riding since</dt>
            <dd>{{ date }}</dd>
          </div>
        }
      </dl>
      @if (profile().courses; as courses) {
        @if (courses.length > 0) {
          <ul
            class="mt-3 flex flex-wrap gap-1.5"
            i18n-aria-label="@@profile.pass.lines"
            aria-label="Lines"
          >
            @for (course of courses; track course.id) {
              <li
                class="inline-flex items-center gap-1.5 rounded-sm bg-soft px-1.5 py-0.5 text-xs font-medium"
              >
                <span class="size-2 rounded-full" [style.background]="color(course.color)"></span>
                {{ course.name }} · {{ course.level }}
              </li>
            }
          </ul>
        }
      }
      <dl class="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] text-muted" i18n="@@profile.pass.streak">Day streak</dt>
          <dd class="meta text-lg font-semibold text-attention-ink">
            {{ show(profile().stats.streak) }}
          </dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] text-muted" i18n="@@profile.pass.interchanges">Interchanges</dt>
          <dd class="meta text-lg font-semibold text-complete">
            {{ show(profile().stats.interchanges) }}
          </dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] text-muted" i18n="@@profile.pass.totalXp">Total XP</dt>
          <dd class="meta text-lg font-semibold text-progress-ink">
            {{ show(profile().stats.totalXp) }}
          </dd>
        </div>
      </dl>
    </div>
  `,
})
export class PassCard {
  readonly profile = input.required<Profile>();

  private readonly locale = inject(LOCALE_ID);
  private readonly numbers = new Intl.NumberFormat(this.locale);

  protected readonly avatar = computed(() => initials(this.profile().name));
  protected readonly speaks = computed(
    () => LANGUAGES.find((l) => l.code === this.profile().nativeLanguage)?.name ?? null,
  );
  protected readonly since = computed(() => {
    const since = this.profile().pass?.since;
    return since
      ? new Intl.DateTimeFormat(this.locale, {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${since}T00:00:00Z`))
      : null;
  });

  protected color = lineColor;

  /** A dash when the service that knows it didn't answer. */
  protected show(value: number | null): string {
    return value === null ? '–' : this.numbers.format(value);
  }
}
