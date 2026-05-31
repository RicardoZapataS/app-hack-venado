import { Component, inject, input, signal, computed, AfterViewInit, DestroyRef, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatButtonModule } from '@angular/material/button';
import { RouteMapData, RouteMapService } from '../../services/route-map.interfaces';
import { ApiService } from '../../services/api.service';
import { CompanyTasksResponse, CompanyTask } from '../../interfaces/company-tasks.interface';

// Task execution interface for tracking task progress with evidence
interface TaskExecution {
  task_id: string;
  started: boolean;
  completed: boolean;
  started_at?: string;
  completed_at?: string;
  start_photo_url?: string;
  end_photo_url?: string;
  observations?: string;
}

// Declare global L variable for TypeScript
declare let L: any;

@Component({
  selector: 'app-route-map',
  imports: [
    CommonModule,
    MatCardModule,
    MatToolbarModule,
    MatListModule,
    MatIconModule,
    MatChipsModule,
    MatProgressSpinnerModule,
    MatButtonModule
  ],
  templateUrl: './route-map.component.html',
  styleUrl: './route-map.component.scss'
})
export class RouteMapComponent implements AfterViewInit, OnInit {
  private readonly routeMapService = inject(RouteMapService);
  private readonly apiService = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  // Route flow state signals
  private readonly activePointIndex = signal(0);
  private readonly completedPoints = signal<Set<number>>(new Set<number>());
  private readonly pointTasksExecution = signal<Map<number, Map<string, TaskExecution>>>(new Map<number, Map<string, TaskExecution>>());
  private readonly routeSegments = signal<any[]>([]);

  // Computed signals
  private readonly isPointEnabled = (index: number) => computed(() => index === this.activePointIndex());
  private readonly isPointCompleted = (index: number) => computed(() => this.completedPoints().has(index));
  private readonly areAllTasksCompleted = (pointIndex: number) => computed(() => {
    const pointExecution = this.pointTasksExecution().get(pointIndex);
    if (!pointExecution) return false;
    
    const tasks = pointExecution.values();
    const totalTasks = Array.from(tasks).length;
    let allCompleted = true;
    let taskIndex = 0;
    for (const task of tasks) {
      const isLastTask = taskIndex === totalTasks - 1;
      if (!this.isTaskFullyCompleted(task, isLastTask)) {
        allCompleted = false;
        break;
      }
      taskIndex++;
    }
    return allCompleted;
  });

  readonly routeData = input<RouteMapData | null>(null);
  readonly isLoading = input<boolean>(false);

  private map: any = null;
  private routeControl: any = null;
  private markers: any[] = [];
  private routeLine: any = null;
  private routeSegmentsPolylines: any[] = []; // Store individual segment polylines
  private lastRouteDataHash: string = '';
  private forceRedraw = false;

  protected readonly isMapReady = signal(false);
  protected readonly isFullscreen = signal(false);
  protected readonly showLegend = signal(true);

  protected readonly optimizationData = computed(() => this.routeData()?.optimization);
  protected readonly googleMapsData = computed(() => this.routeData()?.google_maps_data);
  protected readonly routeStops = computed(() => this.routeData()?.optimization.route || []);
  protected readonly totalStops = computed(() => this.optimizationData()?.total_stops || 0);
  protected readonly totalDistance = computed(() => this.optimizationData()?.total_distance_km || 0);
  protected readonly estimatedTime = computed(() => this.optimizationData()?.estimated_service_minutes || 0);

  constructor() {
    // Periodically check for route data updates
    const checkInterval = setInterval(() => {
      this.checkForRouteData();
    }, 500);

    this.destroyRef.onDestroy(() => {
      clearInterval(checkInterval);
    });
  }

  private checkForRouteData(): void {
    const data = this.routeData();
    const ready = this.isMapReady();

    if (data && ready) {
      console.log('Route data available, updating map');
      setTimeout(() => {
        this.updateMap();
      }, 200);
    }
  }

  ngOnInit(): void {
    // Load Leaflet CSS and JS dynamically from CDN
    this.loadLeafletCSS();
    this.loadLeafletJS();
  }

  private loadLeafletJS(): void {
    if (typeof window === 'undefined' || typeof L !== 'undefined') return;

    // Load Leaflet JS from CDN
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => {
      console.log('Leaflet loaded successfully');
      L = (window as any).L;
    };
    script.onerror = () => {
      console.error('Failed to load Leaflet');
    };
    document.head.appendChild(script);
  }

  ngAfterViewInit(): void {
    // Wait for Leaflet to load before initializing map
    if (typeof L !== 'undefined') {
      this.initializeMap();
    } else {
      // Poll for Leaflet to be loaded from CDN
      const checkInterval = setInterval(() => {
        if (typeof L !== 'undefined') {
          clearInterval(checkInterval);
          this.initializeMap();
        }
      }, 100);

      // Timeout after 5 seconds
      setTimeout(() => {
        clearInterval(checkInterval);
        if (typeof L === 'undefined') {
          console.error('Leaflet failed to load from CDN');
        }
      }, 5000);
    }
  }

