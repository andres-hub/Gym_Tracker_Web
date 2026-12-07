import { HttpContext } from '@angular/common/http';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';

import {
  SKIP_GLOBAL_ERROR_ALERT,
  skipGlobalErrorAlert,
} from '../errors/alert-context';
import {
  SKIP_GLOBAL_LOADING,
  skipBackgroundRequest,
  skipGlobalLoading,
} from '../interceptors/loading-context';
import {
  LOADING_MIN_VISIBLE_MS,
  LOADING_SHOW_DELAY_MS,
  LoadingService,
} from './loading.service';

/**
 * Spec de `LoadingService` (ANG-023, D4).
 *
 * Cubre el estado inicial, la aparición inmediata sin retardo, el mínimo
 * visible, la concurrencia, la reentrada durante el mínimo, la liberación
 * idempotente, la limpieza al destruir y el contexto de exclusión.
 */
describe('LoadingService', () => {
  let service: LoadingService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(LoadingService);
  });

  it('no tiene retardo y conserva 600 ms de mínimo visible', () => {
    expect(LOADING_SHOW_DELAY_MS).toBe(0);
    expect(LOADING_MIN_VISIBLE_MS).toBe(600);
  });

  it('empieza oculto', () => {
    expect(service.visible()).toBeFalse();
  });

  it('muestra el overlay desde la primera petición, sin retardo', fakeAsync(() => {
    const release = service.begin();

    expect(service.visible()).toBeTrue();

    release();
    tick(LOADING_MIN_VISIBLE_MS);
    expect(service.visible()).toBeFalse();
  }));

  it('una petición corta (~30 ms) sí muestra el overlay y lo mantiene el mínimo', fakeAsync(() => {
    const release = service.begin();
    expect(service.visible()).toBeTrue();

    tick(30);
    release();

    tick(LOADING_MIN_VISIBLE_MS - 31);
    expect(service.visible()).toBeTrue();

    tick(1);
    expect(service.visible()).toBeFalse();
  }));

  it('mantiene el mínimo visible desde que aparece', fakeAsync(() => {
    const release = service.begin();
    expect(service.visible()).toBeTrue();

    tick(20);
    release();

    tick(LOADING_MIN_VISIBLE_MS - 21);
    expect(service.visible()).toBeTrue();

    tick(1);
    expect(service.visible()).toBeFalse();
  }));

  it('vuelve a mostrarse de inmediato en una petición posterior', fakeAsync(() => {
    service.begin()();
    tick(LOADING_MIN_VISIBLE_MS);
    expect(service.visible()).toBeFalse();

    const release = service.begin();
    expect(service.visible()).toBeTrue();

    release();
    tick(LOADING_MIN_VISIBLE_MS);
    expect(service.visible()).toBeFalse();
  }));

  it('comparte una sola visibilidad entre peticiones concurrentes', fakeAsync(() => {
    const releaseFirst = service.begin();
    const releaseSecond = service.begin();
    expect(service.visible()).toBeTrue();

    releaseFirst();
    tick(100);
    expect(service.visible()).toBeTrue();

    releaseSecond();
    tick(LOADING_MIN_VISIBLE_MS - 101);
    expect(service.visible()).toBeTrue();

    tick(1);
    expect(service.visible()).toBeFalse();
  }));

  it('cancela la ocultación si llega una petición durante el mínimo', fakeAsync(() => {
    const releaseFirst = service.begin();
    expect(service.visible()).toBeTrue();

    tick(100);
    releaseFirst();

    tick(100);
    const releaseSecond = service.begin();
    expect(service.visible()).toBeTrue();

    tick(300);
    expect(service.visible()).toBeTrue();

    releaseSecond();
    tick(LOADING_MIN_VISIBLE_MS - 501);
    expect(service.visible()).toBeTrue();

    tick(1);
    expect(service.visible()).toBeFalse();
  }));

  it('ignora liberaciones duplicadas sin dejar el contador negativo', fakeAsync(() => {
    const release = service.begin();

    release();
    release();
    release();

    const releaseAgain = service.begin();
    expect(service.visible()).toBeTrue();

    releaseAgain();
    tick(LOADING_MIN_VISIBLE_MS);
    expect(service.visible()).toBeFalse();
  }));

  it('limpia la ocultación pendiente al destruirse', fakeAsync(() => {
    const release = service.begin();
    release();
    service.ngOnDestroy();

    expect(service.visible()).toBeFalse();
    tick(LOADING_MIN_VISIBLE_MS + 1000);
    expect(service.visible()).toBeFalse();
  }));

  describe('contexto de exclusión', () => {
    it('muestra loading por defecto', () => {
      const context = new HttpContext();
      expect(context.get(SKIP_GLOBAL_LOADING)).toBeFalse();
    });

    it('skipGlobalLoading excluye solo el loading, no la alerta de error', () => {
      const context = skipGlobalLoading();
      expect(context.get(SKIP_GLOBAL_LOADING)).toBeTrue();
      expect(context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeFalse();
    });

    it('skipBackgroundRequest excluye loading y alerta global', () => {
      const context = skipBackgroundRequest();
      expect(context.get(SKIP_GLOBAL_LOADING)).toBeTrue();
      expect(context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
    });

    it('la exclusión de la alerta de error no afecta al loading', () => {
      const context = skipGlobalErrorAlert();
      expect(context.get(SKIP_GLOBAL_ERROR_ALERT)).toBeTrue();
      expect(context.get(SKIP_GLOBAL_LOADING)).toBeFalse();
    });
  });
});
