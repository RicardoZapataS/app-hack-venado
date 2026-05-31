# Componente de Mapa de Rutas - Angular 20

Componente completo para visualizar rutas optimizadas de visitas comerciales utilizando tecnologías gratuitas y open source.

## Tecnologías Utilizadas

- **Angular 20** - Framework frontend con standalone components
- **Angular Material** - Biblioteca de componentes UI
- **Leaflet** - Motor de mapas open source
- **OpenStreetMap** - Proveedor de mapas gratuito
- **OSRM** - Servicio de routing gratuito (Project OSRM)
- **TypeScript** - Tipado estricto
- **Signals** - Gestión de estado reactiva de Angular

## Instalación de Dependencias

```bash
npm install leaflet
npm install leaflet-routing-machine
npm install @types/leaflet
```

## Estructura de Archivos

```
src/app/
├── components/
│   └── route-map/
│       ├── route-map.component.ts
│       ├── route-map.component.html
│       └── route-map.component.scss
├── services/
│   └── route-map.interfaces.ts
└── pages/
    └── route/
        ├── route.ts
        ├── route.html
        └── route.scss
```

## Uso del Componente

### 1. Importar el componente

```typescript
import { RouteMapComponent } from '../../components/route-map/route-map.component';

@Component({
  selector: 'app-route',
  imports: [RouteMapComponent],
  // ...
})
```

### 2. Usar en el template

```html
<app-route-map
  [routeData]="optimizedRoute()"
  [isLoading]="isLoading()">
</app-route-map>
```

### 3. Estructura de Datos

```typescript
{
  optimization: {
    total_stops: number;
    total_distance_km: number;
    estimated_service_minutes: number;
    route: RouteStop[];
  };
  google_maps_data: {
    origin: {
      lat: number;
      lng: number;
    };
    waypoints: {
      lat: number;
      lng: number;
    }[];
  };
}
```

## Funcionalidades Implementadas

### ✅ Mapa Interactivo
- Mapa OpenStreetMap centrado automáticamente
- Zoom ajustado para visualizar toda la ruta
- Diseño responsive (escritorio y móvil)

### ✅ Marcadores Personalizados
- **Origen**: Marcador verde con icono home
- **Clientes**: Marcadores numerados según orden de visita
- **Popups**: Información detallada al hacer clic

### ✅ Ruta Optimizada
- Dibujo de ruta usando OSRM gratuito
- Línea azul mostrando el recorrido
- Cálculo automático de distancia
- Fallback a líneas rectas si OSRM falla

### ✅ Panel Lateral
- Total de visitas
- Distancia total en km
- Tiempo estimado formateado
- Lista ordenada de clientes

### ✅ Controles del Mapa
- **Centrar Ruta**: Ajusta zoom para mostrar toda la ruta
- **Pantalla Completa**: Modo fullscreen
- **Leyenda**: Mostrar/ocultar leyenda de marcadores

### ✅ Popup por Cliente
Al hacer clic en un marcador:
- Nombre del cliente
- Código
- Categoría
- Duración estimada
- Lista de tareas con tiempos

## Servicios

### RouteMapService

```typescript
// Obtener ruta desde OSRM
getRoute(coordinates: string): Observable<OSRMRouteResponse>

// Decodificar polyline de OSRM
decodePolyline(encoded: string): number[][]

// Calcular distancia entre coordenadas
calculateDistanceFromCoords(coords: number[][]): number
```

## Características Técnicas

- **Standalone Components**: Angular 20
- **Signals**: Gestión de estado reactiva
- **TypeScript Estricto**: Type safety completo
- **Responsive Design**: Mobile-first approach
- **Performance**: Lazy loading de dependencias
- **Accessibility**: WCAG AA compliance

## Personalización

### Colores de Marcadores

En `route-map.component.scss`:

```scss
.origin-marker {
  background: #4CAF50; // Verde
}

.customer-marker {
  background: #2196F3; // Azul
}
```

### Color de Ruta

En `route-map.component.ts`:

```typescript
L.polyline(decodedCoords, {
  color: '#2196F3', // Azul
  weight: 4,
  opacity: 0.8
})
```

### Configuración de OSRM

En `route-map.interfaces.ts`:

```typescript
private readonly osrmUrl = 'https://router.project-osrm.org/route/v1/driving';
```

## Ejemplo Completo

```typescript
@Component({
  selector: 'app-route',
  imports: [RouteMapComponent],
  template: `
    <app-route-map
      [routeData]="routeData"
      [isLoading]="isLoading">
    </app-route-map>
  `
})
export class RouteComponent {
  protected readonly routeData = signal<RouteMapData | null>(null);
  protected readonly isLoading = signal(false);

  async loadRoute() {
    this.isLoading.set(true);
    try {
      const data = await this.apiService.getOptimizedRoute().toPromise();
      this.routeData.set(data);
    } finally {
      this.isLoading.set(false);
    }
  }
}
```

## Troubleshooting

### Mapa no se renderiza
- Verificar que Leaflet CSS esté cargado
- Revisar que el contenedor tenga altura definida
- Verificar coordenadas válidas

### OSRM no responde
- Verificar conexión a internet
- Revisar formato de coordenadas
- Usar fallback implementado

### Marcadores no aparecen
- Verificar datos de entrada
- Revisar consola para errores
- Validar coordenadas

## Licencia

Este componente utiliza tecnologías open source gratuitas:
- Leaflet: BSD-2-Clause
- OpenStreetMap: ODbL
- OSRM: BSD-2-Clause

## Soporte

Para issues o preguntas, revisar:
- [Leaflet Documentation](https://leafletjs.com/)
- [OpenStreetMap](https://www.openstreetmap.org/)
- [OSRM API](http://project-osrm.org/docs/v5.24.0/api/)
