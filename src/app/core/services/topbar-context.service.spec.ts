import { TestBed } from '@angular/core/testing';

import { TopbarContext, TopbarContextService } from './topbar-context.service';

/** Spec del contexto de la franja — ANG-030 (T-ANG030-01). */
describe('TopbarContextService', () => {
  let service: TopbarContextService;

  const context: TopbarContext = {
    title: 'Crear rutina',
    backLink: '/routines',
    backLabel: 'Volver a rutinas',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(TopbarContextService);
  });

  it('publica el contexto y devuelve un token de propiedad', () => {
    const token = service.setContext(context);

    expect(typeof token).toBe('symbol');
    expect(service.context()).toEqual(context);
  });

  it('limpia el contexto con el token propietario', () => {
    const token = service.setContext(context);

    service.clear(token);

    expect(service.context()).toBeNull();
  });

  it('ignora un token obsoleto y conserva el contexto vigente', () => {
    const stale = service.setContext(context);
    const current = service.setContext({ ...context, title: 'Editar rutina' });

    service.clear(stale);

    expect(service.context()?.title).toBe('Editar rutina');
    service.clear(current);
    expect(service.context()).toBeNull();
  });

  it('reset limpia el contexto sin token', () => {
    service.setContext(context);

    service.reset();

    expect(service.context()).toBeNull();
  });

  it('update conserva el token y el resto del contexto', () => {
    const token = service.setContext(context);

    service.update(token, {
      ...context,
      subtitle: 'Ejercicio 1 de 3',
    });

    expect(service.context()?.title).toBe('Crear rutina');
    expect(service.context()?.subtitle).toBe('Ejercicio 1 de 3');
  });

  it('ignora update con un token obsoleto', () => {
    const stale = service.setContext(context);
    const current = service.setContext({ ...context, title: 'Sesión' });

    service.update(stale, { ...context, title: 'Obsoleto' });
    expect(service.context()?.title).toBe('Sesión');

    service.update(current, { ...context, title: 'Sesión 2' });
    expect(service.context()?.title).toBe('Sesión 2');
  });
});
