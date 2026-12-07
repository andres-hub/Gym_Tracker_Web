import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  Router,
  provideRouter,
  withDisabledInitialNavigation,
} from '@angular/router';

import { routes } from '../../app.routes';
import { API_BASE_URL } from '../../core/config/api-base-url.token';
import { AlertService } from '../../core/errors/alert.service';
import { authGuard } from '../../core/guards/auth.guard';
import { UserProfile } from '../../core/models/user.model';
import { TopbarContextService } from '../../core/services/topbar-context.service';
import { AppLayoutComponent } from '../../layouts/app-layout/app-layout.component';
import { PROFILE_ROUTES } from './profile.routes';
import { ProfileComponent } from './profile.component';

const baseUrl = 'https://localhost:7203/api';
const usersMeUrl = `${baseUrl}/users/me`;
const STORAGE_KEY = 'gym-tracker-theme';

const profile: UserProfile = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  email: 'usuario@test.com',
  name: 'Ana López',
  username: 'ana_lopez',
  role: 0,
  status: 1,
};

@Component({ standalone: true, template: '' })
class TestHomeComponent {}

/**
 * Pantalla de configuración — ANG-019 (T-ANG019-02…07).
 *
 * Cubre carga y estados, mapeo, avatar, edición/dirty, validación local,
 * guardado con refresco único, `400`, `200 + success:false`, correo no
 * persistido, doble envío, respuestas tardías, refresco fallido y tema.
 */
