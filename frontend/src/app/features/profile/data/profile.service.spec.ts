import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { PROFILE_FIXTURE } from './profile.fixtures';
import { ProfileService } from './profile.service';

describe('ProfileService (fixtures)', () => {
  it('saves changed settings and returns them with the profile', async () => {
    const service = TestBed.inject(ProfileService);

    const saved = await firstValueFrom(
      service.updateSettings({ dailyGoalXp: 30, soundEffects: false }),
    );
    const profile = await firstValueFrom(service.profile());

    expect(saved).toMatchObject({ dailyGoalXp: 30, soundEffects: false, newCardsPerDay: 10 });
    expect(profile.settings).toEqual(saved);
    // The shared fixture itself stays as the sample has it.
    expect(PROFILE_FIXTURE.settings.dailyGoalXp).toBe(50);
  });
});
