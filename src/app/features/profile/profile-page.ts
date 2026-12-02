import { Component } from '@angular/core';
import { PagePlaceholder } from '../../shared/ui/page-placeholder/page-placeholder';

@Component({
  imports: [PagePlaceholder],
  selector: 'app-profile-page',
  template: '<app-page-placeholder />',
})
export class ProfilePage {}
