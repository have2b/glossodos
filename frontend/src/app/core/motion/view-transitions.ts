import { inject } from '@angular/core';
import { Router, withViewTransitions, type ViewTransitionInfo } from '@angular/router';

/**
 * Route changes animate the page content (`view-transition-name: page` on the shell's <main>, see
 * the ::view-transition rules in styles.css). Skipped when:
 * - the user asks for reduced motion,
 * - only the query changes, e.g. selecting a station on Lines (`?station=`): that isn't a new page.
 */
export function withPageTransitions() {
  return withViewTransitions({
    skipInitialTransition: true,
    onViewTransitionCreated: ({ transition }: ViewTransitionInfo) => {
      const router = inject(Router);
      const target = router.currentNavigation()?.finalUrl;
      const samePage =
        !!target &&
        router.isActive(target, {
          paths: 'exact',
          matrixParams: 'exact',
          queryParams: 'ignored',
          fragment: 'ignored',
        });
      if (samePage || prefersReducedMotion()) transition.skipTransition();
    },
  });
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
