import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { OptimizeRouteResponse } from './auth.service';
import { CompanyTasksResponse } from '../interfaces/company-tasks.interface';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = 'http://127.0.0.1:8000';

  protected get<T>(endpoint: string, params?: Record<string, string>): Observable<T> {
    const httpParams = params ? new HttpParams({ fromObject: params }) : undefined;
    return this.http.get<T>(`${this.baseUrl}${endpoint}`, { params: httpParams });
  }

  protected post<T>(endpoint: string, body: unknown): Observable<T> {
    return this.http.post<T>(`${this.baseUrl}${endpoint}`, body);
  }

  protected put<T>(endpoint: string, body: unknown): Observable<T> {
    return this.http.put<T>(`${this.baseUrl}${endpoint}`, body);
  }

  protected delete<T>(endpoint: string): Observable<T> {
    return this.http.delete<T>(`${this.baseUrl}${endpoint}`);
  }

  protected patch<T>(endpoint: string, body: unknown): Observable<T> {
    return this.http.patch<T>(`${this.baseUrl}${endpoint}`, body);
  }

  public optimizeRoute(params: {
    merchandiser_id: string;
    latitude: number;
    longitude: number;
    day_of_week: number;
  }): Observable<OptimizeRouteResponse> {
    return this.post<OptimizeRouteResponse>('/api/routes/optimize', params);
  }

  public updateLocation(params: {
    merchandiser_id: string;
    latitude: number;
    longitude: number;
    accuracy: number;
    speed: number;
  }): Observable<unknown> {
    return this.post<unknown>('/api/locations', params);
  }

  public getCompanyTasks(companyId: string): Observable<CompanyTasksResponse> {
    return this.get<CompanyTasksResponse>(`/tareas-empresa/${companyId}`);
  }
}
