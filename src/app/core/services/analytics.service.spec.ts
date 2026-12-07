import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_BASE_URL } from '../config/api-base-url.token';
import { AnalyticsService } from './analytics.service';

/**
 * Spec de `AnalyticsService` — ANG-007.
 *
 * Verifica URLs, query params opcionales y lectura de DTO directos (sin
 * `Result<T>`), sin acoplarse al backend real.
 */
describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let http: HttpTestingController;

  const baseUrl = 'https://localhost:7203/api';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    });

    service = TestBed.inject(AnalyticsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('consulta activity-time con period y date', () => {
    service.getActivityTime({ period: 'month', date: '2026-11-09' }).subscribe();

    const req = http.expectOne(
      `${baseUrl}/analytics/activity-time?period=month&date=2026-11-09`,
    );
    expect(req.request.method).toBe('GET');
    req.flush({ hours: 8.5, days: 12 });
  });

  it('consulta completed-workouts sin params cuando no se informan', () => {
    service.getCompletedWorkouts().subscribe();

    const req = http.expectOne(`${baseUrl}/analytics/completed-workouts`);
    expect(req.request.params.keys().length).toBe(0);
    req.flush({ completedWorkouts: 16 });
  });

  it('consulta total-volume con period', () => {
    let volume = 0;
    service.getTotalVolume({ period: 'week' }).subscribe((data) => {
      volume = data.totalVolumeKg;
    });

    const req = http.expectOne(`${baseUrl}/analytics/total-volume?period=week`);
    req.flush({ totalVolumeKg: 12450.5 });

    expect(volume).toBe(12450.5);
  });

  it('consulta workout-progress con date y devuelve las fechas', () => {
    let dates: readonly string[] = [];
    service.getWorkoutProgress({ period: 'week', date: '2026-11-02' }).subscribe((data) => {
      dates = data.dates;
    });

    const req = http.expectOne(
      `${baseUrl}/analytics/workout-progress?period=week&date=2026-11-02`,
    );
    req.flush({ dates: ['2026-11-09', '2026-11-07'] });

    expect(dates).toEqual(['2026-11-09', '2026-11-07']);
  });
});
