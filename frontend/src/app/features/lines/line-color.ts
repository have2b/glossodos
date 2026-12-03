import type { LineColor } from '../../core/api/models';

/** A course's line color as a CSS value, for the `--route` variable the route map and tabs draw with. */
export const LINE_COLORS: Record<LineColor, string> = {
  orange: 'var(--color-accent)',
  blue: 'var(--blue-line)',
};

export function lineColor(color: LineColor | null | undefined): string {
  return color ? LINE_COLORS[color] : 'var(--faint)';
}