  private loadLeafletCSS(): void {
    if (typeof document === 'undefined') return;

    // Load Leaflet CSS
    const existingLink = document.querySelector('link[href*="leaflet.css"]');
    if (!existingLink) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    // Load Leaflet Routing Machine CSS
    const existingRoutingLink = document.querySelector('link[href*="leaflet-routing-machine.css"]');
    if (!existingRoutingLink) {
      const routingLink = document.createElement('link');
      routingLink.rel = 'stylesheet';
      routingLink.href = 'https://unpkg.com/leaflet-routing-machine@3.2.12/dist/leaflet-routing-machine.css';
      document.head.appendChild(routingLink);
    }
  }

  private initializeMap(): void {
    if (typeof window === 'undefined' || typeof L === 'undefined') return;

    const defaultLat = -16.5;
    const defaultLng = -68.12;

    this.map = L.map('route-map').setView([defaultLat, defaultLng], 13);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(this.map);

    this.isMapReady.set(true);

    // Force initial redraw when map is ready
    this.forceRedraw = true;

    // Watch for route data changes
    this.destroyRef.onDestroy(() => {
      this.cleanup();
    });
  }

  private cleanup(): void {
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
    if (this.routeControl) {
      this.map?.removeControl(this.routeControl as any);
      this.routeControl = null;
    }
    this.markers.forEach(marker => marker.remove());
    this.markers = [];
    if (this.routeLine) {
      this.routeLine.remove();
      this.routeLine = null;
    }
  }

  private updateMap(): void {
    if (!this.map || !this.routeData()) {
      return;
    }

    const data = this.routeData()!;

    // Calculate hash of route data to avoid redundant redraws
    const currentHash = this.calculateRouteDataHash(data);
    if (currentHash === this.lastRouteDataHash && !this.forceRedraw) {
      return;
    }

    this.lastRouteDataHash = currentHash;
    this.forceRedraw = false;
    this.clearMap();

    const waypoints = data.google_maps_data.waypoints;

    if (!waypoints || waypoints.length === 0) {
      return;
    }

    // Use first waypoint as origin (not user's current location)
    const origin = waypoints[0];
    const remainingWaypoints = waypoints.slice(1);

    // Validate coordinates are within Bolivia bounds
    this.validateCoordinates(origin, waypoints);

    // Add origin marker (first waypoint)
    this.addOriginMarker(origin.lat, origin.lng);

    // Add customer markers
    data.optimization.route.forEach((stop, index) => {
      this.addCustomerMarker(stop, index + 1);
    });

    // Draw route using OSRM starting from first waypoint
    this.drawRoute(origin, remainingWaypoints);

    // Fit bounds to show entire route including markers and route
    this.fitBounds();

  }

  private validateCoordinates(origin: any, waypoints: any[]): void {
    // Bolivia bounds approximately: lat -22.9 to -9.7, lng -69.6 to -57.5
    const boliviaBounds = {
      minLat: -22.9,
      maxLat: -9.7,
      minLng: -69.6,
      maxLng: -57.5
    };

    if (origin.lat < boliviaBounds.minLat || origin.lat > boliviaBounds.maxLat ||
        origin.lng < boliviaBounds.minLng || origin.lng > boliviaBounds.maxLng) {
      console.error('Origin coordinates outside Bolivia bounds:', origin);
    }

    waypoints.forEach((wp, i) => {
      if (wp.lat < boliviaBounds.minLat || wp.lat > boliviaBounds.maxLat ||
          wp.lng < boliviaBounds.minLng || wp.lng > boliviaBounds.maxLng) {
        console.error(`Waypoint ${i} coordinates outside Bolivia bounds:`, wp);
      }
    });
  }

  private calculateRouteDataHash(data: RouteMapData): string {
    const waypoints = data.google_maps_data.waypoints;

    // Use first waypoint as origin for hash calculation (matches actual drawing logic)
    const origin = waypoints.length > 0 ? waypoints[0] : data.google_maps_data.origin;

    const key = `${origin.lat},${origin.lng}|${waypoints.map(wp => `${wp.lat},${wp.lng}`).join('|')}`;
    return key;
  }

  private clearMap(): void {
    this.markers.forEach((marker: any) => marker.remove());
    this.markers = [];

    if (this.routeControl) {
      this.map?.removeControl(this.routeControl as any);
      this.routeControl = null;
    }

    if (this.routeLine) {
      (this.routeLine as any).remove();
      this.routeLine = null;
    }

    // Clear individual route segment polylines
    this.routeSegmentsPolylines.forEach((polyline: any) => polyline.remove());
    this.routeSegmentsPolylines = [];
  }

