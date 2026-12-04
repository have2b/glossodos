import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { LucideCheck } from '@lucide/angular';
import type { Station, StationState, Zone } from '../../../core/api/models';
import { Pill } from '../../../shared/ui/pill/pill';

/** The node on the line: a circle, or a rounded square for an interchange. */
function nodeClasses(station: Station): string {
  const state: StationState | 'unknown' = station.state ?? 'unknown';
  const shape = station.exam ? 'size-7.5 rounded-md' : 'rounded-full';
  if (state === 'now') {
    return `${shape} ${station.exam ? '' : 'size-6.5'} border-4 border-card bg-accent ring-3 ring-accent`;
  }
  const size = station.exam ? '' : 'size-5';
  const fill = state === 'done' ? 'bg-(--route)' : 'bg-card';
  const border = state === 'locked' ? 'border-line' : 'border-(--route)';
  return `${shape} ${size} border-4 ${border} ${fill}`;
}

function buttonClasses(station: Station, selected: boolean): string {
  const base =
    'my-0.75 flex w-full min-w-0 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-line hover:bg-card';
  if (station.state === 'now') return `${base} border-accent bg-card hover:border-accent`;
  if (selected) return `${base} border-ink bg-card hover:border-ink`;
  return `${base} border-transparent`;
}

interface Row {
  station: Station;
  /** Where the vertical line starts and ends: from the middle for a zone's first stop, to the middle for the last stop. */
  rail: string;
  node: string;
}

/**
 * The course drawn as a vertical transit line: zones with their stations, done ones filled in,
 * "you are here" in orange, locked ones grey. Each station is a button that selects it.
 *
 * Only one station is in the tab order (the selected one at first); the up and down arrows,
 * Home and End move between stations.
 * The line color comes from `color` (a CSS color) through the `--route` variable.
 */
@Component({
  imports: [LucideCheck, Pill],
  selector: 'app-route-map',
  host: { class: 'block', '[style.--route]': 'color()' },
  template: `
    @for (zone of rows(); track zone.id; let firstZone = $first) {
      <section class="mb-1.5" [attr.aria-labelledby]="'zone-' + zone.id">
        <div class="pr-0 pb-2 pl-13" [class]="firstZone ? 'pt-0' : 'pt-3.5'">
          <p class="text-[11px] font-bold tracking-[0.08em] text-accent-ink uppercase">
            <ng-container i18n="@@lines.zone">Zone {{ zone.number }}</ng-container>
          </p>
          <h3 class="text-base font-extrabold" [id]="'zone-' + zone.id" [attr.lang]="lang()">
            {{ zone.title }}
          </h3>
        </div>

        <ol class="relative">
          @for (row of zone.rows; track row.station.id) {
            @let s = row.station;
            <li class="relative grid grid-cols-[40px_1fr] gap-3">
              <span class="absolute left-4.5 w-1" [class]="row.rail" aria-hidden="true"></span>
              <span class="relative z-1 grid w-10 place-items-center" aria-hidden="true">
                <i class="relative block" [class]="row.node">
                  @if (s.state === 'now') {
                    <!-- "You are here" breathes: a soft ring that grows and fades. -->
                    <span
                      class="absolute -inset-1 animate-ping-soft rounded-[inherit] bg-accent/50"
                    ></span>
                  }
                </i>
              </span>
              <button
                type="button"
                [attr.data-station]="s.id"
                [class]="buttonClasses(s, s.id === selectedId())"
                [attr.aria-current]="s.id === selectedId() ? 'true' : null"
                [attr.aria-controls]="controls() || null"
                [tabindex]="s.id === focusId() ? 0 : -1"
                (click)="select.emit(s.id)"
                (keydown)="onKey($event)"
              >
                <!-- Below 400px a long state ("Bạn đang ở đây") wraps under the name instead of squeezing it. -->
                <span class="min-w-[60%] flex-1">
                  <b
                    class="block truncate text-[15px]"
                    [class.text-muted]="s.state === 'locked'"
                    [class.font-display]="s.exam"
                    [class.font-extrabold]="s.exam"
                    [attr.lang]="lang()"
                    >{{ s.name }}</b
                  >
                  <small class="block text-[12.5px] text-muted">
                    @if (s.exam) {
                      <ng-container i18n="@@lines.interchangePrefix">Interchange ·</ng-container>
                    }
                    {{ s.subtitle }}
                  </small>
                </span>
                <span class="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
                  @switch (s.state) {
                    @case ('done') {
                      <svg lucideCheck [size]="18" aria-hidden="true"></svg>
                      <span class="sr-only" i18n="@@lines.state.done">Done</span>
                    }
                    @case ('now') {
                      <app-pill tone="accent" dot i18n="@@lines.state.now">You are here</app-pill>
                    }
                    @default {
                      <span class="meta" i18n="@@lines.minutes">{{ s.minutes }} min</span>
                      @if (s.state === 'locked') {
                        <span class="sr-only" i18n="@@lines.state.locked">Locked</span>
                      }
                    }
                  }
                </span>
              </button>
            </li>
          }
        </ol>
      </section>
    }
  `,
})
export class RouteMap {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly zones = input.required<readonly Zone[]>();
  /** The line color as CSS, e.g. `var(--orange-line)`. */
  readonly color = input.required<string>();
  readonly selectedId = input<string | null>(null);
  /** The course language, for the station and zone names. */
  readonly lang = input<string | null>(null);
  /** Id of the panel that shows the selected station. */
  readonly controls = input<string>();
  readonly select = output<string>();

  protected readonly buttonClasses = buttonClasses;

  protected readonly rows = computed(() => {
    const zones = this.zones();
    const lastZone = zones.length - 1;
    return zones.map((zone, z) => ({
      id: zone.id,
      number: zone.number,
      title: zone.title,
      rows: zone.stations.map((station, i): Row => ({
        station,
        rail: [
          i === 0 ? 'top-1/2' : 'top-0',
          z === lastZone && i === zone.stations.length - 1 ? 'bottom-1/2' : 'bottom-0',
          station.state === 'locked' ? 'bg-line' : 'bg-(--route)',
        ].join(' '),
        node: nodeClasses(station),
      })),
    }));
  });

  /** The station that takes Tab: the selected one (or the first) until the arrow keys move on. */
  protected readonly focusId = linkedSignal<string | null>(() => {
    const ids = this.zones().flatMap((z) => z.stations.map((s) => s.id));
    const selected = this.selectedId();
    return selected && ids.includes(selected) ? selected : (ids[0] ?? null);
  });

  protected onKey(event: KeyboardEvent): void {
    const buttons = Array.from(
      this.host.nativeElement.querySelectorAll<HTMLButtonElement>('button[data-station]'),
    );
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    const target = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (target === undefined || index < 0) return;
    event.preventDefault();
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, target))];
    this.focusId.set(next.dataset['station'] ?? null);
    next.focus();
  }
}
