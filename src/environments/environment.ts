// Entorno de producción (archivo base; se sustituye por environment.development.ts
// en la configuración `development` mediante `fileReplacements` de angular.json).
//
// NOTA (registro de lo no determinable): la URL real de la API en producción es
// NO DETERMINABLE en esta fase (no existe despliegue definido). Se usa el
// placeholder provisional '/api' y queda registrado para su definición futura.
export const environment: { apiUrl: string } = {
  apiUrl: '/api',
};
