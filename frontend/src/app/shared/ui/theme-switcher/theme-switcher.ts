import { Component, booleanAttribute, inject, input } from '@angular/core';
import {
  LucideDynamicIcon,
  LucideMonitor,
  LucideMoon,
  LucideSun,
  type LucideIcon,
} from '@lucide/angular';
import { THEME_LABEL, THEME_MODES, ThemeMode, ThemeService } from '../../../core/theme/theme.service';

const ICONS: Record<ThemeMode, LucideIcon> = {
  system: LucideMonitor,
  light: LucideSun,
  dark: LucideMoon,
};

/**
 * System / light / dark as three toggle buttons (aria-pressed) with icons. The choice is saved
 * by ThemeService and applied before first paint on the next visit. With `labels`, the names
 * show next to the icons (Profile settings); without, it's a compact icon group (top bar).
 *
 * <app-theme-switcher />
 * <app-theme-switcher labels />
 */
@Component({
  imports: [LucideDynamicIcon],
  selector: 'app-theme-switcher',
  host: {
    role: 'group',
    '[attr.aria-label]': 'label',
    class: 'inline-flex items-center gap-0.5 rounded-lg border border-line bg-soft p-0.5',
  },
  template: `
    @for (mode of modes; track mode.value) {
      <button
        type="button"
        class="inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[13px] font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-[inset_0_0_0_1px_var(--line-strong)]"
        [class]="labels() ? 'px-2.5' : 'w-7'"
        [attr.aria-pressed]="mode.value === theme.mode()"
        [attr.aria-label]="labels() ? null : mode.label"
        [title]="mode.label"
        (click)="theme.setMode(mode.value)"
      >
        <svg [lucideIcon]="icons[mode.value]" [size]="15" aria-hidden="true"></svg>
        @if (labels()) {
          {{ mode.label }}
        }
      </button>
    }
  `,
})
export class ThemeSwitcher {
  protected readonly theme = inject(ThemeService);
  protected readonly modes = THEME_MODES;
  protected readonly icons = ICONS;
  protected readonly label = THEME_LABEL;

  readonly labels = input(false, { transform: booleanAttribute });
}
