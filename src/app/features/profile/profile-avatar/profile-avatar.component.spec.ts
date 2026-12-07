import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProfileAvatarComponent } from './profile-avatar.component';

/** Avatar circular de iniciales — ANG-019 (D4(a)). */
describe('ProfileAvatarComponent', () => {
  let fixture: ComponentFixture<ProfileAvatarComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileAvatarComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileAvatarComponent);
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('pinta las iniciales recibidas', () => {
    fixture.componentInstance.initials = 'AL';
    fixture.detectChanges();

    const initials = host().querySelector('.profile-avatar__initials');

    expect(initials?.textContent?.trim()).toBe('AL');
    expect(host().querySelector('.profile-avatar__icon')).toBeNull();
  });

  it('pinta una sola inicial', () => {
    fixture.componentInstance.initials = 'A';
    fixture.detectChanges();

    expect(
      host().querySelector('.profile-avatar__initials')?.textContent?.trim(),
    ).toBe('A');
  });

  it('muestra el icono genérico cuando no hay iniciales', () => {
    fixture.componentInstance.initials = '';
    fixture.detectChanges();

    const icon = host().querySelector('.profile-avatar__icon');

    expect(icon).not.toBeNull();
    expect(host().querySelector('.profile-avatar__initials')).toBeNull();
    expect(
      host().querySelector('.profile-avatar')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(icon?.getAttribute('focusable')).toBe('false');
  });

  it('es decorativo: el contenedor oculta el avatar a lectores de pantalla', () => {
    fixture.componentInstance.initials = 'AL';
    fixture.detectChanges();

    const avatar = host().querySelector('.profile-avatar');

    expect(avatar?.getAttribute('aria-hidden')).toBe('true');
    expect(avatar?.querySelector('img')).toBeNull();
  });

  it('funciona con el valor por defecto (sin iniciales)', () => {
    fixture.detectChanges();

    expect(host().querySelector('.profile-avatar__icon')).not.toBeNull();
  });
});
