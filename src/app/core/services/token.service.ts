import { Injectable } from '@angular/core';

import { AUTH_CLAIM_KEYS, AuthClaims, UserRole } from '../models/auth-claims.model';
import { AuthResponse } from '../models/auth-response.model';

/**
 * Custodia del JWT en `sessionStorage` (decisión D-2): token + `expiresAt`.
 * Detecta la caducidad y NUNCA registra el token en logs.
 */
@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly tokenKey = 'gym-tracker.token';
  private readonly expiresAtKey = 'gym-tracker.expires-at';

  /** Persiste el token y su caducidad (`sessionStorage`). */
  saveSession(response: AuthResponse): void {
    sessionStorage.setItem(this.tokenKey, response.token);
    sessionStorage.setItem(this.expiresAtKey, response.expiresAt);
  }

  /** JWT vigente o `null`. No registrarlo ni exponerlo innecesariamente. */
  getToken(): string | null {
    return sessionStorage.getItem(this.tokenKey);
  }

  /** Caducidad almacenada del token, o `null`. */
  getExpiresAt(): Date | null {
    const raw = sessionStorage.getItem(this.expiresAtKey);
    if (raw === null) {
      return null;
    }
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  /** Existe un token almacenado (aunque pueda estar caducado). */
  hasToken(): boolean {
    return this.getToken() !== null;
  }

  /**
   * Sesión vigente: hay token y `expiresAt` no ha pasado.
   * Sin ventana de gracia (docs/api/renew-token.md): un token caducado no sirve.
   */
  isSessionValid(): boolean {
    if (!this.hasToken()) {
      return false;
    }
    const expiresAt = this.getExpiresAt();
    return expiresAt !== null && expiresAt.getTime() > Date.now();
  }

  /** Elimina la sesión almacenada. */
  clearSession(): void {
    sessionStorage.removeItem(this.tokenKey);
    sessionStorage.removeItem(this.expiresAtKey);
  }

  /**
   * Claims decodificados del payload del JWT (sin dependencias externas).
   * Devuelve `null` sin token o si el payload no incluye `ClaimTypes.NameIdentifier`.
   */
  getClaims(): AuthClaims | null {
    const token = this.getToken();
    if (token === null) {
      return null;
    }
    const payload = this.decodePayload(token);
    const userId = this.readClaim(payload, AUTH_CLAIM_KEYS.nameIdentifier);
    if (userId === null) {
      return null;
    }
    return {
      userId,
      email: this.readClaim(payload, AUTH_CLAIM_KEYS.email),
      role: this.readRole(payload),
    };
  }

  /** Decodifica el payload del JWT (base64url) sin registrar su contenido sensible. */
  private decodePayload(token: string): Record<string, unknown> {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return {};
    }
    try {
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const binary = atob(base64);
      const bytes = Array.from(binary, (char) => char.charCodeAt(0).toString(16).padStart(2, '0'));
      const json = decodeURIComponent(bytes.map((byte) => `%${byte}`).join(''));
      const parsed: unknown = JSON.parse(json);
      return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }

  /** Lee un claim probando las claves estándar de serialización del ClaimType documentado. */
  private readClaim(payload: Record<string, unknown>, keys: readonly string[]): string | null {
    for (const key of keys) {
      const value = payload[key];
      if (typeof value === 'string' && value.length > 0) {
        return value;
      }
    }
    return null;
  }

  /** Lee el claim de rol aceptando únicamente los roles documentados (`User` | `Admin`). */
  private readRole(payload: Record<string, unknown>): UserRole | null {
    const role = this.readClaim(payload, AUTH_CLAIM_KEYS.role);
    return role === 'User' || role === 'Admin' ? role : null;
  }
}
