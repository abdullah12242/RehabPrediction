import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, catchError, of, tap } from 'rxjs';
import {
  AuthResponse,
  AuthUser,
  BatchPredictionResponse,
  CatalogResponse,
  FeaturesResponse,
  GestureProtocol,
  HealthResponse,
  HistoryResponse,
  InsightsResponse,
  PredictionResult,
} from '../models/rehab.models';

const TOKEN_STORAGE_KEY = 'rehabai_auth_token';

@Injectable({
  providedIn: 'root',
})
export class RehabApiService {
  private readonly http = inject(HttpClient);
  private activeBaseUrl = '/api';

  readonly baseUrl = '/api';
  readonly health = signal<HealthResponse | null>(null);
  readonly backendOnline = signal<boolean>(false);
  readonly checkingHealth = signal<boolean>(false);
  readonly currentUser = signal<AuthUser | null>(null);
  readonly activeDraftSample = signal<{
    sampleName: string;
    features: Record<string, number>;
  } | null>(null);

  private getToken(): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;
    } catch {
      return null;
    }
  }

  private setToken(token: string | null): void {
    try {
      if (typeof localStorage === 'undefined') return;
      if (token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // ignore storage failures in SSR/tests
    }
  }

  private authHeaders(): HttpHeaders {
    const token = this.getToken();
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }

  checkHealth(): Observable<HealthResponse | null> {
    this.checkingHealth.set(true);
    return this.http.get<HealthResponse>('/api/health').pipe(
      tap((res) => {
        this.activeBaseUrl = '/api';
        this.health.set(res);
        this.backendOnline.set(Boolean(res?.backend_ready));
        this.checkingHealth.set(false);
        this.restoreSession();
      }),
      catchError(() =>
        this.http.get<HealthResponse>('http://127.0.0.1:5000/health').pipe(
          tap((res) => {
            this.activeBaseUrl = 'http://127.0.0.1:5000';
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
        )
      )
    );
  }

  restoreSession(): void {
    if (!this.getToken() || this.activeBaseUrl !== '/api') return;
    this.http
      .get<{ user: AuthUser }>(`${this.activeBaseUrl}/auth/me`, { headers: this.authHeaders() })
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        if (res?.user) {
          this.currentUser.set(res.user);
        } else {
          this.setToken(null);
          this.currentUser.set(null);
        }
      });
  }

  register(name: string, email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.activeBaseUrl}/auth/register`, { name, email, password })
      .pipe(
        tap((res) => {
          this.setToken(res.token);
          this.currentUser.set(res.user);
        })
      );
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.activeBaseUrl}/auth/login`, { email, password })
      .pipe(
        tap((res) => {
          this.setToken(res.token);
          this.currentUser.set(res.user);
        })
      );
  }

  logout(): void {
    const headers = this.authHeaders();
    this.setToken(null);
    this.currentUser.set(null);
    if (this.activeBaseUrl === '/api') {
      this.http.post(`${this.activeBaseUrl}/auth/logout`, {}, { headers }).pipe(catchError(() => of(null))).subscribe();
    }
  }

  getCatalog(): Observable<CatalogResponse> {
    return this.http.get<CatalogResponse>(`${this.activeBaseUrl}/catalog`);
  }

  getCatalogDetail(id: number): Observable<GestureProtocol> {
    return this.http.get<GestureProtocol>(`${this.activeBaseUrl}/catalog/${id}`);
  }

  getFeatures(): Observable<FeaturesResponse> {
    return this.http.get<FeaturesResponse>(`${this.activeBaseUrl}/features`);
  }

  predict(
    features: Record<string, number>,
    sampleName?: string,
    saveToHistory = true
  ): Observable<PredictionResult> {
    return this.http
      .post<PredictionResult>(
        `${this.activeBaseUrl}/predict`,
        {
          sample_name: sampleName,
          save_to_history: saveToHistory,
          features,
        },
        { headers: this.authHeaders() }
      )
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  predictBatch(payload: {
    samples?: Array<{ sample_name?: string; features: Record<string, number> } | Record<string, number>>;
    csv?: string;
    save_to_history?: boolean;
  }): Observable<BatchPredictionResponse> {
    return this.http
      .post<BatchPredictionResponse>(`${this.activeBaseUrl}/predict/batch`, payload, {
        headers: this.authHeaders(),
      })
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
    return this.http.get<HistoryResponse>(`${this.activeBaseUrl}/history`, { params });
  }

  deleteHistoryItem(id: string): Observable<{ deleted: string; remaining: number }> {
    return this.http
      .delete<{ deleted: string; remaining: number }>(`${this.activeBaseUrl}/history/${id}`)
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  clearHistory(): Observable<{ cleared: boolean; remaining: number }> {
    return this.http
      .delete<{ cleared: boolean; remaining: number }>(`${this.activeBaseUrl}/history`)
      .pipe(tap(() => this.checkHealth().subscribe()));
  }

  getInsights(): Observable<InsightsResponse> {
    return this.http.get<InsightsResponse>(`${this.activeBaseUrl}/insights`);
  }
}
