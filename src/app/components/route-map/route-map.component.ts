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
  private readonly destroyRef = inject(DestroyRef);

  readonly routeData = input<RouteMapData | null>(null);
  readonly isLoading = input<boolean>(false);

  private map: any = null;
  private routeControl: any = null;
  private markers: any[] = [];
  private routeLine: any = null;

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
      console.log('Cannot update map: map or routeData not available');
      return;
    }

    console.log('Updating map with data:', this.routeData());
    this.clearMap();

    const data = this.routeData()!;
    const waypoints = data.google_maps_data.waypoints;
    const origin = data.google_maps_data.origin;

    console.log('Origin:', origin);
    console.log('Waypoints:', waypoints);
    console.log('Route stops:', data.optimization.route);

    if (!waypoints || waypoints.length === 0) {
      console.log('No waypoints available');
      return;
    }

    // Add origin marker
    console.log('Adding origin marker at:', origin.lat, origin.lng);
    this.addOriginMarker(origin.lat, origin.lng);

    // Add customer markers
    data.optimization.route.forEach((stop, index) => {
      console.log(`Adding customer marker ${index + 1} at:`, stop.latitude, stop.longitude);
      this.addCustomerMarker(stop, index + 1);
    });

    // Draw route using OSRM
    this.drawRoute(origin, waypoints);

    // Do NOT fit bounds to show entire route (no auto-center)
    // this.fitBounds();

    console.log('Map update complete, markers:', this.markers.length);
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
      console.log('Origin marker added successfully');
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

      this.markers.push(marker);
      console.log(`Customer marker ${order} added successfully at`, stop.latitude, stop.longitude);
    } catch (error) {
      console.error('Error adding customer marker:', error);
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

  private async drawRoute(origin: any, waypoints: any[]): Promise<void> {
    if (!this.map || typeof L === 'undefined') return;

    // Build coordinates string for OSRM
    const coords = [
      `${origin.lng},${origin.lat}`,
      ...waypoints.map(wp => `${wp.lng},${wp.lat}`)
    ].join(';');

    try {
      const response = await this.routeMapService.getRoute(coords).toPromise();

      if (response && response.routes && response.routes.length > 0) {
        const route = response.routes[0];
        const decodedCoords = this.routeMapService.decodePolyline(route.geometry);

        // Draw blue route line
        this.routeLine = L.polyline(decodedCoords, {
          color: '#2196F3',
          weight: 4,
          opacity: 0.8
        } as any).addTo(this.map!);

        // Calculate actual distance from route
        const actualDistance = this.routeMapService.calculateDistanceFromCoords(decodedCoords);
        console.log('Route distance:', actualDistance.toFixed(2), 'km');
      }
    } catch (error) {
      console.error('Error drawing route:', error);

      // Fallback: draw straight lines between waypoints
      const allPoints = [
        [origin.lat, origin.lng],
        ...waypoints.map(wp => [wp.lat, wp.lng])
      ];

      this.routeLine = L.polyline(allPoints as [number, number][], {
        color: '#2196F3',
        weight: 4,
        opacity: 0.8,
        dashArray: '10, 10'
      } as any).addTo(this.map!);
    }
  }

  private fitBounds(): void {
    if (!this.map || typeof L === 'undefined' || this.markers.length === 0) return;

    const group = L.featureGroup(this.markers as any);
    this.map.fitBounds(group.getBounds().pad(0.1));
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