describe('ProfileComponent', () => {
  let fixture: ComponentFixture<ProfileComponent>;
  let component: ProfileComponent;
  let http: HttpTestingController;
  let alertService: AlertService;
  let previousStoredTheme: string | null;

  beforeEach(async () => {
    previousStoredTheme = localStorage.getItem(STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, 'light');

    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(
          [{ path: 'home', component: TestHomeComponent }],
          withDisabledInitialNavigation(),
        ),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    alertService = TestBed.inject(AlertService);
    spyOn(alertService, 'showError');
    spyOn(TestBed.inject(Router), 'navigate').and.returnValue(
      Promise.resolve(true),
    );

    fixture.detectChanges();
  });

  afterEach(() => {
    http.verify();
    document.getElementById('home-shell-title')?.remove();

    if (previousStoredTheme === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, previousStoredTheme);
    }
    document.documentElement.removeAttribute('data-theme');
  });

  // ---------- Utilidades ----------

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function getProfileRequest(): TestRequest {
    return http.expectOne(
      (request) => request.method === 'GET' && request.url === usersMeUrl,
    );
  }

  function putRequest(): TestRequest {
    return http.expectOne(
      (request) => request.method === 'PUT' && request.url === usersMeUrl,
    );
  }

  function flushProfile(value: UserProfile = profile): void {
    getProfileRequest().flush({
      success: true,
      message: 'Proceso exitoso',
      data: value,
    });
    fixture.detectChanges();
  }

  function inputFor(name: string): HTMLInputElement {
    return host().querySelector(`input[name="${name}"]`) as HTMLInputElement;
  }

  function setValue(name: string, value: string): void {
    const field = inputFor(name);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function submit(): void {
    const form = host().querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function saveButton(): HTMLButtonElement {
    return host().querySelector('.profile__actions button') as HTMLButtonElement;
  }

  function text(): string {
    return host().textContent ?? '';
  }

  // ---------- Carga inicial y estados ----------

  describe('carga inicial', () => {
    it('hace una sola petición, muestra el spinner y enfoca la pantalla', () => {
      expect(component.phase).toBe('loading');
      expect(host().querySelector('app-spinner')).not.toBeNull();

      const section = host().querySelector('.profile__section') as HTMLElement;
      expect(section.getAttribute('aria-busy')).toBe('true');

      // El título vive en la franja global; no se duplica un h1 interno.
      expect(host().querySelector('h1')).toBeNull();
      expect(TestBed.inject(TopbarContextService).context()?.title).toBe(
        'Configuración',
      );

      const profile = host().querySelector('.profile') as HTMLElement;
      expect(profile.getAttribute('tabindex')).toBe('-1');
      expect(document.activeElement).toBe(profile);

      // No se pintan campos vacíos como si fueran datos.
      expect(host().querySelectorAll('input').length).toBe(0);

      // Preferencias está disponible aunque el perfil esté cargando.
      expect(host().querySelector('app-settings-preferences')).not.toBeNull();

      // Región aria-live permanente para anuncios.
      expect(
        host().querySelector('.visually-hidden[role="status"][aria-live="polite"]'),
      ).not.toBeNull();

      flushProfile();

      expect(component.phase).toBe('ready');
      expect(section.getAttribute('aria-busy')).toBeNull();
    });

    it('enfoca el título global cuando la franja ya está pintada', () => {
      const shellTitle = document.createElement('h1');
      shellTitle.id = 'home-shell-title';
      shellTitle.tabIndex = -1;
      document.body.appendChild(shellTitle);

      component.ngAfterViewInit();

      expect(document.activeElement).toBe(shellTitle);

      flushProfile();
    });

    it('limpia el contexto de la franja al destruirse', () => {
      flushProfile();

      const topbar = TestBed.inject(TopbarContextService);
      expect(topbar.context()?.title).toBe('Configuración');

      fixture.destroy();

      expect(topbar.context()).toBeNull();
    });

    it('expone la sección de perfil como región accesible (ANG-024)', () => {
      const section = host().querySelector('.profile__section') as HTMLElement;

      expect(section.getAttribute('role')).toBe('region');
      expect(section.getAttribute('aria-labelledby')).toBe('profile-heading');
      expect(section.hasAttribute('appScrollableRegion')).toBeTrue();
      expect(host().querySelector('app-settings-preferences')).not.toBeNull();

      flushProfile();
    });

    it('mapea name, username y email a los tres campos', () => {
      flushProfile();

      const labels = Array.from(
        host().querySelectorAll('app-input label') as NodeListOf<HTMLLabelElement>,
      ).map((label) => label.textContent?.trim());

      expect(labels).toEqual([
        'Nombre',
        'Nombre de usuario',
        'Correo electrónico',
      ]);
      expect(inputFor('name').value).toBe('Ana López');
      expect(inputFor('username').value).toBe('ana_lopez');
      expect(inputFor('email').value).toBe('usuario@test.com');
      expect(inputFor('email').type).toBe('email');
      expect(inputFor('name').getAttribute('autocomplete')).toBe('name');
      expect(inputFor('username').getAttribute('autocomplete')).toBe(
        'username',
      );
      expect(inputFor('email').getAttribute('autocomplete')).toBe('email');
      expect(inputFor('name').getAttribute('maxlength')).toBe('100');
      expect(inputFor('username').getAttribute('maxlength')).toBe('50');
      expect(text()).not.toContain('El correo se valida al guardar');
    });

    it('no pinta id, role ni status', () => {
      flushProfile();

      expect(text()).not.toContain(profile.id);
      expect(text()).not.toContain('Admin');
      expect(text()).not.toContain('Inactivo');
      expect(text()).not.toContain('Estado');
    });

    it('muestra vacíos tal cual, sin textos inventados', () => {
      flushProfile({ ...profile, name: '', username: '', email: '' });

      expect(inputFor('name').value).toBe('');
      expect(inputFor('username').value).toBe('');
      expect(inputFor('email').value).toBe('');
      expect(text()).not.toContain('Sin nombre');
    });

    it('muestra las iniciales del nombre en el avatar', () => {
      flushProfile();

      expect(
        host().querySelector('.profile-avatar__initials')?.textContent?.trim(),
      ).toBe('AL');
    });

    it('usa username como respaldo del avatar y el icono si falta todo', () => {
      flushProfile({ ...profile, name: '' });
      expect(
        host().querySelector('.profile-avatar__initials')?.textContent?.trim(),
      ).toBe('A');

      component.load();
      flushProfile({ ...profile, name: '', username: '' });

      expect(host().querySelector('.profile-avatar__icon')).not.toBeNull();
      expect(host().querySelector('.profile-avatar__initials')).toBeNull();
    });
  });

  // ---------- Errores de carga ----------

  describe('errores de carga', () => {
    it('trata el 404 de negocio como notFound, sin reintento ni campos', () => {
      getProfileRequest().flush(
        { success: false, message: 'El usuario no existe' },
        { status: 404, statusText: 'Not Found' },
      );
      fixture.detectChanges();

      expect(component.phase).toBe('notFound');
      expect(text()).toContain('El usuario no existe');
      expect(host().querySelector('.app-error-state button')).toBeNull();
      expect(host().querySelectorAll('input').length).toBe(0);
      expect(
        (host().querySelector('.profile__home-link') as HTMLAnchorElement)
          .getAttribute('href'),
      ).toBe('/home');
      expect(alertService.showError).not.toHaveBeenCalled();
    });

    it('muestra una sola alerta global en 500 y reintenta con una petición', () => {
      getProfileRequest().flush(
        {
          success: false,
          message:
            'Error interno del servidor, por favor contacte con el administrador',
          errorId: '0f8fad5b-d9cb-469f-a165-70867728950e',
        },
        { status: 500, statusText: 'Server Error' },
      );
      fixture.detectChanges();

      expect(alertService.showError).toHaveBeenCalledTimes(1);
      expect(component.phase).toBe('errorInitial');

      const state = host().querySelector('.app-error-state') as HTMLElement;
      expect(state.textContent).toContain('No pudimos cargar tu perfil');
      // El mensaje técnico no se duplica inline.
      expect(state.textContent).not.toContain('Error interno del servidor');

      const retry = state.querySelector('button') as HTMLButtonElement;
      expect(retry.textContent?.trim()).toBe('Reintentar');

      retry.click();
      fixture.detectChanges();

      flushProfile();

      expect(component.phase).toBe('ready');
      expect(inputFor('name').value).toBe('Ana López');
    });

    it('trata el fallo de red como error con reintento y alerta única', () => {
      getProfileRequest().error(new ProgressEvent('error'));
      fixture.detectChanges();

      expect(component.phase).toBe('errorInitial');
      expect(alertService.showError).toHaveBeenCalledTimes(1);
      expect(host().querySelector('.app-error-state')).not.toBeNull();
    });

    it('un 200 sin data es defensivo: error con reintento y sin alerta', () => {
      getProfileRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: null,
      });
      fixture.detectChanges();

      expect(component.phase).toBe('errorInitial');
      expect(alertService.showError).not.toHaveBeenCalled();
      expect(host().querySelector('.app-error-state button')).not.toBeNull();
      expect(host().querySelectorAll('input').length).toBe(0);
    });

    it('un 401 no genera mensajes locales (lo gestiona el interceptor)', () => {
      getProfileRequest().flush(
        {},
        { status: 401, statusText: 'Unauthorized' },
      );
      fixture.detectChanges();

      expect(alertService.showError).not.toHaveBeenCalled();
      expect(host().querySelector('.app-error-state')).toBeNull();
      expect(host().querySelector('.profile__form-error')).toBeNull();
      expect(component.phase).toBe('loading');
    });

    it('descarta la respuesta tardía de una carga anterior', () => {
      const firstRequest = getProfileRequest();

      component.load();
      fixture.detectChanges();

      const pending = http.match(
        (request) => request.method === 'GET' && request.url === usersMeUrl,
      );
      expect(pending.length).toBe(1);

      pending[0].flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Perfil Nuevo' },
      });
      fixture.detectChanges();

      expect(inputFor('name').value).toBe('Perfil Nuevo');

      firstRequest.flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Perfil Viejo' },
      });
      fixture.detectChanges();

      expect(inputFor('name').value).toBe('Perfil Nuevo');
    });
  });

  // ---------- Edición local y validación ----------

  describe('edición local', () => {
    it('deshabilita Guardar sin cambios y lo habilita al editar', () => {
      flushProfile();

      expect(saveButton().disabled).toBeTrue();

      setValue('name', 'Ana Lópezz');
      expect(component.dirty).toBeTrue();
      expect(saveButton().disabled).toBeFalse();

      setValue('name', 'Ana López');
      expect(component.dirty).toBeFalse();
      expect(saveButton().disabled).toBeTrue();
    });

    it('un Enter sin cambios no lanza ningún PUT', () => {
      flushProfile();

      submit();

      http.expectNone(
        (request) => request.method === 'PUT' && request.url === usersMeUrl,
      );
      expect(component.dirty).toBeFalse();
    });

    it('valida localmente, no hace PUT y enfoca el primer campo inválido', () => {
      flushProfile();

      setValue('name', '   ');
      setValue('username', 'ab');
      setValue('email', 'no-es-email');
      submit();

      http.expectNone(
        (request) => request.method === 'PUT' && request.url === usersMeUrl,
      );

      expect(text()).toContain('El nombre es obligatorio.');
      expect(text()).toContain(
        'El nombre de usuario debe tener al menos 3 caracteres.',
      );
      expect(text()).toContain('El correo electrónico no es válido.');
      expect(document.activeElement).toBe(inputFor('name'));

      // Los valores escritos se conservan.
      expect(inputFor('name').value).toBe('   ');
      expect(inputFor('username').value).toBe('ab');
    });

    it('impide superar los límites 100 y 50 caracteres', () => {
      flushProfile();

      setValue('name', 'a'.repeat(101));
      setValue('username', 'b'.repeat(51));
      submit();

      http.expectNone(
        (request) => request.method === 'PUT' && request.url === usersMeUrl,
      );

      expect(text()).toContain(
        'El nombre no puede superar los 100 caracteres.',
      );
      expect(text()).toContain(
        'El nombre de usuario no puede superar los 50 caracteres.',
      );
      expect(document.activeElement).toBe(inputFor('name'));
    });

    it('revalida el campo que ya mostraba error al corregirlo', () => {
      flushProfile();

      setValue('email', 'mal');
      submit();
      expect(
        host().querySelectorAll('.app-input__error').length,
      ).toBe(1);

      setValue('email', 'nuevo@test.com');

      expect(host().querySelectorAll('.app-input__error').length).toBe(0);
      expect(component.fieldErrors.email).toBeUndefined();
    });
  });

  // ---------- Guardado ----------

  describe('guardado', () => {
    it('envía un único PUT exacto, anuncia el éxito y refresca con un GET', () => {
      flushProfile();

      setValue('name', 'Nuevo Nombre');
      setValue('email', 'nuevo@test.com');
      submit();

      const put = putRequest();

      expect(put.request.body).toEqual({
        name: 'Nuevo Nombre',
        email: 'nuevo@test.com',
        username: 'ana_lopez',
      });
      expect(Object.keys(put.request.body as object)).toEqual([
        'name',
        'email',
        'username',
      ]);
      expect(saveButton().disabled).toBeTrue();
      expect(saveButton().getAttribute('aria-busy')).toBe('true');

      put.flush({
        success: true,
        message: 'Proceso exitoso',
        // El eco del PUT no debe alimentar la vista.
        data: {
          ...profile,
          name: 'Nombre del PUT',
          email: 'nuevo@test.com',
        },
      });
      fixture.detectChanges();

      const success = host().querySelector(
        '.profile__success',
      ) as HTMLElement;
      expect(success.textContent?.trim()).toBe('Perfil guardado.');
      expect(success.textContent).not.toContain('correo');

      // Un único GET de refresco.
      const refresh = getProfileRequest();
      refresh.flush({
        success: true,
        message: 'Proceso exitoso',
        data: {
          ...profile,
          name: 'Nombre Servidor',
          email: 'usuario@test.com',
        },
      });
      fixture.detectChanges();

      expect(inputFor('name').value).toBe('Nombre Servidor');
      expect(inputFor('email').value).toBe('usuario@test.com');
      expect(component.baseline.name).toBe('Nombre Servidor');
      expect(component.dirty).toBeFalse();
      expect(saveButton().disabled).toBeTrue();

      // El correo no se persistió: aviso neutral y se muestra el del servidor.
      expect(text()).toContain(
        'El correo electrónico no se actualizó; se muestra el valor del servidor.',
      );
    });

    it('el PUT no pinta la vista aunque el eco traiga otro name', () => {
      flushProfile();

      setValue('name', 'Nombre Escrito');
      submit();

      putRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: {
          ...profile,
          name: 'Nombre del PUT',
        },
      });
      fixture.detectChanges();

      // Hasta que responde el GET de refresco, manda lo escrito, no el eco.
      expect(inputFor('name').value).toBe('Nombre Escrito');

      getProfileRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Nombre del GET' },
      });
      fixture.detectChanges();

      expect(inputFor('name').value).toBe('Nombre del GET');
      expect(component.baseline.name).toBe('Nombre del GET');
    });

    it('un 200 con success:false es error de negocio inline, sin refresco', () => {
      flushProfile();

      setValue('name', 'Nombre Conservado');
      submit();

      putRequest().flush({
        success: false,
        message: 'El usuario no existe',
        data: null,
      });
      fixture.detectChanges();

      expect(text()).toContain('El usuario no existe');
      expect(host().querySelector('.profile__success')).toBeNull();
      expect(component.saved).toBeFalse();
      expect(component.refreshing).toBeFalse();

      // No se lanza el GET de refresco.
      http.expectNone(
        (request) => request.method === 'GET' && request.url === usersMeUrl,
      );

      // Valores conservados y formulario sucio.
      expect(inputFor('name').value).toBe('Nombre Conservado');
      expect(component.dirty).toBeTrue();
      expect(saveButton().disabled).toBeFalse();
      expect(document.activeElement).toBe(
        host().querySelector('.profile__form-error'),
      );
    });

    it('reparte el 400 de validación por campo, conserva valores y enfoca', () => {
      flushProfile();

      setValue('username', 'usuario_nuevo');
      setValue('email', 'invalido@test.com');
      submit();

      putRequest().flush(
        {
          success: false,
          message: 'Errores de validación',
          errors: [
            'El email no es válido',
            'El nombre de usuario debe tener al menos 3 caracteres',
            'Mensaje no asociado',
          ],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(component.fieldErrors.email).toBe('El email no es válido');
      expect(component.fieldErrors.username).toBe(
        'El nombre de usuario debe tener al menos 3 caracteres',
      );
      expect(text()).toContain('Mensaje no asociado');
      expect(host().querySelector('.profile__success')).toBeNull();

      // Foco al primer inválido en el orden Nombre → Usuario → Correo.
      expect(document.activeElement).toBe(inputFor('username'));

      // Valores conservados.
      expect(inputFor('username').value).toBe('usuario_nuevo');
      expect(inputFor('email').value).toBe('invalido@test.com');
      expect(component.dirty).toBeTrue();
    });

    it('un 400 sin errors[] deja el mensaje real en el error de formulario', () => {
      flushProfile();

      setValue('name', 'Nombre');
      submit();

      putRequest().flush(
        { success: false, message: 'Errores de validación' },
        { status: 400, statusText: 'Bad Request' },
      );
      fixture.detectChanges();

      expect(
        host().querySelector('.profile__form-error')?.textContent?.trim(),
      ).toBe('Errores de validación');
    });

    it('un 500 en el PUT no duplica el mensaje inline y conserva valores', () => {
      flushProfile();

      setValue('name', 'Nombre Conservado');
      submit();

      putRequest().flush(
        {
          success: false,
          message:
            'Error interno del servidor, por favor contacte con el administrador',
        },
        { status: 500, statusText: 'Server Error' },
      );
      fixture.detectChanges();

      // La alerta global la emite el interceptor; el componente no la duplica.
      expect(alertService.showError).not.toHaveBeenCalled();
      expect(host().querySelector('.profile__form-error')).toBeNull();
      expect(host().querySelector('.profile__success')).toBeNull();

      http.expectNone(
        (request) => request.method === 'GET' && request.url === usersMeUrl,
      );

      expect(component.saving).toBeFalse();
      expect(inputFor('name').value).toBe('Nombre Conservado');
      expect(component.dirty).toBeTrue();
      expect(saveButton().disabled).toBeFalse();
    });

    it('evita un segundo PUT por doble envío', () => {
      flushProfile();

      setValue('name', 'Doble Envío');
      submit();
      submit();

      const put = putRequest();
      expect(put.request.method).toBe('PUT');

      put.flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Doble Envío' },
      });
      fixture.detectChanges();

      flushProfile({ ...profile, name: 'Doble Envío' });

      expect(component.saving).toBeFalse();
    });

    it('no sobrescribe una edición hecha durante el refresco', () => {
      flushProfile();

      setValue('name', 'Guardado');
      submit();

      putRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Guardado' },
      });
      fixture.detectChanges();

      expect(component.refreshing).toBeTrue();

      setValue('username', 'editado_durante');

      getProfileRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Servidor', username: 'ana_lopez' },
      });
      fixture.detectChanges();

      expect(component.baseline.name).toBe('Servidor');
      expect(inputFor('username').value).toBe('editado_durante');
      expect(component.dirty).toBeTrue();
      expect(component.canSave).toBeTrue();
    });

    it('si el refresco falla, avisa y solo reintenta el GET', () => {
      flushProfile();

      setValue('name', 'Guardado');
      submit();

      putRequest().flush({
        success: true,
        message: 'Proceso exitoso',
        data: { ...profile, name: 'Guardado' },
      });
      fixture.detectChanges();

      getProfileRequest().flush(
        { success: false, message: 'Error interno del servidor' },
        { status: 500, statusText: 'Server Error' },
      );
      fixture.detectChanges();

      expect(component.refreshFailed).toBeTrue();
      expect(text()).toContain(
        'El perfil se guardó, pero no pudimos recargar los datos.',
      );
      // El refresco va marcado como silencioso: no abre alerta global.
      expect(alertService.showError).not.toHaveBeenCalled();

      const retry = host().querySelector(
        '.profile__refresh button',
      ) as HTMLButtonElement;
      retry.click();
      fixture.detectChanges();

      http.expectNone(
        (request) => request.method === 'PUT' && request.url === usersMeUrl,
      );

      flushProfile({ ...profile, name: 'Servidor' });

      expect(component.refreshFailed).toBeFalse();
      expect(inputFor('name').value).toBe('Servidor');
    });
  });

  // ---------- Tema ----------

  it('permite cambiar el tema desde Preferencias sin tocar el perfil', () => {
    flushProfile();

    const toggle = host().querySelector(
      'app-settings-preferences .theme-toggle',
    ) as HTMLButtonElement;

    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('dark');

    http.expectNone(
      (request) => request.method === 'PUT' && request.url === usersMeUrl,
    );
  });
});

/** Regresión de la ruta canónica `/profile` (D1(a), CA2/E22). */
describe('ruta /profile (ANG-019)', () => {
  it('se mantiene bajo authGuard, con lazy loading y sin /settings', () => {
    const layout = routes.find(
      (route) => route.component === AppLayoutComponent,
    );
    const profileRoute = layout?.children?.find(
      (route) => route.path === 'profile',
    );

    expect(profileRoute).toBeDefined();
    expect(profileRoute?.canActivate).toContain(authGuard);
    expect(profileRoute?.loadChildren).toBeDefined();
    expect(profileRoute?.redirectTo).toBeUndefined();

    expect(layout?.children?.some((route) => route.path === 'settings')).toBeFalse();
    expect(routes.some((route) => route.path === 'settings')).toBeFalse();
  });

  it('resuelve ProfileComponent en una ruta única sin hijos', () => {
    expect(PROFILE_ROUTES.length).toBe(1);
    expect(PROFILE_ROUTES[0].path).toBe('');
    expect(PROFILE_ROUTES[0].component).toBe(ProfileComponent);
    expect(PROFILE_ROUTES[0].children).toBeUndefined();
    expect(PROFILE_ROUTES[0].loadChildren).toBeUndefined();
  });
});
