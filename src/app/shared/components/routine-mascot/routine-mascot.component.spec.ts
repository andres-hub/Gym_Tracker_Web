import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RoutineMascotComponent } from './routine-mascot.component';

const FRONT_BASE = 'assets/mascot/mascot-loading-base.png';
const BACK_BASE = 'assets/mascot/mascot-muscles-back.png';

describe('RoutineMascotComponent', () => {
  let fixture: ComponentFixture<RoutineMascotComponent>;

  function create(muscles: readonly string[] = []): void {
    fixture = TestBed.createComponent(RoutineMascotComponent);
    fixture.componentInstance.muscles = muscles;
    fixture.detectChanges();
  }

  function baseSrc(): string | null {
    return (
      fixture.nativeElement.querySelector('.routine-mascot__base') as HTMLImageElement | null
    )?.getAttribute('src') ?? null;
  }

  function glowSrcs(): string[] {
    return [...fixture.nativeElement.querySelectorAll('.routine-mascot__glow')].map(
      (image: HTMLImageElement) => image.getAttribute('src') ?? '',
    );
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoutineMascotComponent],
    }).compileComponents();
  });

  it('muestra la base frontal sin glow cuando no hay músculos', () => {
    create();

    expect(baseSrc()).toBe(FRONT_BASE);
    expect(glowSrcs()).toEqual([]);
  });

  it('ilumina las capas frontales y deduplica los hombros', () => {
    create(['pectoral', 'biceps', 'side-delts', 'hombro-anterior', 'traps']);

    expect(baseSrc()).toBe(FRONT_BASE);
    expect(glowSrcs().sort()).toEqual(
      [
        'assets/mascot/muscle-glow/biceps.png',
        'assets/mascot/muscle-glow/pectoral.png',
        'assets/mascot/muscle-glow/shoulders.png',
      ].sort(),
    );
  });

  it('elige la espalda cuando concentra más músculos de la rutina', () => {
    create(['back', 'rear-delts', 'triceps', 'biceps']);

    expect(baseSrc()).toBe(BACK_BASE);
    expect(glowSrcs().sort()).toEqual(
      [
        'assets/mascot/muscle-glow/back/back.png',
        'assets/mascot/muscle-glow/back/rear-delts.png',
        'assets/mascot/muscle-glow/back/triceps.png',
      ].sort(),
    );
  });

  it('prefiere el frente en empate y marca la mascota como decorativa', () => {
    create(['biceps', 'triceps']);

    expect(baseSrc()).toBe(FRONT_BASE);
    expect(glowSrcs()).toEqual(['assets/mascot/muscle-glow/biceps.png']);
    expect(
      fixture.nativeElement.querySelector('.routine-mascot')?.getAttribute('aria-hidden'),
    ).toBe('true');
  });
});
