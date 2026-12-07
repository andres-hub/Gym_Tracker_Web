import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { map } from 'rxjs/operators';

import { API_BASE_URL } from '../config/api-base-url.token';
import { BusinessError } from '../errors/api-error.model';
import { skipGlobalErrorAlert } from '../errors/alert-context';
import { resolveResult } from '../errors/result.helper';
import { AuthResponse } from '../models/auth-response.model';
import { Result } from '../models/result.model';
import { TokenService } from './token.service';

/** Cuerpo de `POST /api/auth/login` (docs/api/auth.md). */
export interface LoginRequest {
  email: string;
  password: string;
}

/** Cuerpo de `POST /api/auth/register` (docs/api/auth.md). */
export interface RegisterRequest {
  email: string;
  password: string;
  confirmPassword: string;
  /** Obligatorio: mínimo 3 y máximo 50 caracteres (`RegisterUserValidator`). */
  username: string;
}

/** Opciones internas de `register()` (no forman parte del contrato HTTP). */
export interface RegisterOptions {
  /** La pantalla muestra el error inline y evita la alerta modal global. */
  skipGlobalErrorAlert?: boolean;
}

/** Cuerpo de `PUT /api/auth/UpdatePassword` (docs/api/auth.md). */
export interface UpdatePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** Sesión pública expuesta por el servicio (el token se custodia en `TokenService`). */
export interface AuthSession {
  userId: string;
  email: string | null;
  expiresAt: string;
}

/**
 * Sesión de autenticación sobre los contratos reales (docs/api/auth.md y
 * docs/api/renew-token.md). Consume ÚNICAMENTE:
 *
 * - `POST /api/auth/register`
 * - `POST /api/auth/login`
 * - `PUT /api/auth/UpdatePassword` (devuelve token nuevo)
 * - `POST /api/auth/renew` (sin body)
 *
 * Política de renovación (D-2): renovar solo con token vigente; un token
 * caducado obliga a un nuevo `login` (sin refresh tokens, sin ventana de gracia
 * y sin revocación del token anterior).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly tokenService = inject(TokenService);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  private readonly sessionSubject = new BehaviorSubject<AuthSession | null>(this.readStoredSession());

  /** Estado de sesión (consumir con `async pipe`). */
  readonly session$: Observable<AuthSession | null> = this.sessionSubject.asObservable();

  /** `POST /api/auth/login`. */
  login(credentials: LoginRequest): Observable<AuthSession> {
    return this.http
      .post<Result<AuthResponse>>(`${this.apiBaseUrl}/auth/login`, credentials)
      .pipe(map((result) => this.adoptSession(result)));
  }

  /**
   * `POST /api/auth/register`.
   * `options.skipGlobalErrorAlert` evita la alerta modal global cuando la
   * pantalla pinta el error inline (uso actual de Register).
   */
  register(payload: RegisterRequest, options: RegisterOptions = {}): Observable<AuthSession> {
    const context = options.skipGlobalErrorAlert ? skipGlobalErrorAlert() : undefined;
    return this.http
      .post<Result<AuthResponse>>(`${this.apiBaseUrl}/auth/register`, payload, { context })
      .pipe(map((result) => this.adoptSession(result)));
  }

  /** `PUT /api/auth/UpdatePassword` — devuelve un token nuevo que sustituye al vigente. */
  updatePassword(payload: UpdatePasswordRequest): Observable<AuthSession> {
    return this.http
      .put<Result<AuthResponse>>(`${this.apiBaseUrl}/auth/UpdatePassword`, payload)
      .pipe(map((result) => this.adoptSession(result)));
  }

  /**
   * `POST /api/auth/renew` (sin body). Solo con token vigente:
   * si el token falta o está caducado, se cierra la sesión y se exige `login`.
   */
  renew(): Observable<AuthSession> {
    if (!this.tokenService.isSessionValid()) {
      this.logout();
      return throwError(() => new BusinessError('La sesión ha caducado; inicie sesión de nuevo'));
    }
    return this.http
      .post<Result<AuthResponse>>(`${this.apiBaseUrl}/auth/renew`, null)
      .pipe(map((result) => this.adoptSession(result)));
  }

  /**
   * Restaura la sesión al arrancar: renueva solo si el token sigue vigente;
   * si no, deja la sesión cerrada.
   */
  restoreSession(): Observable<AuthSession | null> {
    if (!this.tokenService.isSessionValid()) {
      if (this.tokenService.hasToken()) {
        this.tokenService.clearSession();
      }
      this.sessionSubject.next(null);
      return of(null);
    }
    return this.renew();
  }

  /** Cierra la sesión localmente (sin llamada al backend: no hay endpoint de logout). */
  logout(): void {
    this.tokenService.clearSession();
    this.sessionSubject.next(null);
  }

  /** Resuelve el envelope `Result<T>` (los `success:false` no son error HTTP) y adopta la sesión. */
  private adoptSession(result: Result<AuthResponse>): AuthSession {
    const data = resolveResult(result);
    this.tokenService.saveSession(data);
    const session: AuthSession = {
      userId: data.userId,
      email: data.email,
      expiresAt: data.expiresAt,
    };
    this.sessionSubject.next(session);
    return session;
  }

  /** Reconstruye la sesión desde `sessionStorage` (token + claims) sin llamar al backend. */
  private readStoredSession(): AuthSession | null {
    if (!this.tokenService.isSessionValid()) {
      return null;
    }
    const claims = this.tokenService.getClaims();
    const expiresAt = this.tokenService.getExpiresAt();
    if (claims === null || expiresAt === null) {
      return null;
    }
    return {
      userId: claims.userId,
      email: claims.email,
      expiresAt: expiresAt.toISOString(),
    };
  }
}
