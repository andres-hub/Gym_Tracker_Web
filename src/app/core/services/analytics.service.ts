import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import {
  ActivityTime,
  AnalyticsQuery,
  CompletedWorkouts,
  TotalVolume,
  WorkoutProgress,
} from '../models/analytics.model';

/**
 * Analíticas del usuario autenticado — ANG-007.
 *
 * Consume exclusivamente los cuatro endpoints documentados en
 * `docs/api/analytics.md`. Las respuestas son DTO directos (sin `Result<T>`).
 * El `authInterceptor` añade el Bearer; este servicio no gestiona el token ni
 * clasifica errores (los centraliza `errorInterceptor`/`ApiErrorService`).
 */
@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** `GET /api/analytics/activity-time`. */
  getActivityTime(query: AnalyticsQuery = {}): Observable<ActivityTime> {
    return this.http.get<ActivityTime>(`${this.apiBaseUrl}/analytics/activity-time`, {
      params: this.toParams(query),
    });
  }

  /** `GET /api/analytics/completed-workouts`. */
  getCompletedWorkouts(query: AnalyticsQuery = {}): Observable<CompletedWorkouts> {
    return this.http.get<CompletedWorkouts>(`${this.apiBaseUrl}/analytics/completed-workouts`, {
      params: this.toParams(query),
    });
  }

  /** `GET /api/analytics/total-volume`. */
  getTotalVolume(query: AnalyticsQuery = {}): Observable<TotalVolume> {
    return this.http.get<TotalVolume>(`${this.apiBaseUrl}/analytics/total-volume`, {
      params: this.toParams(query),
    });
  }

  /** `GET /api/analytics/workout-progress`. */
  getWorkoutProgress(query: AnalyticsQuery = {}): Observable<WorkoutProgress> {
    return this.http.get<WorkoutProgress>(`${this.apiBaseUrl}/analytics/workout-progress`, {
      params: this.toParams(query),
    });
  }

  /** Construye los query params solo con los valores informados. */
  private toParams(query: AnalyticsQuery): HttpParams {
    let params = new HttpParams();
    if (query.period !== undefined) {
      params = params.set('period', query.period);
    }
    if (query.date !== undefined) {
      params = params.set('date', query.date);
    }
    return params;
  }
}
