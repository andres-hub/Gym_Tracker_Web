import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { API_BASE_URL } from '../config/api-base-url.token';
import { ApiError } from '../errors/api-error.model';
import { resolveResult } from '../errors/result.helper';
import { Result } from '../models/result.model';
import {
  UpdateMeDto,
  UpdateMeRequest,
  UserProfile,
} from '../models/user.model';

/**
 * Perfil del usuario autenticado — ANG-019 (REQ-016/REQ-017).
 *
 * Solo consume los dos endpoints documentados:
 *
 * - `getMe` → `GET /api/users/me` (`Result<UserProfile>`), sin params ni body.
 * - `updateMe` → `PUT /api/users/me` con `{ name, email, username }`.
 *
 * `resolveResult` convierte un `200` con `success:false` en `BusinessError`.
 * El servicio no conoce la UI ni el almacenamiento; el `authInterceptor`
 * añade el Bearer y el `errorInterceptor` centraliza los fallos HTTP.
 */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  /**
   * `GET /api/users/me` — perfil del usuario autenticado (REQ-016).
   *
   * `context` permite `skipGlobalErrorAlert()` cuando la pantalla pinta el
   * error inline.
   */
  getMe(context?: HttpContext): Observable<UserProfile> {
    return this.http
      .get<Result<UserProfile>>(`${this.apiBaseUrl}/users/me`, { context })
      .pipe(map((result) => this.requireData(resolveResult(result))));
  }

  /**
   * `PUT /api/users/me` — actualiza el perfil propio (REQ-017).
   *
   * Envía siempre los tres campos. Un `200` con `success:false` se convierte
   * en `BusinessError` mediante `resolveResult`. No acepta `HttpContext`: el
   * `500`/red debe llegar al canal global.
   */
  updateMe(payload: UpdateMeRequest): Observable<UpdateMeDto> {
    return this.http
      .put<Result<UpdateMeDto>>(`${this.apiBaseUrl}/users/me`, payload)
      .pipe(map((result) => this.requireData(resolveResult(result))));
  }

  /**
   * Defensa ante un `200` con `data:null`: es una respuesta inesperada, no un
   * perfil vacío ni un estado de negocio normal. El mensaje es defensivo y no
   * procede del contrato.
   */
  private requireData<T>(data: T | null): T {
    if (data === null) {
      throw new ApiError('Respuesta no válida del servidor', 'unknown', 200);
    }

    return data;
  }
}
