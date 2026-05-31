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

@Injectable({
  providedIn: 'root'
})
export class AuthService extends ApiService {
  login(credentials: LoginRequest): Observable<LoginResponse> {
    return this.post<LoginResponse>('/auth/login', credentials);
  }
}