  private addOriginMarker(lat: number, lng: number): void {
    if (!this.map || typeof L === 'undefined') return;

    try {
      const originIcon = L.divIcon({
        className: 'custom-marker origin-marker',
        html: `<div class="marker-icon origin-icon" style="background-color: #4CAF50; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-size: 16px; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">🏠</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      } as any);

      const marker = L.marker([lat, lng], { icon: originIcon } as any)
        .addTo(this.map!)
        .bindPopup('<strong>Inicio de ruta</strong>');

      this.markers.push(marker);
    } catch (error) {
      console.error('Error adding origin marker:', error);
    }
  }

  private addCustomerMarker(stop: any, order: number): void {
    if (!this.map || typeof L === 'undefined') return;

    try {
      const customerIcon = L.divIcon({
        className: 'custom-marker customer-marker',
        html: `<div class="marker-icon customer-icon" style="background-color: #2196F3; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">${order}</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      } as any);

      const popupContent = this.createPopupContent(stop);

      const marker = L.marker([stop.latitude, stop.longitude], { icon: customerIcon } as any)
        .addTo(this.map!)
        .bindPopup(popupContent);

      // Add click event to fetch tasks and update popup
      marker.on('click', () => {
        const pointIndex = order - 1;
        const isEnabled = pointIndex === this.activePointIndex();

        // Only allow click if point is enabled (current active point)
        if (!isEnabled) {
          console.log('Point is locked, cannot interact');
          return;
        }

        if (stop.customer_id) {
          this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
        } else {
          console.error('No customer_id found in stop data');
        }
      });

      this.markers.push(marker);
    } catch (error) {
      console.error('Error adding customer marker:', error);
    }
  }

  private fetchTasksAndUpdatePopup(marker: any, customerId: string, stop: any, pointIndex: number): void {
    this.apiService.getCompanyTasks(customerId).subscribe({
      next: (response: CompanyTasksResponse) => {
        const updatedPopupContent = this.createPopupContentWithTasks(stop, response, pointIndex);
        marker.setPopupContent(updatedPopupContent);
        marker.openPopup();
        this.attachPopupEventListeners(marker, pointIndex, response);
      },
      error: (error: any) => {
        console.error('Error fetching tasks:', error);
      }
    });
  }

