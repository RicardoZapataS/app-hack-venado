import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Task {
  id: string;
  task_description: string;
  estimated_time_mins: number;
}

export interface RouteStop {
  order: number;
  customer_id: string;
  code: string;
  customer_name: string;
  latitude: number;
  longitude: number;
  visit_duration_minutes: number;
  category: string;
  category_display_name: string;
  category_icon: string;
  tasks: Task[];
}

export interface OptimizationData {
  total_stops: number;
  total_distance_km: number;
  estimated_service_minutes: number;
  route: RouteStop[];
}

export interface GoogleMapsWaypoint {
  lat: number;
  lng: number;
}

export interface GoogleMapsData {
  origin: {
    lat: number;
    lng: number;
  };
  waypoints: GoogleMapsWaypoint[];
}

export interface RouteMapData {
  optimization: OptimizationData;
  google_maps_data: GoogleMapsData;
}

export interface OSRMRouteResponse {
  code: string;
  routes: Array<{
    geometry: string;
    legs: Array<{
      distance: number;
      duration: number;
      summary: string;
    }>;
  }>;
}

@Injectable({
  providedIn: 'root'
})
export class RouteMapService {
  constructor(private readonly http: HttpClient) {}

  private readonly osrmUrl = 'https://router.project-osrm.org/route/v1/driving';

  getRoute(coordinates: string): Observable<OSRMRouteResponse> {
    return this.http.get<OSRMRouteResponse>(`${this.osrmUrl}/${coordinates}?overview=full&geometries=polyline`);
  }

  decodePolyline(encoded: string): number[][] {
    const coordinates: number[][] = [];
    let index = 0;
    let lat = 0;
    let lng = 0;

    while (index < encoded.length) {
      let shift = 0;
      let result = 0;
      let byte;

      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);

      const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
      lat += deltaLat;

      shift = 0;
      result = 0;

      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);

      const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
      lng += deltaLng;

      coordinates.push([lat / 1e5, lng / 1e5]);
    }

    return coordinates;
  }

  calculateDistanceFromCoords(coords: number[][]): number {
    let totalDistance = 0;
    for (let i = 1; i < coords.length; i++) {
      totalDistance += this.haversineDistance(
        coords[i - 1][0], coords[i - 1][1],
        coords[i][0], coords[i][1]
      );
    }
    return totalDistance;
  }

  private haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371; // Earth's radius in km
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(degrees: number): number {
    return degrees * (Math.PI / 180);
  }
}
