import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ScrollableRegionDirective } from './scrollable-region.directive';

@Component({
  standalone: true,
  imports: [ScrollableRegionDirective],
  template: `
    <div
      class="region"
      appScrollableRegion
      role="region"
      aria-label="Región de prueba"
      [style.overflow-y]="overflow"
      [style.height.px]="height"
    >
      <p>Contenido</p>
    </div>
  `,
})
class ScrollableRegionHostComponent {
  overflow = 'auto';
  height = 100;
}

/**
 * Región desplazable accesible — ANG-024 (T-ANG024-03).
 *
 * El `tabindex` solo existe cuando el host desborda y se retira al dejar de
 * hacerlo. La directiva no intercepta teclas ni atrapa el foco, y libera sus
 * observadores al destruirse.
 */
describe('ScrollableRegionDirective', () => {
  let fixture: ComponentFixture<ScrollableRegionHostComponent>;
  let host: ScrollableRegionHostComponent;
  let element: HTMLElement;
  let directive: ScrollableRegionDirective;
  let scrollHeight = 100;
  let clientHeight = 100;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ScrollableRegionHostComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(ScrollableRegionHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
    element = fixture.nativeElement.querySelector('.region') as HTMLElement;
    directive = fixture.debugElement
      .query(By.directive(ScrollableRegionDirective))
      .injector.get(ScrollableRegionDirective);

    spyOnProperty(element, 'scrollHeight', 'get').and.callFake(
      () => scrollHeight,
    );
    spyOnProperty(element, 'clientHeight', 'get').and.callFake(
      () => clientHeight,
    );
  });

  afterEach(() => {
    fixture.destroy();
  });

  function fakeHeights(nextScroll: number, nextClient: number): void {
    scrollHeight = nextScroll;
    clientHeight = nextClient;
  }

  it('no añade tabindex cuando el contenido cabe', () => {
    fakeHeights(100, 100);

    directive.refresh();

    expect(element.hasAttribute('tabindex')).toBeFalse();
  });

  it('añade tabindex="0" cuando la región desborda', () => {
    fakeHeights(500, 100);

    directive.refresh();

    expect(element.getAttribute('tabindex')).toBe('0');
  });

  it('retira tabindex cuando deja de desbordar', () => {
    fakeHeights(500, 100);
    directive.refresh();
    expect(element.getAttribute('tabindex')).toBe('0');

    fakeHeights(100, 100);
    directive.refresh();

    expect(element.hasAttribute('tabindex')).toBeFalse();
  });

  it('no añade tabindex si el host no tiene scroll propio', () => {
    host.overflow = 'visible';
    fixture.detectChanges();
    fakeHeights(500, 100);

    directive.refresh();

    expect(element.hasAttribute('tabindex')).toBeFalse();
  });

  it('respeta un tabindex propio de la plantilla', () => {
    element.setAttribute('tabindex', '-1');
    fakeHeights(500, 100);

    directive.refresh();

    expect(element.getAttribute('tabindex')).toBe('-1');
  });

  it('no intercepta ni cancela eventos de teclado', () => {
    fakeHeights(500, 100);
    directive.refresh();

    const event = new KeyboardEvent('keydown', {
      key: 'PageDown',
      bubbles: true,
      cancelable: true,
    });
    const dispatched = element.dispatchEvent(event);

    expect(dispatched).toBeTrue();
    expect(event.defaultPrevented).toBeFalse();
  });

  it('libera ResizeObserver y MutationObserver al destruirse', () => {
    const resizeDisconnect = spyOn(
      ResizeObserver.prototype,
      'disconnect',
    ).and.callThrough();
    const mutationDisconnect = spyOn(
      MutationObserver.prototype,
      'disconnect',
    ).and.callThrough();

    fixture.destroy();

    expect(resizeDisconnect).toHaveBeenCalled();
    expect(mutationDisconnect).toHaveBeenCalled();
  });
});
