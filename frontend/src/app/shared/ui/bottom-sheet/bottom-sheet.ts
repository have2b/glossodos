import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { LucideX } from '@lucide/angular';
import { IconButton } from '../icon-button/icon-button';

/** Matches Tailwind's `lg` breakpoint: from here the panel sits beside the content. */
const SHEET_QUERY = '(max-width: 1023.98px)';

/**
 * Details panel, e.g. a station on the Lines page.
 * - Below 1024px it is a sheet that slides up from the bottom (420px wide on the right from 640px),
 *   over a dark scrim, with a close button. Escape or a click on the scrim closes it.
 *   While closed it is inert, so its content can't be focused off screen.
 * - From 1024px it is a normal panel: place it in a grid column; it sticks to the top while
 *   the page scrolls. `open` doesn't matter there.
 *
 * <app-bottom-sheet label="Station details" [(open)]="detailOpen">…</app-bottom-sheet>
 */
@Component({
  imports: [IconButton, LucideX],
  selector: 'app-bottom-sheet',
  host: {
    class: 'contents',
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <!-- Fades with the sheet; invisible (not display:none) so the fade-out can play. -->
    <div
      class="fixed inset-0 z-19 bg-[#0b152666] transition-[opacity,visibility] duration-250 ease-out lg:hidden"
      [class]="open() ? 'visible opacity-100' : 'invisible opacity-0'"
      (click)="close()"
      aria-hidden="true"
    ></div>

    <aside
      class="fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-250 ease-out motion-reduce:transition-none sm:left-auto sm:w-105 lg:sticky lg:top-0 lg:z-auto lg:w-auto lg:translate-y-0 lg:self-start lg:p-0 lg:transition-none"
      [class]="open() ? '' : 'translate-y-[105%]'"
      [attr.role]="modal() ? 'dialog' : null"
      [attr.aria-modal]="modal() ? 'true' : null"
      [attr.aria-label]="label()"
      [inert]="isSheet() && !open()"
    >
      <div
        class="relative max-h-[78dvh] overflow-y-auto rounded-xl shadow-[0_-10px_40px_#0005] lg:max-h-none lg:overflow-visible lg:shadow-none"
      >
        <ng-content />
        <button
          #closeButton
          appIconButton
          tone="rail"
          type="button"
          i18n-aria-label="@@bottomSheet.close"
          aria-label="Close"
          class="absolute top-3 right-3 lg:hidden"
          (click)="close()"
        >
          <svg lucideX [size]="18" aria-hidden="true"></svg>
        </button>
      </div>
    </aside>
  `,
})
export class BottomSheet {
  readonly open = model(false);
  /** Names the panel for screen readers. */
  readonly label = input.required<string>();

  /** True below 1024px, where the panel is a sheet. Stays false on the server. */
  protected readonly isSheet = signal(false);
  protected readonly modal = computed(() => this.isSheet() && this.open());

  private readonly closeButton = viewChild.required('closeButton', { read: ElementRef });
  /** Element focused before the sheet opened, to return focus to on close. */
  private returnFocus: HTMLElement | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const query = window.matchMedia(SHEET_QUERY);
      const update = () => this.isSheet.set(query.matches);
      update();
      query.addEventListener('change', update);
      destroyRef.onDestroy(() => query.removeEventListener('change', update));
    });

    // Move focus into the sheet when it opens, and back where it was when it closes.
    // After render, because the panel is still inert until the template has updated.
    afterRenderEffect(() => {
      if (this.modal()) {
        this.returnFocus = document.activeElement as HTMLElement | null;
        (this.closeButton().nativeElement as HTMLElement).focus();
      } else if (this.returnFocus) {
        this.returnFocus.focus();
        this.returnFocus = null;
      }
    });
  }

  close(): void {
    if (this.open()) this.open.set(false);
  }
}
