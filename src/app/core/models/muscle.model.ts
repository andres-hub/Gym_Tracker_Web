/**
 * Contrato del catálogo de músculos (`MuscleDto`, docs/api/list-muscles.md).
 *
 * `GET /api/muscles` devuelve `PagedResult<Muscle>` **directo**, con `id`,
 * `slug`, `name` e `isActive`. No se modela `includeInactive`: el catálogo del
 * panel solo necesita los músculos activos.
 */
export interface Muscle {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly isActive: boolean;
}

/** Query de `GET /api/muscles` (`PaginationDto` + `name` parcial). */
export interface GetMusclesQuery {
  readonly page?: number;
  readonly pageSize?: number;
  readonly name?: string;
}
