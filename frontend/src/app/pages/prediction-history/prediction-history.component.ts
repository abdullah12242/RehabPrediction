import { CommonModule } from '@angular/common';
import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BatchSummary, PredictionResult } from '../../models/rehab.models';
import { RehabApiService } from '../../services/rehab-api.service';

@Component({
  selector: 'app-prediction-history',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './prediction-history.component.html',
  styleUrl: './prediction-history.component.css',
})
export class PredictionHistoryComponent implements OnInit {
  @Output() navigatePage = new EventEmitter<string>();

  private readonly api = inject(RehabApiService);

  readonly loading = signal<boolean>(true);
  readonly errorMessage = signal<string>('');
  readonly items = signal<PredictionResult[]>([]);
  readonly stats = signal<BatchSummary>({
    total: 0,
    correct_count: 0,
    incorrect_count: 0,
    avg_confidence: 0,
  });

  readonly resultFilter = signal<string>('all');
  readonly searchQuery = signal<string>('');
  readonly selectedItem = signal<PredictionResult | null>(null);
  readonly runningDemo = signal<boolean>(false);

  ngOnInit(): void {
    this.loadHistory();
  }

  loadHistory(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api
      .getHistory({
        result: this.resultFilter(),
        search: this.searchQuery(),
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.stats.set(res.stats);
          if (res.items.length > 0 && !this.selectedItem()) {
            this.selectedItem.set(res.items[0]);
          } else if (res.items.length === 0) {
            this.selectedItem.set(null);
          }
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.errorMessage.set('Could not load prediction history from backend.');
        },
      });
  }

  setFilter(filter: string): void {
    this.resultFilter.set(filter);
    this.loadHistory();
  }

  runPresetDemoBatch(): void {
    this.runningDemo.set(true);
    this.api.getFeatures().subscribe({
      next: (schema) => {
        const samples = schema.presets.map((p) => ({
          sample_name: p.name,
          features: p.features,
        }));
        this.api.predictBatch({ samples, save_to_history: true }).subscribe({
          next: () => {
            this.runningDemo.set(false);
            this.loadHistory();
          },
          error: () => {
            this.runningDemo.set(false);
            this.errorMessage.set('Failed to run sample batch.');
          },
        });
      },
      error: () => {
        this.runningDemo.set(false);
        this.errorMessage.set('Backend unavailable.');
      },
    });
  }

  deleteEntry(id: string, event: Event): void {
    event.stopPropagation();
    this.api.deleteHistoryItem(id).subscribe({
      next: () => {
        if (this.selectedItem()?.id === id) {
          this.selectedItem.set(null);
        }
        this.loadHistory();
      },
    });
  }

  clearAll(): void {
    this.api.clearHistory().subscribe({
      next: () => {
        this.selectedItem.set(null);
        this.loadHistory();
      },
    });
  }

  reopenInAnalysis(item: PredictionResult): void {
    if (!item.features) return;
    this.api.activeDraftSample.set({
      sampleName: item.sample_name,
      features: item.features,
    });
    this.navigatePage.emit('Movement Analysis');
  }

  formatDate(iso: string): string {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString();
  }
}
