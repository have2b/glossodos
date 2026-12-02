import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  host: { class: 'block h-full' },
  templateUrl: './app.html',
})
export class App {}
