import { Component } from '@angular/core';

/**
 * Placeholder de recuperación de contraseña (esqueleto ANG-002).
 * Ruta RESERVADA sin flujo de datos (D-5): no existe contrato API de
 * recuperación en `docs/api/` y no se inventan endpoints.
 */
@Component({
  selector: 'app-forgot-password',
  standalone: true,
  template: `
    <section>
      <h1>Recuperar contraseña</h1>
      <p>Ruta reservada: sin flujo de datos hasta disponer de un contrato API.</p>
    </section>
  `,
})
export class ForgotPasswordComponent {}
