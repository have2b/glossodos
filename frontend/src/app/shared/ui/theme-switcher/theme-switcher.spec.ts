import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../../../core/theme/theme.service';
import { ThemeSwitcher } from './theme-switcher';

describe('ThemeSwitcher', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  function render(labels = false) {
    const fixture = TestBed.createComponent(ThemeSwitcher);
    fixture.componentRef.setInput('labels', labels);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, buttons: [...host.querySelectorAll('button')] };
  }

  it('is a named group of system, light and dark with system pressed', () => {
    const { host, buttons } = render();

    expect(host.getAttribute('role')).toBe('group');
    expect(host.getAttribute('aria-label')).toBe('Theme');
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['System', 'Light', 'Dark']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  it('switches the theme on click', () => {
    const { fixture, buttons } = render();

    buttons[2].click();
    fixture.detectChanges();

    expect(TestBed.inject(ThemeService).mode()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the names as text with labels, instead of aria-label', () => {
    const { buttons } = render(true);

    expect(buttons[1].textContent?.trim()).toBe('Light');
    expect(buttons[1].hasAttribute('aria-label')).toBe(false);
  });
});
