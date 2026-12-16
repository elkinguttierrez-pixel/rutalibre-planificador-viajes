import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findNearestParking, findRoutePois } from '../services/poi';
import { LatLng, PoiPlace, RouteOption } from '../types';

type EnRoutePoiCategory = 'fuel' | 'restaurant' | 'hotel';

function useRoutePoiCategory(
  category: EnRoutePoiCategory,
  activeRoute: RouteOption | undefined,
  routeKey: string
) {
  const [visible, setVisible] = useState(false);
  const [places, setPlaces] = useState<PoiPlace[]>([]);
  const [loading, setLoading] = useState(false);

  const routeRef = useRef(activeRoute);
  routeRef.current = activeRoute;

  useEffect(() => {
    const route = routeRef.current;
    if (!visible || !route || route.geometry.length < 2) {
      setPlaces([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    findRoutePois(route.geometry, category, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setPlaces(items);
        }
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setPlaces([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [visible, routeKey, category]);

  useEffect(() => {
    if (!routeKey) {
      setVisible(false);
    }
  }, [routeKey]);

  const toggle = useCallback(() => {
    setVisible((prev) => !prev);
  }, []);

  return { visible, places, loading, toggle };
}

export function useRoutePois(
  activeRoute: RouteOption | undefined,
  destination: LatLng | null
) {
  const [parkingPlaces, setParkingPlaces] = useState<PoiPlace[]>([]);
  const [parkingLoading, setParkingLoading] = useState(false);
  const [focusedPoi, setFocusedPoi] = useState<PoiPlace | null>(null);

  const destKey = destination
    ? `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`
    : '';

  const routeKey = activeRoute
    ? `${activeRoute.id}:${Math.round(activeRoute.distance)}:${activeRoute.geometry.length}`
    : '';

  const destRef = useRef(destination);
  destRef.current = destination;

  // Auto-fetch nearest parking at destination whenever destination changes
  useEffect(() => {
    const dest = destRef.current;
    if (!dest || !destKey) {
      setParkingPlaces([]);
      setParkingLoading(false);
      return;
    }

    const controller = new AbortController();
    setParkingLoading(true);

    findNearestParking(dest, controller.signal)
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
  }, [destKey]);

  const fuel = useRoutePoiCategory('fuel', activeRoute, routeKey);
  const restaurants = useRoutePoiCategory('restaurant', activeRoute, routeKey);
  const hotels = useRoutePoiCategory('hotel', activeRoute, routeKey);

  useEffect(() => {
    if (!routeKey) {
      setFocusedPoi(null);
    }
  }, [routeKey]);

  const clearFocusedPoi = useCallback(() => {
    setFocusedPoi(null);
  }, []);

  const nearestParking = parkingPlaces[0] ?? null;

  const mapPois = useMemo(() => {
    const items: PoiPlace[] = [];
    if (nearestParking) items.push(nearestParking);
    if (fuel.visible) items.push(...fuel.places);
    if (restaurants.visible) items.push(...restaurants.places);
    if (hotels.visible) items.push(...hotels.places);
    return items;
  }, [
    nearestParking,
    fuel.visible,
    fuel.places,
    restaurants.visible,
    restaurants.places,
    hotels.visible,
    hotels.places,
  ]);

  return useMemo(
    () => ({
      parkingPlaces,
      nearestParking,
      parkingLoading,
      showFuel: fuel.visible,
      fuelPlaces: fuel.places,
      fuelLoading: fuel.loading,
      toggleFuel: fuel.toggle,
      showRestaurants: restaurants.visible,
      restaurantPlaces: restaurants.places,
      restaurantsLoading: restaurants.loading,
      toggleRestaurants: restaurants.toggle,
      showHotels: hotels.visible,
      hotelPlaces: hotels.places,
      hotelsLoading: hotels.loading,
      toggleHotels: hotels.toggle,
      focusedPoi,
      setFocusedPoi,
      clearFocusedPoi,
      mapPois,
    }),
    [
      parkingPlaces,
      nearestParking,
      parkingLoading,
      fuel.visible,
      fuel.places,
      fuel.loading,
      fuel.toggle,
      restaurants.visible,
      restaurants.places,
      restaurants.loading,
      restaurants.toggle,
      hotels.visible,
      hotels.places,
      hotels.loading,
      hotels.toggle,
      focusedPoi,
      clearFocusedPoi,
      mapPois,
    ]
  );
}
