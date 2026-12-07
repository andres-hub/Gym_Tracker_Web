/** Período admitido por los endpoints de analítica (docs/api/analytics.md). */
export type AnalyticsPeriod = 'week' | 'month';

/** Parámetros opcionales comunes de las consultas de analítica. */
export interface AnalyticsQuery {
  /** `week` o `month`; si se omite, el backend usa `month`. */
  readonly period?: AnalyticsPeriod;
  /** Fecha ancla en formato `yyyy-MM-dd`; si se omite, el backend usa hoy UTC. */
  readonly date?: string;
}

/** Respuesta de `GET /api/analytics/activity-time`. */
export interface ActivityTime {
  readonly hours: number;
  readonly days: number;
}

/** Respuesta de `GET /api/analytics/completed-workouts`. */
export interface CompletedWorkouts {
  readonly completedWorkouts: number;
}

/** Respuesta de `GET /api/analytics/total-volume`. */
export interface TotalVolume {
  readonly totalVolumeKg: number;
}

/** Respuesta de `GET /api/analytics/workout-progress`. */
export interface WorkoutProgress {
  readonly dates: readonly string[];
}
