/**
 * Resultado paginado (docs/api/list-exercises.md).
 *
 * IMPORTANTE (discrepancia de casing registrada): el contrato serializa en
 * camelCase (`items`, `page`, `pageSize`, `totalCount`, `totalPages`), que equivale
 * a `Items`, `Page`, `PageSize`, `TotalCount`, `TotalPages` de ANG-002 §8.8.
 * Se modela el formato serializado real, sin inventar propiedades.
 */
export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}
