import { Component, inject, signal, computed, OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, Customer, DailyRoute, OptimizeRouteResponse, OptimizedCustomer, Task } from '../../services/auth.service';
import { ApiService } from '../../services/api.service';
import { RouteMapComponent } from '../../components/route-map/route-map.component';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-route',
  imports: [RouteMapComponent, MatIconModule],
  templateUrl: './route.html',
  styleUrl: './route.scss'
})
export class Route {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly apiService = inject(ApiService);

  protected readonly user = JSON.parse(localStorage.getItem('user') || 'null');
  protected readonly isLoading = signal(false);
  protected readonly dailyRoute = signal<DailyRoute | null>(null);
  protected readonly optimizedRoute = signal<OptimizeRouteResponse | null>(null);

  ngOnInit(): void {
    if (this.user?.id) {
      this.loadOptimizedRoute();
    }
  }

  private loadOptimizedRoute(): void {
    this.isLoading.set(true);

    // Get current location for optimization
    if (!navigator.geolocation) {
      console.error('Geolocation not available');
      this.isLoading.set(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        this.callOptimizeRouteOnLoad(latitude, longitude);
      },
      (error) => {
        console.error('Error getting location on load:', error);
        this.isLoading.set(false);
        // Try to load daily route as fallback
        this.loadDailyRoute();
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10000
      }
    );
  }

  private callOptimizeRouteOnLoad(latitude: number, longitude: number): void {
    // Calculate day of week (Monday=1, Tuesday=2, etc.) minus 2
    const currentDate = new Date();
    const jsDay = currentDate.getDay(); // 0 = Sunday, 1 = Monday, etc.
    // Convert to API format (Monday=1, Sunday=7)
    const apiDay = jsDay === 0 ? 7 : jsDay;
    // Subtract 2 days
    let dayOfWeek = apiDay - 3;
    // Handle negative values (wrap around)
    if (dayOfWeek < 1) {
      dayOfWeek += 7;
    }

    const merchandiserId = this.user?.id;

    console.log('Calling optimize route on load with:', {
      merchandiser_id: merchandiserId,
      latitude: latitude,
      longitude: longitude,
      day_of_week: dayOfWeek
    });

    this.apiService.optimizeRoute({
      merchandiser_id: merchandiserId,
      latitude: latitude,
      longitude: longitude,
      day_of_week: dayOfWeek
    }).subscribe({
      next: (response) => {
        console.log('Route optimized on load:', response);
        this.optimizedRoute.set(response);
        this.isLoading.set(false);
      },
      error: (error) => {
        console.error('Error optimizing route on load:', error);
        this.isLoading.set(false);

        // Check if it's a 404 error with specific message
        if (error.status === 404 && error.error?.detail) {
          alert(`No se encontraron clientes asignados para este merchandiser en el día indicado (${dayOfWeek}). Detalle: ${error.error.detail}`);
        } else {
          alert('Error al optimizar la ruta. Por favor intenta nuevamente.');
        }

        // Load daily route as fallback
        this.loadDailyRoute();
      }
    });
  }

  protected loadDailyRoute(): void {
    this.isLoading.set(true);
    this.authService.getDailyRoute(this.user.id).subscribe({
      next: (route) => {
        this.dailyRoute.set(route);
        this.isLoading.set(false);
      },
      error: (error) => {
        console.error('Error loading daily route:', error);
        this.isLoading.set(false);
      }
    });
  }

  protected goHome(): void {
    this.router.navigate(['/home']);
  }
}

