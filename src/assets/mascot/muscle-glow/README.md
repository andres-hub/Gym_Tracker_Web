# Capas de glow muscular

PNG transparentes alineados con las bases del mapa:

- **Frontal** (`1024×1536`): `abs`, `quads`, `biceps`, `forearms`, `calves`,
  `pectoral`, `shoulders`.
- **Trasera** (`768×1152`, carpeta `back/`): `back`, `glutes`, `hamstrings`,
  `triceps`, `calves`, `rear-delts`, `forearms`.

El mapa oculta la elipse difuminada cuando existe una capa detallada. `abs`
está preparada, pero `ListMuscles` no devuelve un slug `abs` todavía.

Las capas sin highlight propio usan el tinte o la textura AI más adecuada:
`pectoral` y `back` van con tinte suave; `glutes` con textura de bíceps; el
resto adapta quads/bíceps/antebrazo/pantorrilla a su silueta.
