import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { GestureProtocol, InsightsResponse } from '../../models/rehab.models';
import { RehabApiService } from '../../services/rehab-api.service';

@Component({
  selector: 'app-dataset-insights',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dataset-insights.component.html',
  styleUrl: './dataset-insights.component.css',
})
export class DatasetInsightsComponent implements OnInit {
  private readonly api = inject(RehabApiService);

  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string>('');
  readonly insights = signal<InsightsResponse | null>(null);
  readonly catalog = signal<GestureProtocol[]>([]);
  readonly selectedGesture = signal<GestureProtocol | null>(null);

  readonly maxFeaturePct = computed(() => {
    const top = this.insights()?.top_features?.[0]?.importance_pct ?? 1;
    return top > 0 ? top : 1;
  });

  readonly maxRegionPct = computed(() => {
    const regions = this.insights()?.region_breakdown ?? [];
    const vals = regions.map((r) => r.importance_pct);
    return Math.max(1, ...vals);
  });

  ngOnInit(): void {
    this.loadInsights();
  }

  loadInsights(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.getInsights().subscribe({
      next: (res) => {
        this.insights.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.errorMessage.set('Could not fetch dataset & model insights from backend.');
      },
    });

    this.api.getCatalog().subscribe({
      next: (res) => {
        this.catalog.set(res.items);
        if (res.items.length > 0 && !this.selectedGesture()) {
          this.inspectGesture(res.items[0].id);
        }
      },
      error: () => {
        this.catalog.set([]);
      },
    });
  }

  inspectGesture(id: number): void {
    this.api.getCatalogDetail(id).subscribe({
      next: (detail) => this.selectedGesture.set(detail),
      error: () => {
        const fallback = this.catalog().find((item) => item.id === id) ?? null;
        this.selectedGesture.set(fallback);
      },
    });
  }
}
