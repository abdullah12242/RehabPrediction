import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, of, tap } from 'rxjs';
import {
  BatchPredictionResponse,
  FeaturesResponse,
  HealthResponse,
  HistoryResponse,
  InsightsResponse,
  PredictionResult,
} from '../models/rehab.models';

@Injectable({
  providedIn: 'root',
})
export class RehabApiService {
  private readonly http = inject(HttpClient);
  readonly baseUrl = 'http://127.0.0.1:5000';

  readonly health = signal<HealthResponse | null>(null);
  readonly backendOnline = signal<boolean>(false);
  readonly checkingHealth = signal<boolean>(false);
  readonly activeDraftSample = signal<{
    sampleName: string;
    features: Record<string, number>;
  } | null>(null);

  checkHealth(): Observable<HealthResponse | null> {
    this.checkingHealth.set(true);
    return this.http.get<HealthResponse>(`${this.baseUrl}/health`).pipe(
      tap((res) => {
        this.health.set(res);
        this.backendOnline.set(Boolean(res?.backend_ready));
        this.checkingHealth.set(false);
      }),
      catchError(() => {
        this.health.set(null);
        this.backendOnline.set(false);
        this.checkingHealth.set(false);
        return of(null);
      })
    );
  }

  getFeatures(): Observable<FeaturesResponse> {
    return this.http.get<FeaturesResponse>(`${this.baseUrl}/features`);
  }

  predict(
    features: Record<string, number>,
    sampleName?: string,
    saveToHistory = true
  ): Observable<PredictionResult> {
    return this.http
      .post<PredictionResult>(`${this.baseUrl}/predict`, {
        sample_name: sampleName,
        save_to_history: saveToHistory,
        features,
      })
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  predictBatch(payload: {
    samples?: Array<{ sample_name?: string; features: Record<string, number> } | Record<string, number>>;
    csv?: string;
    save_to_history?: boolean;
  }): Observable<BatchPredictionResponse> {
    return this.http
      .post<BatchPredictionResponse>(`${this.baseUrl}/predict/batch`, payload)
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  getHistory(filters?: { result?: string; search?: string; limit?: number }): Observable<HistoryResponse> {
    let params = new HttpParams();
    if (filters?.result && filters.result !== 'all') {
      params = params.set('result', filters.result);
    }
    if (filters?.search?.trim()) {
      params = params.set('search', filters.search.trim());
    }
    if (filters?.limit) {
      params = params.set('limit', String(filters.limit));
    }
    return this.http.get<HistoryResponse>(`${this.baseUrl}/history`, { params });
  }

  deleteHistoryItem(id: string): Observable<{ deleted: string; remaining: number }> {
    return this.http
      .delete<{ deleted: string; remaining: number }>(`${this.baseUrl}/history/${id}`)
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  clearHistory(): Observable<{ cleared: boolean; remaining: number }> {
    return this.http
      .delete<{ cleared: boolean; remaining: number }>(`${this.baseUrl}/history`)
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  getInsights(): Observable<InsightsResponse> {
    return this.http.get<InsightsResponse>(`${this.baseUrl}/insights`);
  }
}
