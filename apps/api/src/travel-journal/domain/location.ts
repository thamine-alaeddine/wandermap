import { DomainError } from '../../shared-kernel/domain-error.js';

export class InvalidLocationError extends DomainError {
  readonly code = 'INVALID_LOCATION';
}

/** Mean Earth radius (IUGG), in kilometers. */
const EARTH_RADIUS_KM = 6371.0088;

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Geographic position (WGS 84). Immutable value object. */
export class Location {
  private constructor(
    readonly latitude: number,
    readonly longitude: number,
  ) {}

  static create(latitude: number, longitude: number): Location {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new InvalidLocationError(`Latitude out of range [-90, 90]: ${latitude}`);
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new InvalidLocationError(`Longitude out of range [-180, 180]: ${longitude}`);
    }
    return new Location(latitude, longitude);
  }

  equals(other: Location): boolean {
    return this.latitude === other.latitude && this.longitude === other.longitude;
  }

  /**
   * Great-circle distance on a sphere, in kilometers.
   * Vincenty formula (spherical case), numerically stable for all distances.
   * Haversine loses precision near antipodes: a property test (triangle
   * inequality) revealed it.
   */
  distanceKmTo(other: Location): number {
    const phi1 = toRadians(this.latitude);
    const phi2 = toRadians(other.latitude);
    const dLambda = toRadians(other.longitude - this.longitude);
    const y = Math.hypot(
      Math.cos(phi2) * Math.sin(dLambda),
      Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda),
    );
    const x = Math.sin(phi1) * Math.sin(phi2) + Math.cos(phi1) * Math.cos(phi2) * Math.cos(dLambda);
    return EARTH_RADIUS_KM * Math.atan2(y, x);
  }
}
