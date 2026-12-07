import { TestBed } from '@angular/core/testing';

import { AppComponent } from './app.component';

/**
 * Spec del raíz — ANG-003/ANG-004/ANG-023.
 *
 * El raíz compone el `<router-outlet>`, el overlay global `app-loading-overlay`
 * (ANG-023) y el host global `app-alert` (ANG-004), en ese orden. No debe
 * renderizar ninguna otra UI propia.
 */
describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the router outlet', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
  });

  it('should render the global loading overlay', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-loading-overlay')).toBeTruthy();
  });

  it('should render the global alert host', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-alert')).toBeTruthy();
  });

  it('should mount the loading overlay once between the outlet and the alert', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const tags = Array.from(compiled.children).map((element) =>
      element.tagName.toLowerCase(),
    );

    expect(tags).toEqual(['router-outlet', 'app-loading-overlay', 'app-alert']);
    expect(compiled.querySelectorAll('app-loading-overlay').length).toBe(1);
  });

  it('should render no content besides the outlet, overlay and alert host', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const rendered = Array.from(compiled.children).filter(
      (element) =>
        !['router-outlet', 'app-loading-overlay', 'app-alert'].includes(
          element.tagName.toLowerCase(),
        ),
    );
    expect(rendered.length).toBe(0);
  });
});
