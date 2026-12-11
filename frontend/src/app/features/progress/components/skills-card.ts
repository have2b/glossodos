import { Component, computed, input } from '@angular/core';
import type { ProgressData, SkillKind } from '../../../core/api/models';
import { Card } from '../../../shared/ui/card/card';
import { ProgressBar } from '../../../shared/ui/progress-bar/progress-bar';

const SKILLS: SkillKind[] = ['listening', 'reading', 'speaking', 'writing'];

export const skillNames: Record<SkillKind, string> = {
  listening: $localize`:@@progress.skill.listening:Listening`,
  reading: $localize`:@@progress.skill.reading:Reading`,
  speaking: $localize`:@@progress.skill.speaking:Speaking`,
  writing: $localize`:@@progress.skill.writing:Writing`,
};

/** The four skills on the active line, and which one to work on. */
@Component({
  imports: [Card, ProgressBar],
  selector: 'app-skills-card',
  host: { class: 'block' },
  template: `
    @let s = skills();
    <app-card
      class="h-full"
      i18n-heading="@@progress.skills"
      heading="Skills"
      [label]="s.course.name + ' ' + s.course.level"
    >
      <dl class="flex flex-col gap-3.5">
        @for (skill of list; track skill) {
          @let score = s.scores[skill];
          <div>
            <div class="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <dt class="font-medium">{{ names[skill] }}</dt>
              <dd class="meta">
                @if (score === null || score === undefined) {
                  <ng-container i18n="@@progress.skill.none">not practised yet</ng-container>
                } @else {
                  {{ score }}
                }
              </dd>
            </div>
            <app-progress-bar [value]="score ?? 0" [label]="names[skill]" />
          </div>
        }
      </dl>
      @if (slowest(); as skill) {
        <p
          class="mt-4 rounded-md bg-accent-soft px-3 py-2.5 text-sm text-accent-ink"
          i18n="@@progress.insight"
        >
          {{ skill }} is your slowest skill. A few extra drills there move the line fastest.
        </p>
      }
    </app-card>
  `,
})
export class SkillsCard {
  readonly skills = input.required<NonNullable<ProgressData['skills']>>();
  readonly insight = input<ProgressData['insight']>(null);

  protected readonly list = SKILLS;
  protected readonly names = skillNames;
  protected readonly slowest = computed(() => {
    const insight = this.insight();
    return insight?.kind === 'slowestSkill' ? skillNames[insight.skill] : null;
  });
}
