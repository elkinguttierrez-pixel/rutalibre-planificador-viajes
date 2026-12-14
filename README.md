# RutaLibre — Planificador de Viajes en Carro

Aplicación web interactiva para planificar viajes por carretera con múltiples paradas, rutas en OpenStreetMap/OSRM, tiempos de descanso, hora estimada de llegada y exportación directa a Google Maps, Waze y archivos GPX.

## Funcionalidades

- **Búsqueda y autocompletado de lugares** (Photon + Nominatim + coordenadas directas).
- **Mapa interactivo con Leaflet** con 4 estilos (OpenStreetMap, Relieve, Satélite y Modo noche), selección directa con clic y marcadores arrastrables.
- **Rutas en carro con OSRM**, rutas alternativas, desglose por tramos e indicaciones paso a paso en español.
- **Optimización automática de paradas intermedias** para viajes con 4 o más puntos.
- **Viajes guardados localmente**, enlaces compartibles por URL y descarga de tracks `.gpx`.

## Estructura del proyecto

```text
src/
├── components/     # MapView, StopInput, RouteDetails, SavedTripsPanel, WelcomeCard, ErrorBoundary
├── config/         # Constantes, endpoints configurables y capas de mapa
├── hooks/          # useTripPlanner, useToast
├── services/       # geocoding, routing, caché TTL y fetch con timeout
├── styles/         # CSS modular (tokens, map, planner, responsive)
└── utils/          # export (Google Maps/Waze/GPX/URL), format, storage
```

## Desarrollo local

```bash
npm install
npm run dev
```

## Compilación para producción

```bash
npm run typecheck
npm run build
npm run preview
```

## Despliegue en GitHub Pages

La aplicación se publica desde la rama `gh-pages` en:
https://elkinguttierrez-pixel.github.io/rutalibre-planificador-viajes/
