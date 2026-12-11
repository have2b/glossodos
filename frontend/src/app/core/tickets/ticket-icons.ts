import {
  LucideBookA,
  LucideFlag,
  LucideGitMerge,
  LucideLayers,
  LucideMoonStar,
  LucideRoute,
  LucideSparkles,
  LucideSunrise,
  LucideTarget,
  LucideTicket,
  LucideTrainFront,
  LucideUndo2,
  LucideZap,
  type LucideIcon,
} from '@lucide/angular';

/** Achievements names each ticket's icon (Lucide's name); these are the ones its tickets use. */
const ICONS: Record<string, LucideIcon> = {
  'train-front': LucideTrainFront,
  'git-merge': LucideGitMerge,
  sunrise: LucideSunrise,
  zap: LucideZap,
  'moon-star': LucideMoonStar,
  flag: LucideFlag,
  'book-a': LucideBookA,
  sparkles: LucideSparkles,
  layers: LucideLayers,
  target: LucideTarget,
  route: LucideRoute,
  'undo-2': LucideUndo2,
};

/** A plain ticket for an icon the app doesn't know yet. */
export function ticketIcon(name: string): LucideIcon {
  return ICONS[name] ?? LucideTicket;
}
