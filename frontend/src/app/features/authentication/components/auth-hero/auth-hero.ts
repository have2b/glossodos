import { Component } from '@angular/core';
import { LanguageSwitcher } from '../../../../shared/ui/language-switcher/language-switcher';
import { Mascot } from '../../../../shared/ui/mascot/mascot';
import { SpeechBubble } from '../../../../shared/ui/speech-bubble/speech-bubble';
import { ThemeSwitcher } from '../../../../shared/ui/theme-switcher/theme-switcher';
import { TransitStop, TransitTrack } from '../../../../shared/ui/transit-track/transit-track';

@Component({
  imports: [LanguageSwitcher, Mascot, SpeechBubble, ThemeSwitcher, TransitTrack],
  selector: 'app-auth-hero',
  styles: `
    :host {
      display: block;
    }
  `,
  templateUrl: './auth-hero.html',
})
export class AuthHero {
  protected readonly stops: readonly TransitStop[] = [
    { name: 'Xin chào' },
    { name: 'Hello' },
    { name: 'Guten Tag' },
    { name: 'Hola' },
    { name: 'Bonjour' },
  ];
  protected readonly current = 2;
}
