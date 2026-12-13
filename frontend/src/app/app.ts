import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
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
}
