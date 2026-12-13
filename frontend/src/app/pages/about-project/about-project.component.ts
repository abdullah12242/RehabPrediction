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
    { method: 'GET', path: '/health', purpose: 'Service status, model version, and loaded tree count' },
    { method: 'GET', path: '/features', purpose: '77 ordered feature definitions, ranges, and movement presets' },
    { method: 'POST', path: '/predict', purpose: 'Single-sample classification with confidence & feature impact' },
    { method: 'POST', path: '/predict/batch', purpose: 'Vectorized CSV or JSON batch inference (up to 200 rows)' },
    { method: 'GET', path: '/history', purpose: 'Persisted prediction records with outcome filtering & stats' },
    { method: 'DELETE', path: '/history', purpose: 'Clear all records or remove a single prediction entry' },
    { method: 'GET', path: '/insights', purpose: 'Dataset metadata, XGBoost gain rankings, and joint breakdown' },
  ];

  refreshStatus(): void {
    this.api.checkHealth().subscribe();
  }
}
