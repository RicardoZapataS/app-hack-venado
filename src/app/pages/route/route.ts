import { Component, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, Customer, DailyRoute } from '../../services/auth.service';

@Component({
  selector: 'app-route',
  imports: [],
  templateUrl: './route.html',
  styleUrl: './route.scss'
})
export class Route {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  protected readonly user = JSON.parse(localStorage.getItem('user') || 'null');
  protected readonly isLoading = signal(false);
  protected readonly dailyRoute = signal<DailyRoute | null>(null);
  protected readonly customers = computed(() => this.dailyRoute()?.customers || []);
  protected readonly currentCustomerIndex = signal(0);
  protected readonly currentCustomer = computed(() => {
    const customers = this.customers();
    const index = this.currentCustomerIndex();
    return customers[index] || null;
  });
  protected readonly isRouteStarted = signal(false);
  protected readonly isRouteCompleted = computed(() => 
    this.isRouteStarted() && this.currentCustomerIndex() >= this.customers().length
  );

  ngOnInit(): void {
    if (this.user?.id) {
      this.loadDailyRoute();
    }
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
    this.isRouteStarted.set(true);
    this.currentCustomerIndex.set(0);
  }

  protected nextCustomer(): void {
    const currentIndex = this.currentCustomerIndex();
    if (currentIndex < this.customers().length - 1) {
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
    this.isRouteStarted.set(false);
    // Navigate back to home or show completion message
    this.router.navigate(['/home']);
  }

  protected goHome(): void {
    this.router.navigate(['/home']);
  }

  protected get progress(): number {
    const total = this.customers().length;
    const current = this.currentCustomerIndex();
    return total > 0 ? ((current + 1) / total) * 100 : 0;
  }
}
