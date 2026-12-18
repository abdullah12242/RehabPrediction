import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, inject } from '@angular/core';
import { RehabApiService } from '../../services/rehab-api.service';

@Component({
  selector: 'app-about-project',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './about-project.component.html',
  styleUrl: './about-project.component.css',
})
export class AboutProjectComponent {
  @Output() navigatePage = new EventEmitter<string>();

  readonly api = inject(RehabApiService);

  readonly endpoints = [
    { method: 'GET', path: '/api/health', purpose: 'PHP orchestrator + SQLite + XGBoost ML health check' },
    { method: 'POST', path: '/api/auth/register', purpose: 'Clinician account registration & bearer session token' },
    { method: 'POST', path: '/api/auth/login', purpose: 'Authenticated clinician sign-in workflow' },
    { method: 'GET', path: '/api/catalog', purpose: 'Rehabilitation exercise protocol catalog (0-8) & detail' },
    { method: 'GET', path: '/api/features', purpose: '77 ordered feature definitions, ranges, and movement presets' },
    { method: 'POST', path: '/api/predict', purpose: 'PHP-orchestrated XGBoost classification + SQLite logging' },
    { method: 'POST', path: '/api/predict/batch', purpose: 'Vectorized CSV or JSON batch inference (up to 200 rows)' },
    { method: 'GET', path: '/api/history', purpose: 'Persisted SQLite prediction records with filtering & stats' },
    { method: 'GET', path: '/api/insights', purpose: 'Dataset metadata, XGBoost gain rankings, and joint breakdown' },
  ];

  refreshStatus(): void {
    this.api.checkHealth().subscribe();
  }
}
