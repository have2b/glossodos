import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight } from '@lucide/angular';
import type { NextStation } from '../../../core/api/models';
import { SettingsStore } from '../../../core/settings/settings.store';
import { Button } from '../../../shared/ui/button/button';
import { Mascot } from '../../../shared/ui/mascot/mascot';
import { TransitTrack, type TransitStop } from '../../../shared/ui/transit-track/transit-track';
import { languageOf } from '../course-language';

/**
 * "You are here": the next station on the active line, the stops around it, and the screen's one
 * press button, Continue lesson.
 */
@Component({
  imports: [Button, LucideArrowRight, Mascot, RouterLink, TransitTrack],
  selector: 'app-next-station-hero',
  host: { class: 'block rounded-2xl bg-rail p-5 text-rail-ink shadow-card sm:p-6' },
  template: `
    @let n = next();
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0">
        <p class="label" i18n="@@home.next.label">
          Zone {{ n.zone }} · {{ n.course.name }} {{ n.course.level }}
        </p>
        <h2
          class="mt-1.5 text-[26px] leading-tight font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]"
          [attr.lang]="lang()"
        >
          {{ n.station.name }}
        </h2>
        @if (showIpa() && n.station.ipa) {
          <p class="meta mt-0.5" [attr.lang]="lang()">{{ n.station.ipa }}</p>
        }
        <p class="mt-1 text-rail-muted">{{ n.station.translation }}</p>
        <p class="meta mt-2 text-rail-muted" i18n="@@home.next.meta">
          {{ n.station.minutes }} min ·
          {n.station.newWords, plural, =1 {1 new word} other {{{ n.station.newWords }} new words}}
        </p>
      </div>
      <app-mascot pose="riding" [size]="88" class="shrink-0 max-sm:hidden" />
    </div>

    <app-transit-track
      class="mt-5"
      i18n-label="@@home.next.track"
      label="Stops around you"
      [stops]="stops()"
      [current]="n.current"
    />

    <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-rail-muted">
        @if (n.interchange; as x) {
          <ng-container i18n="@@home.next.interchange">{x.stops, plural,
            =0 {Interchange: {{ x.name }} is next}
            =1 {Interchange {{ x.name }} in 1 stop}
            other {Interchange {{ x.name }} in {{ x.stops }} stops}
          }</ng-container>
        }
      </p>
      <a appButton variant="press" [routerLink]="['/practice', n.station.id]">
        <ng-container i18n="@@home.next.continue">Continue lesson</ng-container>
        <svg lucideArrowRight [size]="16" aria-hidden="true"></svg>
      </a>
    </div>
  `,
})
export class NextStationHero {
  readonly next = input.required<NextStation>();
  protected readonly showIpa = inject(SettingsStore).showIpa;

  protected readonly lang = computed(() => languageOf(this.next().course.id));

  /** Neighbours' names only on wide screens; "you are here" always. */
  protected readonly stops = computed<TransitStop[]>(() =>
    this.next().track.map((s, i) => ({
      name: s.name,
      exam: s.exam,
      label: i === this.next().current ? 'always' : 'wide',
    })),
  );
}
