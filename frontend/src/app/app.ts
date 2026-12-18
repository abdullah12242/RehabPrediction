import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RehabApiService } from './services/rehab-api.service';
import { MovementAnalysisComponent } from './pages/movement-analysis/movement-analysis.component';
import { PredictionHistoryComponent } from './pages/prediction-history/prediction-history.component';
import { DatasetInsightsComponent } from './pages/dataset-insights/dataset-insights.component';
import { AboutProjectComponent } from './pages/about-project/about-project.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MovementAnalysisComponent,
    PredictionHistoryComponent,
    DatasetInsightsComponent,
    AboutProjectComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  readonly api = inject(RehabApiService);

  selectedPage = 'Dashboard';
  readonly showAuthModal = signal<boolean>(false);
  readonly authMode = signal<'login' | 'register'>('login');
  readonly authName = signal<string>('');
  readonly authEmail = signal<string>('');
  readonly authPassword = signal<string>('');
  readonly authError = signal<string>('');
  readonly authBusy = signal<boolean>(false);

  menuItems = [
    'Dashboard',
    'Movement Analysis',
    'Prediction History',
    'Dataset Insights',
    'About Project',
  ];

  ngOnInit(): void {
    this.api.checkHealth().subscribe();
  }

  selectPage(page: string): void {
    this.selectedPage = page;
  }

  refreshBackendStatus(): void {
    this.api.checkHealth().subscribe();
  }

  openAuth(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.authError.set('');
    this.showAuthModal.set(true);
  }

  submitAuth(): void {
    this.authBusy.set(true);
    this.authError.set('');

    const req$ =
      this.authMode() === 'register'
        ? this.api.register(this.authName(), this.authEmail(), this.authPassword())
        : this.api.login(this.authEmail(), this.authPassword());

    req$.subscribe({
      next: () => {
        this.authBusy.set(false);
        this.showAuthModal.set(false);
        this.authPassword.set('');
      },
      error: (err) => {
        this.authBusy.set(false);
        this.authError.set(err?.error?.error || 'Authentication failed.');
      },
    });
  }
}
