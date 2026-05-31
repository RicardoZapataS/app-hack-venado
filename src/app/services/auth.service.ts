import { Injectable } from '@angular/core';
import { ApiService } from './api.service';
import { Observable } from 'rxjs';

export interface LoginRequest {
  username: string;
  password: string;
  canal: string;
}

export interface User {
  id: string;
  name: string;
  supervisor_id: string;
}

export interface LoginResponse {
  success: boolean;
  role: string;
  canal: string;
  user: User;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  category: string;
  market: string;
  latitude: number;
  longitude: number;
  visit_duration_minutes: number;
}

export interface Merchandiser {
  id: string;
  name: string;
}

export interface DailyRoute {
  merchandiser: Merchandiser;
  day_of_week: number;
  total_customers: number;
  customers: Customer[];
}

@Injectable({
  providedIn: 'root'
})
export class AuthService extends ApiService {
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.post<LoginResponse>('/auth/login', credentials);
  }

  getDailyRoute(userId: string): Observable<DailyRoute> {
    return this.get<DailyRoute>(`/ruta-dia/${userId}`);
  }
}
