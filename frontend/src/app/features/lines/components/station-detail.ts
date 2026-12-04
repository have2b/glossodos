import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideLock, LucideRotateCcw } from '@lucide/angular';
import type { Station, StationDetail as Detail, Zone } from '../../../core/api/models';
import { ArticleWord } from '../../../shared/ui/article-word/article-word';
import { Button } from '../../../shared/ui/button/button';

const eyebrow = 'text-[11px] font-bold tracking-[0.08em] uppercase';
// German compounds ("Fahrkartenautomat") must break rather than overflow the 360px panel.
const name = 'mt-1.5 text-[30px] leading-none font-black hyphens-auto [overflow-wrap:anywhere]';
const fact = 'rounded-lg border border-line px-1 py-2.5';
const factValue = 'block font-display text-lg font-bold tabular-nums';
const factLabel = 'text-[11px] text-muted';

/**
 * The selected station: a navy header with its zone, name and subtitle, then its facts, description,
 * words, and what the learner can do there. The header comes from the route map at once; the rest
 * fills in when `detail` (the catalog's station) has loaded.
 */
@Component({
  imports: [ArticleWord, Button, LucideArrowRight, LucideLock, LucideRotateCcw, RouterLink],
  selector: 'app-station-detail',
  host: { class: 'block overflow-hidden rounded-xl border border-line bg-card' },
  template: `
    @let s = station();
    <!-- Keyed on the station, so picking another one replays the entrance. -->
    @for (key of [s.id]; track key) {
      <div class="bg-rail p-5 pr-14 text-rail-ink lg:pr-5" animate.enter="animate-fade-in">
        <p class="text-rail-muted" [class]="eyebrow">
          @if (s.exam) {
            <ng-container i18n="@@lines.detail.eyebrowExam"
              >Zone {{ zone().number }} · Interchange</ng-container
            >
          } @else {
            <ng-container i18n="@@lines.detail.eyebrow"
              >Zone {{ zone().number }} · Station {{ s.number }}</ng-container
            >
          }
        </p>
        <h2 [class]="name" [attr.lang]="lang()">{{ s.name }}</h2>
        <p class="mt-1.5 text-sm text-rail-muted">{{ s.subtitle }}</p>
      </div>

      <div class="stagger flex flex-col gap-4 px-5 pt-4.5 pb-5">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div [class]="fact">
            <b [class]="factValue" i18n="@@lines.minutes">{{ s.minutes }} min</b>
            <small [class]="factLabel" i18n="@@lines.detail.length">Length</small>
          </div>
          <div [class]="fact">
            @if (s.exam) {
              <b [class]="factValue">{{ detail()?.questions ?? '–' }}</b>
              <small [class]="factLabel" i18n="@@lines.detail.questions">Questions</small>
            } @else {
              <b [class]="factValue">{{ s.newWords }}</b>
              <small [class]="factLabel" i18n="@@lines.detail.newWords">New words</small>
            }
          </div>
          <div [class]="fact">
            <b [class]="factValue">{{ detail()?.xp ?? '–' }}</b>
            <small [class]="factLabel" i18n="@@lines.detail.xp">XP</small>
          </div>
        </div>

        @if (detail(); as d) {
          <p class="text-sm leading-[1.55] text-muted">{{ d.description }}</p>
          @if (!s.exam && d.words.length) {
            <div>
              <p class="mb-2 text-muted" [class]="eyebrow" i18n="@@lines.detail.words">
                Words in this station
              </p>
              <ul class="flex flex-wrap gap-1.5" [attr.lang]="lang()">
                @for (word of d.words; track word.id) {
                  <li
                    class="rounded-md border border-line px-2.25 py-1.25 text-[13px] font-semibold"
                  >
                    @if (word.article; as article) {
                      <app-article-word [article]="article">{{ word.lemma }}</app-article-word>
                    } @else {
                      {{ word.lemma }}
                    }
                  </li>
                }
              </ul>
            </div>
          }
        } @else if (failed()) {
          <p class="text-sm text-muted" i18n="@@lines.detail.failed">
            The details of this station couldn't be loaded.
          </p>
        } @else {
          <div class="flex flex-col gap-2" aria-hidden="true">
            <span class="h-3.5 w-full animate-pulse rounded bg-soft"></span>
            <span class="h-3.5 w-2/3 animate-pulse rounded bg-soft"></span>
          </div>
        }

        @switch (state()) {
          @case ('now') {
            <a appButton variant="accent" [routerLink]="['/practice', s.id]">
              @if (s.exam) {
                <ng-container i18n="@@lines.cta.startExam">Start the interchange</ng-container>
              } @else {
                <ng-container i18n="@@lines.cta.start">Start lesson</ng-container>
              }
              <svg lucideArrowRight [size]="18" aria-hidden="true"></svg>
            </a>
          }
          @case ('done') {
            <a appButton [routerLink]="['/practice', s.id]">
              <svg lucideRotateCcw [size]="18" aria-hidden="true"></svg>
              <ng-container i18n="@@lines.cta.again">Practise again</ng-container>
            </a>
          }
          @case ('locked') {
            <button appButton type="button" disabled>
              <svg lucideLock [size]="18" aria-hidden="true"></svg>
              @if (s.exam || !previous()) {
                <ng-container i18n="@@lines.cta.lockedExam"
                  >Reach this interchange first</ng-container
                >
              } @else {
                <ng-container i18n="@@lines.cta.locked"
                  >Unlocks after {{ previous() }}</ng-container
                >
              }
            </button>
          }
        }
      </div>
    }
  `,
})
export class StationDetail {
  /** The station as the route map has it. */
  readonly station = input.required<Station>();
  readonly zone = input.required<Zone>();
  /** The catalog's details, undefined while loading. */
  readonly detail = input<Detail>();
  /** The details failed to load. */
  readonly failed = input(false);
  /** Name of the station before this one, for "Unlocks after …". */
  readonly previous = input<string | null>(null);
  /** The course language, for the station name and words. */
  readonly lang = input<string | null>(null);

  protected readonly state = () => this.station().state;
  protected readonly eyebrow = eyebrow;
  protected readonly name = name;
  protected readonly fact = fact;
  protected readonly factValue = factValue;
  protected readonly factLabel = factLabel;
}
