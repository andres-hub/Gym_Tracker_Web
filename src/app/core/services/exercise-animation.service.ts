import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';

import {
  EMPTY_EXERCISE_MANIFEST,
  ExerciseAnimationEntry,
  ExerciseManifest,
} from '../models/exercise-animation.model';

/** Manifiesto de animaciones de ejercicio. */
const MANIFEST_URL = '/assets/mascot/exercises/manifest.json';

/** Base de los artefactos (hojas y pósters). */
export const EXERCISE_ASSET_BASE = '/assets/mascot/exercises/';

/**
 * Lectura del manifiesto de animaciones de ejercicio.
 *
 * - Pide el manifiesto **una sola vez** y comparte la respuesta (`shareReplay`).
 * - Si el archivo falta o falla, devuelve un manifiesto vacío: la app funciona y
 *   los componentes caen a su estado sin animación.
 * - No conoce la base de datos: el manifiesto es estático y va con el frontend.
 */
@Injectable({ providedIn: 'root' })
export class ExerciseAnimationService {
  private readonly http = inject(HttpClient);
  private manifest$?: Observable<ExerciseManifest>;

  /** Manifiesto completo (cacheado). */
  manifest(): Observable<ExerciseManifest> {
    if (!this.manifest$) {
      this.manifest$ = this.http.get<ExerciseManifest>(MANIFEST_URL).pipe(
        catchError(() => of(EMPTY_EXERCISE_MANIFEST)),
        shareReplay(1),
      );
    }
    return this.manifest$;
  }

  /** Entrada de un ejercicio, o `null` si no tiene animación publicada. */
  entry(slug: string): Observable<ExerciseAnimationEntry | null> {
    return this.manifest().pipe(map((manifest) => manifest.exercises[slug] ?? null));
  }

  /** URL absoluta de un artefacto del ejercicio. */
  assetUrl(entry: ExerciseAnimationEntry, file: string): string {
    // El hash del manifiesto viaja como query para invalidar caché cuando se
    // reemplaza una hoja o un póster sin cambiar su nombre.
    return `${EXERCISE_ASSET_BASE}${entry.slug}/${file}?v=${entry.hash}`;
  }

  /** URL de la hoja de sprites, o `null` si el ejercicio es de nivel C. */
  sheetUrl(entry: ExerciseAnimationEntry): string | null {
    return entry.sheet === null ? null : this.assetUrl(entry, entry.sheet);
  }

  /** URL del póster. */
  posterUrl(entry: ExerciseAnimationEntry): string {
    return this.assetUrl(entry, entry.poster);
  }
}
