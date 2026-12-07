import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkoutSetDetail } from '../../../../core/models/workout.model';
import { WorkoutSeriesListComponent } from './workout-series-list.component';

function makeSet(
  setNumber: number,
  overrides: Partial<WorkoutSetDetail> = {},
): WorkoutSetDetail {
  return {
    id: `set-${setNumber}`,
    setNumber,
    weight: 80,
    repetitions: 10,
    restDuration: 0,
    startedAt: '2026-11-17T18:02:00+00:00',
    finishedAt: '2026-11-17T18:02:42+00:00',
    durationSeconds: 42,
    ...overrides,
  };
}

describe('WorkoutSeriesListComponent', () => {
  let fixture: ComponentFixture<WorkoutSeriesListComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkoutSeriesListComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WorkoutSeriesListComponent);
  });

  function render(sets: readonly WorkoutSetDetail[]): void {
    fixture.componentInstance.sets = sets;
    fixture.componentInstance.exerciseName = 'Press de banca';
    fixture.detectChanges();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function titles(): string[] {
    return Array.from(element().querySelectorAll('h3')).map(
      (title) => title.textContent?.trim() ?? '',
    );
  }

  function pairs(index: number): Array<[string, string]> {
    const item = element().querySelectorAll('.workout-series-list__item')[index];
    return Array.from(item.querySelectorAll('.workout-series-list__pair')).map(
      (pair) => [
        pair.querySelector('dt')?.textContent?.trim() ?? '',
        pair.querySelector('dd')?.textContent?.trim() ?? '',
      ],
    );
  }

  it('renderiza una lista semántica con las etiquetas visibles y su nombre accesible', () => {
    render([makeSet(1)]);

    const list = element().querySelector('ul');
    const items = element().querySelectorAll('li');

    expect(list).not.toBeNull();
    expect(items.length).toBe(1);
    expect(list?.getAttribute('aria-label')).toBe('Series de Press de banca');
    expect(element().querySelectorAll('dl').length).toBe(1);
  });

  it('muestra los siete campos con etiqueta y valor', () => {
    render([makeSet(1)]);

    const all = pairs(0);

    expect(all.map(([label]) => label)).toEqual([
      'Peso',
      'Repeticiones',
      'Descanso',
      'Inicio',
      'Fin',
      'Duración',
    ]);
    expect(all[0][1]).toBe('80 kg');
    expect(all[1][1]).toBe('10');
    expect(all[2][1]).toBe('0 s');
    expect(all[3][1].length).toBeGreaterThan(0);
    expect(all[4][1].length).toBeGreaterThan(0);
    expect(all[5][1]).toBe('42 s');
  });

  it('conserva el orden y los huecos de setNumber sin renumerar', () => {
    render([makeSet(1), makeSet(3)]);

    expect(titles()).toEqual(['Serie 1', 'Serie 3']);
    expect(element().textContent ?? '').not.toContain('Serie 2');
  });

  it('formatea peso con coma decimal y descanso con minutos', () => {
    render([makeSet(1, { weight: 82.5, restDuration: 90, durationSeconds: 55 })]);

    expect(pairs(0)[0][1]).toBe('82,5 kg');
    expect(pairs(0)[2][1]).toBe('1 min 30 s');
    expect(pairs(0)[5][1]).toBe('55 s');
  });

  it('usa elementos time con el datetime ISO del contrato', () => {
    render([makeSet(1)]);

    const times = Array.from(element().querySelectorAll('time'));

    expect(times.length).toBe(2);
    expect(times[0].getAttribute('datetime')).toBe('2026-11-17T18:02:00+00:00');
    expect(times[1].getAttribute('datetime')).toBe('2026-11-17T18:02:42+00:00');
  });

  it('no ofrece acciones ni controles de escritura', () => {
    render([makeSet(1), makeSet(3)]);

    expect(element().querySelector('button')).toBeNull();
    expect(element().querySelector('input')).toBeNull();
    expect(element().querySelector('a')).toBeNull();
  });

  it('usa una cuadrícula responsive de pares etiqueta/valor sin scroll horizontal', () => {
    render([makeSet(1)]);

    const grid = element().querySelector(
      '.workout-series-list__data',
    ) as HTMLElement;
    const style = getComputedStyle(grid);

    expect(style.display).toBe('grid');
    expect(style.gridTemplateColumns.split(' ').length).toBeGreaterThanOrEqual(2);
    expect(style.overflowX).not.toBe('scroll');
  });
});
