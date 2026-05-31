import { Component, inject, signal, computed } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, Customer, DailyRoute } from '../../services/auth.service';

@Component({
  selector: 'app-home',
  imports: [],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  protected readonly user = JSON.parse(localStorage.getItem('user') || 'null');
  protected readonly role = localStorage.getItem('role') || '';
  protected readonly canal = localStorage.getItem('canal') || '';
  
  protected readonly isLoading = signal(false);
  protected readonly dailyRoute = signal<DailyRoute | null>(null);
  protected readonly customers = computed(() => this.dailyRoute()?.customers || []);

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
    this.router.navigate(['/route']);
  }

  protected logout(): void {
    localStorage.clear();
    this.router.navigate(['/login']);
  }
}
