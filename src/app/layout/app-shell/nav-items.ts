import {
  LucideChartNoAxesColumn,
  LucideHouse,
  LucideLayers,
  LucideRoute,
  LucideTarget,
  type LucideIcon,
} from '@lucide/angular';

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Shows the number of due review cards next to the label. */
  reviewBadge?: boolean;
}

/** The main navigation, shared by the side nav and the tab bar. Profile is reached from the avatar. */
export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/home', label: $localize`:@@shell.nav.home:Home`, icon: LucideHouse },
  { path: '/lines', label: $localize`:@@shell.nav.lines:Lines`, icon: LucideRoute },
  {
    path: '/review',
    label: $localize`:@@shell.nav.review:Review`,
    icon: LucideLayers,
    reviewBadge: true,
  },
  { path: '/practice', label: $localize`:@@shell.nav.practice:Practice`, icon: LucideTarget },
  {
    path: '/progress',
    label: $localize`:@@shell.nav.progress:Progress`,
    icon: LucideChartNoAxesColumn,
  },
];
