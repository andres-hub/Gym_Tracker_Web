# Gym Tracker · v2

Versión rediseñada de la app de entrenamiento personal de Gym Tracker. Mantiene
toda la funcionalidad del proyecto original (autenticación, rutinas, biblioteca
de ejercicios, sesión de entrenamiento, historial y configuración) y renueva la
capa visual y de experiencia.

## Dirección de diseño

- **Atlética, precisa y premium.** Tinta profunda con halos de marca, superficies
  en gradiente y glass en las barras flotantes.
- **Azul eléctrico + cian** como acento de marca, con tema claro porcelana.
- **Barlow Condensed** para titulares y **Barlow** para lectura, autoalojadas en
  `src/assets/fonts/` (SIL Open Font License 1.1).
- Titulares en mayúsculas y etiquetas con tracking amplio como firma editorial.
- Tarjetas con borde hairline, radios amplios y elevación al interactuar.
- Movimiento contenido (140–320 ms) y respeto a `prefers-reduced-motion`.

Los tokens viven en `src/styles/_tokens.scss` y `src/styles/_themes.scss`; los
componentes consumen solo variables CSS del sistema.

## Stack

- Angular 17 (standalone, lazy loading por feature, Karma/Jasmine).
- SCSS con tokens y custom properties; sin librerías de UI externas.
- API real de Gym Tracker (`environment.development.ts` → `https://localhost:7203/api`).

## Scripts

```bash
npm install
npm start        # ng serve
npm run build    # build de producción
npm test         # 1176 pruebas unitarias
```

## Estructura relevante

```
src/styles/                 tokens, temas, reset y mixins
src/app/layouts/            auth-layout (split screen) y app-layout
src/app/features/           home, routines, exercises, workouts, profile, auth
src/app/shared/components/  card, button, input, modal, spinner, alert…
src/app/features/home/components/home-shell/  sidebar, topbar y bottom nav
```

## Estado

- Build de producción correcto (única advertencia de presupuesto preexistente en
  `home-shell.component.scss`).
- 1176/1176 pruebas unitarias en verde.
- Los datos y flujos se conservan sin cambios de contrato con el backend.
- ANG-037: la sesión muestra la animación del ejercicio activo dentro de cada
  slide, con fallback a la mascota, caché de `slug`, topbar contextual y
  `prefers-reduced-motion`.
- La sesión muestra el descanso configurado y, por serie, la referencia de la
  última sesión finalizada (`GET /api/exercises/latest-executions`). Si el peso
  **o las repeticiones** de esa serie superan a los de la rutina, se precargan
  en sus campos (sobrecarga progresiva); nunca se reducen valores ni se pisan
  series completadas.
- Si la última ejecución de un ejercicio tuvo **más series** que las definidas
  por la rutina, la sesión conserva esas series extra con sus kg y
  repeticiones. Si el usuario las elimina, no reaparecen al recargar.
- El modal de finalización ofrece **Cancelar**, **Finalizar** y **Descartar**.
  Descartar elimina el entrenamiento activo y todas sus series con
  `DELETE /api/workouts/{id}` (REQ-049); no queda una entrada vacía en el
  historial y la sesión local se libera tras el `200`.
- Al finalizar, la app abre `/workouts/{id}/summary`: un resumen con métricas,
  la mascota con **todos los músculos trabajados iluminados** y, al seleccionar
  un músculo, la tarjeta gira y muestra los ejercicios realizados para él
  (principal o secundario). La ruta es accesible directamente y sobrevive a una
  recarga; el detalle del historial también ofrece abrirla.
- La señal de fin de descanso es una **campana sintética de dos golpes**
  (estilo campana de boxeo), más audible que el beep anterior. Usa Web Audio y
  se desbloquea con el gesto del usuario; si el navegador bloquea el audio, la
  UI mantiene el aviso visual.
- El reordenamiento de ejercicios en táctil requiere **mantener pulsada** la
  tarjeta; deslizar antes de la pulsación larga no reordena y solo hace scroll.
  Con ratón el arrastre sigue siendo directo.
- El Home consume `GET /api/routines/next` (REQ-050): muestra la rutina
  recomendada para hoy en un **botón flotante** con su nombre y un play. Al
  pulsarlo crea el entrenamiento y abre la sesión. Si ya hay una sesión activa,
  el botón cambia a «Entrenamiento en curso» + «Continuar».
- El detalle de un entrenamiento incluye la animación del ejercicio activo en
  cada slide del carrusel (con la mascota como fallback), igual que durante la
  sesión. El resumen por músculo se abre desde su botón.
- El historial de entrenamientos se desplaza igual que el listado de rutinas:
  región con scroll propio en escritorio, scroll de documento en móvil y carga
  incremental de **30 entrenamientos** al acercarse al centinela. `page` en la
  URL representa la última página cargada y una entrada directa reconstruye las
  páginas 1..N.
- El detalle de entrenamiento sigue el mismo patrón: el nombre de la rutina, la
  fecha/estado/duración y el volver al historial viven en la topbar, y el
  contenido usa la misma columna de 46rem y la región desplazable que Rutinas y
  Entrenamientos.
