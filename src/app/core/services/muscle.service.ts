import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import { Muscle, GetMusclesQuery } from '../models/muscle.model';
import { PagedResult } from '../models/paged-result.model';

/** Tamaño de página que la API admite como máximo. */
const MUSCLES_PAGE_SIZE = 100;
/** Tope defensivo: 10 páginas = 1000 músculos activos. */
const MUSCLES_MAX_PAGES = 10;

/**
 * Catálogo de músculos — ANG-036/D1(a).
 *
 * Consume `GET /api/muscles`, que devuelve `PagedResult<Muscle>` directo. La
 * pantalla necesita todos los músculos activos para los chips y las zonas de la
 * mascota, por lo que `getAllActiveMuscles` recorre las páginas necesarias con
 * un tope defensivo y deduplica por `id` sin reordenar (la API ya ordena por
 * `name`).
 */
@Injectable({ providedIn: 'root' })
export class MuscleService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /** Lista una página de músculos con filtros opcionales. */
  getMuscles(
    query: GetMusclesQuery = {},
    context?: HttpContext,
  ): Observable<PagedResult<Muscle>> {
    let params = new HttpParams();

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }
    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }

    const name = query.name?.trim();
    if (name) {
      params = params.set('name', name);
    }

    return this.http.get<PagedResult<Muscle>>(`${this.apiBaseUrl}/muscles`, {
      params,
      context,
    });
  }

  /**
   * Carga todos los músculos activos recorriendo páginas de 100 con un tope de
   * 10. Deduplica por `id`, filtra `isActive` de forma defensiva y conserva el
   * orden de la API. Un catálogo vacío devuelve `[]`; un error de cualquier
   * página se propaga.
   */
  getAllActiveMuscles(context?: HttpContext): Observable<Muscle[]> {
    return this.getMuscles({ page: 1, pageSize: MUSCLES_PAGE_SIZE }, context).pipe(
      expand((result) => {
        const nextPage = result.page + 1;
        if (
          result.items.length === 0 ||
          nextPage > result.totalPages ||
          result.page >= MUSCLES_MAX_PAGES
        ) {
          return EMPTY;
        }

        return this.getMuscles(
          { page: nextPage, pageSize: MUSCLES_PAGE_SIZE },
          context,
        );
      }),
      reduce((pages, page) => [...pages, ...page.items], [] as Muscle[]),
      map((muscles) => this.uniqueActive(muscles)),
    );
  }

  private uniqueActive(muscles: readonly Muscle[]): Muscle[] {
    const seen = new Set<string>();
    const result: Muscle[] = [];

    for (const muscle of muscles) {
      if (!muscle.isActive || seen.has(muscle.id)) {
        continue;
      }

      seen.add(muscle.id);
      result.push(muscle);
    }

    return result;
  }
}
