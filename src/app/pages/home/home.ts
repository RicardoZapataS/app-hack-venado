import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';

@Component({
  selector: 'app-home',
  imports: [],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home {
  private readonly router = inject(Router);

  protected readonly user = JSON.parse(localStorage.getItem('user') || 'null');
  protected readonly role = localStorage.getItem('role') || '';
  protected readonly canal = localStorage.getItem('canal') || '';

  protected logout(): void {
    localStorage.clear();
    this.router.navigate(['/login']);
  }
}