  private createPopupContentWithTasks(stop: any, tasksResponse: CompanyTasksResponse, pointIndex: number): string {
    const isCurrentPoint = pointIndex === this.activePointIndex();
    const isCompleted = this.completedPoints().has(pointIndex);
    const pointExecution = this.pointTasksExecution().get(pointIndex) || new Map<string, TaskExecution>();
    const allTasksCompleted = this.areAllTasksCompleted(pointIndex)();
    const totalTasks = tasksResponse.tasks.length;

    const tasksList = tasksResponse.tasks.map((task: CompanyTask, index: number) => {
      const taskExecution = pointExecution.get(task.id);
      const isTaskStarted = taskExecution?.started || false;
      const isLastTask = index === totalTasks - 1;
      const isTaskCompleted = taskExecution ? this.isTaskFullyCompleted(taskExecution, isLastTask) : false;
      const hasStartPhoto = !!taskExecution?.start_photo_url;
      const hasEndPhoto = !!taskExecution?.end_photo_url;
      const hasObservations = !!taskExecution?.observations;

      return `
      <li style="margin-bottom: 16px; padding: 12px; border: 1px solid #e0e0e0; border-radius: 8px; background: #fafafa;">
        <div style="font-weight: 600; margin-bottom: 8px; color: #333;">
          ${task.task_description} (${task.estimated_time_mins} min)
          ${isTaskCompleted ? '<span style="background: #4CAF50; color: white; padding: 2px 6px; border-radius: 4px; font-size: 10px; margin-left: 8px;">Completado</span>' : ''}
        </div>
        
        ${!isLastTask ? `
          ${!isTaskStarted && !isCompleted && isCurrentPoint ? `
            <button id="start-task-btn-${task.id}" 
                    data-task-id="${task.id}" 
                    data-point-index="${pointIndex}"
                    style="background: #2196F3; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-bottom: 8px;">
              Iniciar Tarea
            </button>
          ` : ''}

          ${isTaskStarted && !isTaskCompleted && isCurrentPoint ? `
            <div style="margin-bottom: 8px;">
              ${hasStartPhoto ? '<span style="color: #4CAF50; font-size: 11px;">✓ Foto de inicio capturada</span>' : ''}
              <input type="file" id="start-photo-input-${task.id}" 
                     data-task-id="${task.id}" 
                     data-point-index="${pointIndex}"
                     accept="image/*" 
                     capture="environment"
                     style="display: none;">
              ${!hasStartPhoto ? `
                <button id="capture-start-photo-btn-${task.id}" 
                        data-task-id="${task.id}" 
                        data-point-index="${pointIndex}"
                        style="background: #FF9800; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-right: 4px;">
                  Capturar Foto Inicio
                </button>
              ` : ''}
            </div>
            
            ${hasStartPhoto ? `
              <div style="margin-bottom: 8px;">
                <input type="file" id="end-photo-input-${task.id}" 
                       data-task-id="${task.id}" 
                       data-point-index="${pointIndex}"
                       accept="image/*" 
                       capture="environment"
                       style="display: none;">
                ${!hasEndPhoto ? `
                  <button id="capture-end-photo-btn-${task.id}" 
                          data-task-id="${task.id}" 
                          data-point-index="${pointIndex}"
                          style="background: #FF9800; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-right: 4px;">
                    Capturar Foto Final
                  </button>
                ` : '<span style="color: #4CAF50; font-size: 11px;">✓ Foto final capturada</span>'}
              </div>
            ` : ''}

            ${hasStartPhoto && hasEndPhoto ? `
              <div style="margin-bottom: 8px;">
                <button id="finish-task-btn-${task.id}" 
                        data-task-id="${task.id}" 
                        data-point-index="${pointIndex}"
                        style="background: #4CAF50; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px;">
                  Finalizar Tarea
                </button>
              </div>
            ` : ''}
          ` : ''}

          ${isTaskCompleted && taskExecution ? `
            <div style="font-size: 11px; color: #666;">
              <div>Inicio: ${taskExecution.started_at}</div>
              <div>Fin: ${taskExecution.completed_at}</div>
            </div>
          ` : ''}
        ` : `
          ${!isTaskStarted && !isCompleted && isCurrentPoint ? `
            <button id="start-task-btn-${task.id}" 
                    data-task-id="${task.id}" 
                    data-point-index="${pointIndex}"
                    style="background: #2196F3; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-bottom: 8px;">
              Iniciar Tarea
            </button>
          ` : ''}

          ${isTaskStarted && !isTaskCompleted && isCurrentPoint ? `
            <div style="margin-bottom: 8px;">
              <textarea id="observations-input-${task.id}" 
                        data-task-id="${task.id}" 
                        data-point-index="${pointIndex}"
                        placeholder="Observaciones obligatorias..."
                        rows="2"
                        style="width: 100%; padding: 6px; border: 1px solid #ccc; border-radius: 4px; font-size: 12px; resize: vertical;"
                        ${hasObservations ? '' : 'required'}>${hasObservations ? taskExecution.observations : ''}</textarea>
              ${!hasObservations ? `
                <button id="save-observations-btn-${task.id}" 
                        data-task-id="${task.id}" 
                        data-point-index="${pointIndex}"
                        style="background: #4CAF50; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-top: 4px;">
                  Guardar Observaciones
                </button>
              ` : '<span style="color: #4CAF50; font-size: 11px;">✓ Observaciones guardadas</span>'}
            </div>
          ` : ''}

          ${isTaskCompleted && taskExecution ? `
            <div style="font-size: 11px; color: #666;">
              <div>Inicio: ${taskExecution.started_at}</div>
              <div>Fin: ${taskExecution.completed_at}</div>
              <div>Observaciones: ${taskExecution.observations}</div>
            </div>
          ` : ''}
        `}
      </li>
    `;
    }).join('');

    const nextPointButton = isCurrentPoint && !isCompleted && allTasksCompleted ? `
      <button id="next-point-btn" 
              data-point-index="${pointIndex}"
              style="background: #4CAF50; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; font-size: 14px; font-weight: 600; width: 100%; margin-top: 10px;">
        Siguiente Punto
      </button>
    ` : '';

    const statusBadge = isCompleted 
      ? '<span style="background: #4CAF50; color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">Completado</span>'
      : isCurrentPoint 
        ? '<span style="background: #2196F3; color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">En curso</span>'
        : '<span style="background: #9E9E9E; color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">Bloqueado</span>';

    return `
      <div class="popup-content" style="max-width: 82ch; max-height: 500px; overflow-y: auto;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <h3 style="margin: 0;">${stop.customer_name}</h3>
          ${statusBadge}
        </div>
        <p><strong>Código:</strong> ${stop.code}</p>
        <p><strong>Categoría:</strong> ${stop.category_display_name}</p>
        <p><strong>Duración estimada:</strong> ${stop.visit_duration_minutes} min</p>
        <p><strong>Total de tareas:</strong> ${tasksResponse.total_tasks}</p>
        <p><strong>Tiempo estimado total:</strong> ${tasksResponse.total_estimated_time_mins} min</p>
        <p><strong>Progreso:</strong> ${pointExecution.size}/${tasksResponse.tasks.length} tareas iniciadas</p>
        <h4>Tareas:</h4>
        <ul style="list-style: none; padding: 0;">${tasksList}</ul>
        
        ${allTasksCompleted ? `
          <div style="margin-top: 20px; padding: 16px; background: #f5f5f5; border-radius: 8px; border: 2px solid #4CAF50;">
            <h4 style="margin: 0 0 10px 0; color: #4CAF50; text-align: center;">DEMO IA KRIS / GRUPO VENADO</h4>
            <p style="font-size: 11px; color: #666; text-align: center; margin: 0 0 15px 0;">Simulacion visual para hackaton. No usa un modelo entrenado real.</p>
            
            <h5 style="margin: 15px 0 10px 0; color: #333;">SIMULACION DE VALIDACION IA - PARETO - KRIS / GRUPO VENADO</h5>
            
            <div style="display: flex; gap: 10px; margin-bottom: 15px;">
              <div style="flex: 1;">
                <h6 style="margin: 0 0 8px 0; font-size: 12px; color: #666;">IMAGEN ANTES</h6>
                <img src="/assets/ia_result.jpeg" alt="Imagen antes" style="width: 100%; border-radius: 4px; margin-bottom: 8px;">
                <div style="font-size: 11px; color: #333;">
                  <div><strong>Producto KRIS detectado:</strong> Si</div>
                  <div><strong>Score KRIS:</strong> 58</div>
                  <div><strong>Valla POP detectada:</strong> No</div>
                  <div><strong>Score POP:</strong> 0</div>
                  <div><strong>Ordenamiento:</strong> MEDIO</div>
                  <div><strong>Score orden:</strong> 42</div>
                  <div><strong>Reposicion necesaria:</strong> Si</div>
                  <div><strong>Cumplimiento:</strong> 42%</div>
                  <div><strong>Tiempo estimado:</strong> 18 min</div>
                  <div style="margin-top: 8px; color: #666;"><strong>Observacion:</strong> Se detectan productos KRIS, pero la gondola presenta espacios vacios, bajo ordenamiento y ausencia de material POP.</div>
                </div>
              </div>
              
              <div style="flex: 1;">
                <h6 style="margin: 0 0 8px 0; font-size: 12px; color: #666;">IMAGEN DESPUES</h6>
                <img src="/assets/ia_result2.jpeg" alt="Imagen después" style="width: 100%; border-radius: 4px; margin-bottom: 8px;">
                <div style="font-size: 11px; color: #333;">
                  <div><strong>Producto KRIS detectado:</strong> Si</div>
                  <div><strong>Score KRIS:</strong> 88</div>
                  <div><strong>Valla POP detectada:</strong> Si</div>
                  <div><strong>Score POP:</strong> 89</div>
                  <div><strong>Ordenamiento:</strong> ALTO</div>
                  <div><strong>Score orden:</strong> 83</div>
                  <div><strong>Reposicion necesaria:</strong> No</div>
                  <div><strong>Cumplimiento:</strong> 91%</div>
                  <div><strong>Tiempo estimado:</strong> 5 min</div>
                  <div style="margin-top: 8px; color: #666;"><strong>Observacion:</strong> Se detecta reposicion de productos KRIS, material POP visible y mejor ordenamiento de gondola.</div>
                </div>
              </div>
            </div>
            
            <h5 style="margin: 15px 0 10px 0; font-size: 12px; color: #333;">COMPARACION</h5>
            <div style="font-size: 11px; color: #333; background: white; padding: 10px; border-radius: 4px; margin-bottom: 15px;">
              <div><strong>Tiempo estimado antes:</strong> 30 min</div>
              <div><strong>Tiempo real:</strong> 25 min</div>
              <div><strong>Mejora de cumplimiento:</strong> +49 puntos</div>
              <div><strong>Mejora porcentual:</strong> +16.7% (30/25)</div>
              <div><strong>Mejora de ordenamiento:</strong> +41 puntos</div>
              <div><strong>POP agregado:</strong> Si</div>
              <div><strong>Reposicion completada:</strong> Si</div>
              <div><strong>Validaciones cumplidas:</strong> 3/3</div>
            </div>
            
            <h5 style="margin: 15px 0 10px 0; font-size: 12px; color: #333;">RESULTADO GENERAL</h5>
            <div style="background: #4CAF50; color: white; padding: 10px; border-radius: 4px;">
              <div><strong>Estado:</strong> APROBADO</div>
              <div style="margin-top: 5px;"><strong>Conclusion:</strong> La evidencia visual simulada muestra mejora en presencia de producto, ordenamiento y material POP.</div>
            </div>
          </div>
        ` : ''}
        
        ${nextPointButton}
      </div>
    `;
  }

