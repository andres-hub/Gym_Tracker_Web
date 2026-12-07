/**
 * Parámetros de paginación (docs/api/list-exercises.md — `PaginationDto`).
 * Se envían en query string (`page`, `pageSize`); el backend aplica clamp
 * (`page` < 1 → 1; `pageSize` < 1 → 20; `pageSize` > 100 → 100).
 *
 * Discrepancia de casing registrada: equivalente a `Page`/`PageSize` de ANG-002 §8.8.
 */
export interface PaginationDto {
  page: number;
  pageSize: number;
}
