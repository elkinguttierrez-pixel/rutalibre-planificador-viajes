import { useCallback, useEffect, useMemo, useState } from 'react';
import { findNearestParking, findRoutePois } from '../services/poi';
import { LatLng, PoiPlace, RouteOption } from '../types';

export function useRoutePois(
  activeRoute: RouteOption | undefined,
  destination: LatLng | null
) {
  const [parkingPlaces, setParkingPlaces] = useState<PoiPlace[]>([]);
  const [parkingLoading, setParkingLoading] = useState(false);

  const [showFuel, setShowFuel] = useState(false);
  const [fuelPlaces, setFuelPlaces] = useState<PoiPlace[]>([]);
  const [fuelLoading, setFuelLoading] = useState(false);

  const [showRestaurants, setShowRestaurants] = useState(false);
  const [restaurantPlaces, setRestaurantPlaces] = useState<PoiPlace[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(false);

  const [focusedPoi, setFocusedPoi] = useState<PoiPlace | null>(null);

  const destKey = destination
    ? `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`
    : '';

  const routeKey = activeRoute
    ? `${activeRoute.id}:${Math.round(activeRoute.distance)}:${activeRoute.geometry.length}`
    : '';

  // Auto-fetch nearest parking at destination whenever destination changes
  useEffect(() => {
    if (!destination || !destKey) {
      setParkingPlaces([]);
      setParkingLoading(false);
      return;
    }

    const controller = new AbortController();
    setParkingLoading(true);

    findNearestParking(destination, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setParkingPlaces(items);
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setParkingPlaces([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setParkingLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destKey]);

  // Fetch fuel stations along route when toggle is active
  useEffect(() => {
    if (!showFuel || !activeRoute || activeRoute.geometry.length < 2) {
      setFuelPlaces([]);
      setFuelLoading(false);
      return;
    }

    const controller = new AbortController();
    setFuelLoading(true);

    findRoutePois(activeRoute.geometry, 'fuel', controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setFuelPlaces(items);
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setFuelPlaces([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setFuelLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFuel, routeKey]);

  // Fetch restaurants along route when toggle is active
  useEffect(() => {
    if (!showRestaurants || !activeRoute || activeRoute.geometry.length < 2) {
      setRestaurantPlaces([]);
      setRestaurantsLoading(false);
      return;
    }

    const controller = new AbortController();
    setRestaurantsLoading(true);

    findRoutePois(activeRoute.geometry, 'restaurant', controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setRestaurantPlaces(items);
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setRestaurantPlaces([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRestaurantsLoading(false);
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRestaurants, routeKey]);

  // Reset en-route toggles cleanly when route disappears
  useEffect(() => {
    if (!activeRoute) {
      setShowFuel(false);
      setShowRestaurants(false);
      setFocusedPoi(null);
    }
  }, [activeRoute]);

  const toggleFuel = useCallback(() => {
    setShowFuel((prev) => !prev);
  }, []);

  const toggleRestaurants = useCallback(() => {
    setShowRestaurants((prev) => !prev);
  }, []);

  const clearFocusedPoi = useCallback(() => {
    setFocusedPoi(null);
  }, []);

  const nearestParking = parkingPlaces[0] ?? null;

  const mapPois = useMemo(() => {
    const items: PoiPlace[] = [];
    if (nearestParking) items.push(nearestParking);
    if (showFuel) items.push(...fuelPlaces);
    if (showRestaurants) items.push(...restaurantPlaces);
    return items;
  }, [nearestParking, showFuel, fuelPlaces, showRestaurants, restaurantPlaces]);

  return {
    parkingPlaces,
    nearestParking,
    parkingLoading,
    showFuel,
    fuelPlaces,
    fuelLoading,
    toggleFuel,
    showRestaurants,
    restaurantPlaces,
    restaurantsLoading,
    toggleRestaurants,
    focusedPoi,
    setFocusedPoi,
    clearFocusedPoi,
    mapPois,
  };
}