  private attachPopupEventListeners(marker: any, pointIndex: number, tasksResponse: CompanyTasksResponse): void {
    const popupElement = marker.getPopup().getElement();
    if (!popupElement) return;

    const totalTasks = tasksResponse.tasks.length;

    // Attach "Start Task" button listeners
    tasksResponse.tasks.forEach((task: CompanyTask, index: number) => {
      const isLastTask = index === totalTasks - 1;
      const startTaskBtn = popupElement.querySelector(`#start-task-btn-${task.id}`) as HTMLButtonElement;
      if (startTaskBtn) {
        startTaskBtn.addEventListener('click', () => {
          this.startTask(pointIndex, task.id, marker);
        });
      }

      // For regular tasks (not last): attach photo capture listeners
      if (!isLastTask) {
        const captureStartPhotoBtn = popupElement.querySelector(`#capture-start-photo-btn-${task.id}`) as HTMLButtonElement;
        const startPhotoInput = popupElement.querySelector(`#start-photo-input-${task.id}`) as HTMLInputElement;
        if (captureStartPhotoBtn && startPhotoInput) {
          captureStartPhotoBtn.addEventListener('click', () => {
            startPhotoInput.click();
          });
          startPhotoInput.addEventListener('change', (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file) {
              this.captureStartPhoto(pointIndex, task.id, file, marker);
            }
          });
        }

        const captureEndPhotoBtn = popupElement.querySelector(`#capture-end-photo-btn-${task.id}`) as HTMLButtonElement;
        const endPhotoInput = popupElement.querySelector(`#end-photo-input-${task.id}`) as HTMLInputElement;
        if (captureEndPhotoBtn && endPhotoInput) {
          captureEndPhotoBtn.addEventListener('click', () => {
            endPhotoInput.click();
          });
          endPhotoInput.addEventListener('change', (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file) {
              this.captureEndPhoto(pointIndex, task.id, file, marker);
            }
          });
        }

        const finishTaskBtn = popupElement.querySelector(`#finish-task-btn-${task.id}`) as HTMLButtonElement;
        if (finishTaskBtn) {
          finishTaskBtn.addEventListener('click', () => {
            this.finishTask(pointIndex, task.id, marker);
          });
        }
      } else {
        // For last task: attach observations listener
        const saveObservationsBtn = popupElement.querySelector(`#save-observations-btn-${task.id}`) as HTMLButtonElement;
        const observationsInput = popupElement.querySelector(`#observations-input-${task.id}`) as HTMLTextAreaElement;
        if (saveObservationsBtn && observationsInput) {
          saveObservationsBtn.addEventListener('click', () => {
            const observations = observationsInput.value.trim();
            if (observations) {
              this.saveObservations(pointIndex, task.id, observations, marker);
            }
          });
        }
      }
    });

    // Attach "Siguiente Punto" button listener
    const nextPointBtn = popupElement.querySelector('#next-point-btn') as HTMLButtonElement;
    if (nextPointBtn) {
      nextPointBtn.addEventListener('click', () => {
        this.advanceToNextPoint(pointIndex, marker);
      });
    }
  }

  // Task execution flow methods
  private startTask(pointIndex: number, taskId: string, marker: any): void {
    const currentExecution = new Map(this.pointTasksExecution());
    const pointTasks = currentExecution.get(pointIndex) || new Map<string, TaskExecution>();

    const taskExecution: TaskExecution = {
      task_id: taskId,
      started: true,
      completed: false,
      started_at: new Date().toISOString()
    };

    pointTasks.set(taskId, taskExecution);
    currentExecution.set(pointIndex, pointTasks);
    this.pointTasksExecution.set(currentExecution);

    // Refresh popup to show updated state
    const stop = this.routeStops()[pointIndex];
    if (stop && stop.customer_id) {
      this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
    }
  }

  private captureStartPhoto(pointIndex: number, taskId: string, file: File, marker: any): void {
    const reader = new FileReader();
    reader.onload = (e) => {
      const photoUrl = e.target?.result as string;

      const currentExecution = new Map(this.pointTasksExecution());
      const pointTasks = currentExecution.get(pointIndex);
      if (pointTasks) {
        const taskExecution = pointTasks.get(taskId);
        if (taskExecution) {
          taskExecution.start_photo_url = photoUrl;
          currentExecution.set(pointIndex, pointTasks);
          this.pointTasksExecution.set(currentExecution);

          // Refresh popup to show updated state
          const stop = this.routeStops()[pointIndex];
          if (stop && stop.customer_id) {
            this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
          }
        }
      }
    };
    reader.readAsDataURL(file);
  }

  private captureEndPhoto(pointIndex: number, taskId: string, file: File, marker: any): void {
    const reader = new FileReader();
    reader.onload = (e) => {
      const photoUrl = e.target?.result as string;

      const currentExecution = new Map(this.pointTasksExecution());
      const pointTasks = currentExecution.get(pointIndex);
      if (pointTasks) {
        const taskExecution = pointTasks.get(taskId);
        if (taskExecution) {
          taskExecution.end_photo_url = photoUrl;
          currentExecution.set(pointIndex, pointTasks);
          this.pointTasksExecution.set(currentExecution);

          // Refresh popup to show updated state
          const stop = this.routeStops()[pointIndex];
          if (stop && stop.customer_id) {
            this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
          }
        }
      }
    };
    reader.readAsDataURL(file);
  }

  private saveObservations(pointIndex: number, taskId: string, observations: string, marker: any): void {
    const currentExecution = new Map(this.pointTasksExecution());
    const pointTasks = currentExecution.get(pointIndex);
    if (pointTasks) {
      const taskExecution = pointTasks.get(taskId);
      if (taskExecution) {
        taskExecution.observations = observations;
        taskExecution.completed = true;
        taskExecution.completed_at = new Date().toISOString();
        currentExecution.set(pointIndex, pointTasks);
        this.pointTasksExecution.set(currentExecution);

        // Refresh popup to show updated state
        const stop = this.routeStops()[pointIndex];
        if (stop && stop.customer_id) {
          this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
        }
      }
    }
  }

  private finishTask(pointIndex: number, taskId: string, marker: any): void {
    const currentExecution = new Map(this.pointTasksExecution());
    const pointTasks = currentExecution.get(pointIndex);
    if (pointTasks) {
      const taskExecution = pointTasks.get(taskId);
      if (taskExecution) {
        taskExecution.completed = true;
        taskExecution.completed_at = new Date().toISOString();
        currentExecution.set(pointIndex, pointTasks);
        this.pointTasksExecution.set(currentExecution);

        // Refresh popup to show updated state
        const stop = this.routeStops()[pointIndex];
        if (stop && stop.customer_id) {
          this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, pointIndex);
        }
      }
    }
  }

  private advanceToNextPoint(currentPointIndex: number, marker: any): void {
    // Mark current point as completed
    const currentCompleted = new Set(this.completedPoints());
    currentCompleted.add(currentPointIndex);
    this.completedPoints.set(currentCompleted);

    // Move to next point
    const nextPointIndex = currentPointIndex + 1;
    this.activePointIndex.set(nextPointIndex);

    // Update route segment color to gray
    // Segment index corresponds to the completed point index
    this.updateRouteSegmentColor(currentPointIndex);

    // Refresh popup to show new state
    const stop = this.routeStops()[currentPointIndex];
    if (stop && stop.customer_id) {
      this.fetchTasksAndUpdatePopup(marker, stop.customer_id, stop, currentPointIndex);
    }

    console.log(`Advanced from point ${currentPointIndex} to ${nextPointIndex}`);
  }

  private updateRouteSegmentColor(segmentIndex: number): void {
    // Update the route segment at the given index to gray
    // Segment index corresponds to: segment 0 = point 1 → point 2, segment 1 = point 2 → point 3, etc.
    console.log(`Updating route segment ${segmentIndex} color to gray`);

    if (segmentIndex < this.routeSegmentsPolylines.length) {
      const segmentPolyline = this.routeSegmentsPolylines[segmentIndex];
      if (segmentPolyline) {
        segmentPolyline.setStyle({
          color: '#9E9E9E', // Gray color for completed segments
          weight: 4,
          opacity: 0.7
        });
        console.log(`Segment ${segmentIndex} color updated to gray`);
      }
    }
  }

  private createPopupContent(stop: any): string {
    const tasksList = stop.tasks && stop.tasks.length > 0
      ? stop.tasks.map((task: any) =>
          `<li>${task.task_description} (${task.estimated_time_mins} min)</li>`
        ).join('')
      : '<li>No hay tareas asignadas</li>';

    return `
      <div class="popup-content">
        <h3>${stop.customer_name}</h3>
        <p><strong>Código:</strong> ${stop.code}</p>
        <p><strong>Categoría:</strong> ${stop.category_display_name}</p>
        <p><strong>Duración estimada:</strong> ${stop.visit_duration_minutes} min</p>
        <h4>Tareas:</h4>
        <ul>${tasksList}</ul>
      </div>
    `;
  }

  // Task execution validation methods
  private isTaskFullyCompleted(taskExecution: TaskExecution, isLastTask: boolean): boolean {
    if (isLastTask) {
      // Last task only requires: started, completed, started_at, completed_at, observations
      return !!(
        taskExecution.started &&
        taskExecution.completed &&
        taskExecution.started_at &&
        taskExecution.completed_at &&
        taskExecution.observations
      );
    } else {
      // Regular tasks require: started, completed, started_at, completed_at, start_photo_url, end_photo_url
      return !!(
        taskExecution.started &&
        taskExecution.completed &&
        taskExecution.started_at &&
        taskExecution.completed_at &&
        taskExecution.start_photo_url &&
        taskExecution.end_photo_url
      );
    }
  }

  private async drawRoute(origin: any, waypoints: any[]): Promise<void> {
    if (!this.map || typeof L === 'undefined') return;

    // Remove duplicate waypoints
    const uniqueWaypoints = this.removeDuplicateWaypoints(waypoints);

    // Draw individual route segments using OSRM legs
    await this.drawRouteSegments(origin, uniqueWaypoints);

    // Add direction arrows at waypoints to show order
    // Calculate total coords from all segments for arrow placement
    const allCoords: number[][] = [];
    this.routeSegmentsPolylines.forEach(polyline => {
      const latlngs = polyline.getLatLngs();
      latlngs.forEach((latlng: any) => {
        allCoords.push([latlng.lat, latlng.lng]);
      });
    });

    if (allCoords.length > 0) {
      this.addDirectionArrowsAtWaypoints(allCoords, waypoints.length);
    }
  }

  private async drawRouteSegments(origin: any, waypoints: any[]): Promise<void> {
    // Create all points including origin
    const allPoints = [origin, ...waypoints];

    // For each segment between consecutive points, make an individual OSRM request
    for (let i = 0; i < allPoints.length - 1; i++) {
      const from = allPoints[i];
      const to = allPoints[i + 1];

      const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=polyline`;

      try {
        const response = await this.routeMapService.getRoute(coords).toPromise();

        if (response && response.routes && response.routes.length > 0) {
          const route = response.routes[0];
          const decodedCoords = this.routeMapService.decodePolyline(route.geometry);

          // Create polyline for this segment
          const segmentPolyline = L.polyline(decodedCoords, {
            color: '#1976D2',
            weight: 4,
            opacity: 1,
            smoothFactor: 1
          } as any).addTo(this.map!);

          segmentPolyline.bringToFront();
          this.routeSegmentsPolylines.push(segmentPolyline);

          console.log(`Segment ${i} (${i + 1} → ${i + 2}) drawn with ${decodedCoords.length} coords`);
        }
      } catch (error) {
        console.error(`Error drawing segment ${i}:`, error);

        // Fallback: draw straight line for this segment
        const straightLineCoords = [
          [from.lat, from.lng],
          [to.lat, to.lng]
        ];

        const segmentPolyline = L.polyline(straightLineCoords as [number, number][], {
          color: '#1976D2',
          weight: 4,
          opacity: 1
        } as any).addTo(this.map!);

        segmentPolyline.bringToFront();
        this.routeSegmentsPolylines.push(segmentPolyline);
      }
    }

    console.log(`Total segments drawn: ${this.routeSegmentsPolylines.length}`);
  }

  private addDirectionArrowsAtWaypoints(coords: number[][], waypointCount: number): void {
    if (!this.map || typeof L === 'undefined' || coords.length < 2) return;

    // Add arrows at regular intervals to show direction
    const arrowInterval = Math.max(1, Math.floor(coords.length / (waypointCount + 1)));

    for (let i = arrowInterval; i < coords.length; i += arrowInterval) {
      const point = coords[i];
      if (i > 0) {
        const prevPoint = coords[i - 1];
        const angle = Math.atan2(point[1] - prevPoint[1], point[0] - prevPoint[0]) * (180 / Math.PI);

        const arrowIcon = L.divIcon({
          className: 'direction-arrow',
          html: `<div style="
            width: 0;
            height: 0;
            border-left: 8px solid transparent;
            border-right: 8px solid transparent;
            border-bottom: 14px solid #1976D2;
            transform: rotate(${angle + 90}deg);
          "></div>`,
          iconSize: [16, 16],
          iconAnchor: [8, 8]
        } as any);

        const arrowMarker = L.marker([point[1], point[0]], { icon: arrowIcon } as any)
          .addTo(this.map!);

        this.markers.push(arrowMarker);
      }
    }
  }

  private removeDuplicateWaypoints(waypoints: any[]): any[] {
    const seen = new Set<string>();
    const unique: any[] = [];

    for (const wp of waypoints) {
      const key = `${wp.lng},${wp.lat}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(wp);
      }
    }

    console.log(`Removed ${waypoints.length - unique.length} duplicate waypoints`);
    return unique;
  }

  private fitBounds(): void {
    if (!this.map || typeof L === 'undefined') return;

    console.log('=== FIT BOUNDS ===');
    console.log('Markers count:', this.markers.length);
    console.log('Route line exists:', !!this.routeLine);

    // Create a group with all markers
    const group = L.featureGroup(this.markers as any);
    const bounds = group.getBounds();

    console.log('Markers bounds:', bounds);

    // If route line exists, extend bounds to include it
    if (this.routeLine) {
      const routeBounds = this.routeLine.getBounds();
      console.log('Route bounds:', routeBounds);
      bounds.extend(routeBounds);
    }

    console.log('Final bounds:', bounds);

    // Fit map to bounds with padding
    this.map.fitBounds(bounds.pad(0.1));
    console.log('Map fitted to bounds');
  }

  // Alternative solution using Leaflet Routing Machine
  private drawRouteWithLeafletRoutingMachine(origin: any, waypoints: any[]): void {
    if (!this.map || typeof L === 'undefined' || typeof (L as any).Routing === 'undefined') {
      console.error('Leaflet Routing Machine not available');
      return;
    }

    console.log('=== LEAFLET ROUTING MACHINE ===');

    // Remove existing routing control
    if (this.routeControl) {
      this.map.removeControl(this.routeControl as any);
      this.routeControl = null;
    }

    // Build waypoints array for LRM
    const lrmWaypoints = [
      L.latLng(origin.lat, origin.lng),
      ...waypoints.map(wp => L.latLng(wp.lat, wp.lng))
    ];

    console.log('LRM waypoints:', lrmWaypoints);

    // Create routing control
    this.routeControl = (L as any).Routing.control({
      waypoints: lrmWaypoints,
      router: (L as any).Routing.osrmv1({
        serviceUrl: 'https://router.project-osrm.org/route/v1'
      }),
      lineOptions: {
        styles: [
          {
            color: '#1976D2',
            weight: 8,
            opacity: 1
          }
        ]
      },
      addWaypoints: false,
      draggableWaypoints: false,
      fitSelectedRoutes: false,
      showAlternatives: false,
      createMarker: () => null // Don't create markers, we use our own
    }).addTo(this.map!);

    console.log('Leaflet Routing Machine control added');
  }

  protected centerRoute(): void {
    this.fitBounds();
  }

  protected toggleFullscreen(): void {
    this.isFullscreen.update(v => !v);
    const mapElement = document.getElementById('route-map');

    if (mapElement) {
      if (!document.fullscreenElement) {
        mapElement.requestFullscreen();
      } else {
        document.exitFullscreen();
      }
    }

    // Invalidate map size after fullscreen change
    setTimeout(() => {
      this.map?.invalidateSize();
    }, 100);
  }

  protected toggleLegend(): void {
    this.showLegend.update(v => !v);
  }

  // Public method to be called when route data changes
  protected refreshMap(): void {
    this.checkForRouteData();
  }

  protected formatTime(minutes: number): string {
    if (minutes < 60) {
      return `${minutes} min`;
    }

    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;

    if (hours === 1) {
      return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
    }

    return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
  }

  protected focusOnCustomer(stop: any): void {
    if (!this.map) return;

    // Markers are: origin (index 0) + customers (index 1+)
    // Customer with order 1 is at index 1, order 2 at index 2, etc.
    const markerIndex = stop.order; // order is 1-based, so order 1 = index 1

    if (markerIndex >= 0 && markerIndex < this.markers.length) {
      const marker = this.markers[markerIndex];
      marker.openPopup();
      this.map.setView(marker.getLatLng() as any, 16);
    }
  }
}
