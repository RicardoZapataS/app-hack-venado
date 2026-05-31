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
  protected readonly showMapView = signal(true);
  protected readonly dailyRoute = signal<DailyRoute | null>(null);
  protected readonly optimizedRoute = signal<OptimizeRouteResponse | null>(null);
  protected readonly hasOptimizedRoute = computed(() => !!this.optimizedRoute());
  protected readonly hasDailyRoute = computed(() => !!this.dailyRoute());
  protected readonly customers = computed(() => this.dailyRoute()?.customers || []);
  protected readonly optimizedCustomers = computed(() => this.optimizedRoute()?.optimization.route || []);
  protected readonly activeCustomers = computed(() =>
    this.hasOptimizedRoute() ? this.optimizedCustomers() : this.customers()
  );
  protected readonly optimizationData = computed(() => this.optimizedRoute()?.optimization);
  protected readonly currentCustomerIndex = signal(0);
  protected readonly currentCustomer = computed(() => {
    const customers = this.activeCustomers();
    const index = this.currentCustomerIndex();
    return customers[index] || null;
  });
  protected readonly currentOptimizedCustomer = computed(() => {
    if (!this.hasOptimizedRoute()) return null;
    const customers = this.optimizedCustomers();
    const index = this.currentCustomerIndex();
    return customers[index] || null;
  });
  protected readonly currentDailyCustomer = computed(() => {
    if (!this.hasDailyRoute()) return null;
    const customers = this.customers();
    const index = this.currentCustomerIndex();
    return customers[index] || null;
  });
  protected readonly currentTasks = computed(() => this.currentOptimizedCustomer()?.tasks || []);
  protected readonly isRouteStarted = signal(false);
  protected readonly isRouteCompleted = computed(() =>
    this.isRouteStarted() && this.currentCustomerIndex() >= this.activeCustomers().length
  );

  private locationInterval: ReturnType<typeof setInterval> | null = null;

  ngOnDestroy(): void {
    this.clearLocationTracking();
  }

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

  protected startRoute(): void {
    // Check if we have route data (optimized or daily)
    if (!this.optimizedRoute() && !this.dailyRoute()) {
      alert('No hay ruta disponible. Por favor espera a que se cargue la ruta.');
      return;
    }

    this.isRouteStarted.set(true);
    this.currentCustomerIndex.set(0);

    // Start location tracking
    const merchandiserId = this.user?.id;
    this.startLocationTracking(merchandiserId);
  }

  protected nextCustomer(): void {
    const currentIndex = this.currentCustomerIndex();
    if (currentIndex < this.activeCustomers().length - 1) {
      this.currentCustomerIndex.set(currentIndex + 1);
    } else {
      // Route completed
      this.completeRoute();
    }
  }

  protected previousCustomer(): void {
    const currentIndex = this.currentCustomerIndex();
    if (currentIndex > 0) {
      this.currentCustomerIndex.set(currentIndex - 1);
    }
  }

  protected completeRoute(): void {
    this.clearLocationTracking();
    this.isRouteStarted.set(false);
    // Navigate back to home or show completion message
    this.router.navigate(['/home']);
  }

  protected goHome(): void {
    this.clearLocationTracking();
    this.router.navigate(['/home']);
  }

  protected get progress(): number {
    const total = this.activeCustomers().length;
    const current = this.currentCustomerIndex();
    return total > 0 ? ((current + 1) / total) * 100 : 0;
  }

  protected toggleMapView(): void {
    this.showMapView.update(v => !v);
  }

  private startLocationTracking(merchandiserId: string): void {
    // Clear any existing tracking
    this.clearLocationTracking();

    // Check if geolocation is available
    if (!navigator.geolocation) {
      console.error('Geolocation not available for tracking');
      alert('La geolocalización no está disponible. No se podrá realizar el tracking de ubicación.');
      return;
    }

    // Send location immediately
    this.sendCurrentLocation(merchandiserId);

    // Set up interval to send location every 10 seconds
    this.locationInterval = setInterval(() => {
      this.sendCurrentLocation(merchandiserId);
    }, 10000);
  }

  private sendCurrentLocation(merchandiserId: string): void {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        console.log('Sending real location update:', {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          speed: position.coords.speed
        });
        this.sendLocationUpdate(
          merchandiserId,
          position.coords.latitude,
          position.coords.longitude,
          position.coords.accuracy || 0,
          position.coords.speed || 0
        );
      },
      (error) => {
        console.error('Error getting current position:', error);
        switch (error.code) {
          case error.PERMISSION_DENIED:
            console.error('User denied geolocation permission');
            break;
          case error.POSITION_UNAVAILABLE:
            console.error('Location information unavailable');
            break;
          case error.TIMEOUT:
            console.error('Location request timeout');
            break;
          default:
            console.error('Unknown geolocation error');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 10000
      }
    );
  }

  private sendLocationUpdate(
    merchandiserId: string,
    latitude: number,
    longitude: number,
    accuracy: number,
    speed: number
  ): void {
    console.log('Sending location update:', {
      merchandiser_id: merchandiserId,
      latitude,
      longitude,
      accuracy,
      speed
    });

    this.apiService.updateLocation({
      merchandiser_id: merchandiserId,
      latitude: latitude,
      longitude: longitude,
      accuracy: accuracy,
      speed: speed
    }).subscribe({
      next: (response) => {
        console.log('Location updated:', response);
      },
      error: (error) => {
        console.error('Error updating location:', error);
      }
    });
  }

  private clearLocationTracking(): void {
    if (this.locationInterval !== null) {
      clearInterval(this.locationInterval);
      this.locationInterval = null;
    }
  }
}

