import type { DaySimulation, ScheduledTrip, Station } from "@/lib/types";

export const TRANSFER_BUFFER_SECONDS = 3 * 60;

export interface JourneyLeg {
  lineId: string;
  fromStationId: string;
  toStationId: string;
  departureSeconds: number;
  arrivalSeconds: number;
  trainId: string;
}

export interface JourneyOption {
  departureSeconds: number;
  arrivalSeconds: number;
  totalSeconds: number;
  transferSeconds: number;
  legs: JourneyLeg[];
}

function eventFor(trip: ScheduledTrip, stationId: string) {
  return trip.events.find((event) => event.stationId === stationId);
}

function legFor(
  trip: ScheduledTrip,
  fromStationId: string,
  toStationId: string,
): JourneyLeg | undefined {
  const fromIndex = trip.events.findIndex((event) => event.stationId === fromStationId);
  const toIndex = trip.events.findIndex((event) => event.stationId === toStationId);
  if (fromIndex < 0 || toIndex <= fromIndex) return undefined;

  const from = trip.events[fromIndex];
  const to = trip.events[toIndex];
  const departureSeconds = from.departureSeconds ?? from.arrivalSeconds;

  if (to.arrivalSeconds < departureSeconds) return undefined;

  return {
    lineId: trip.lineId,
    fromStationId,
    toStationId,
    departureSeconds,
    arrivalSeconds: to.arrivalSeconds,
    trainId: trip.trainId,
  };
}

function stationById(stations: Station[], id: string) {
  return stations.find((station) => station.id === id);
}

function directOptions(
  simulation: DaySimulation,
  origin: Station,
  destination: Station,
  arriveBy: number,
): JourneyOption[] {
  return simulation.trips.flatMap((trip) => {
    if (trip.lineId !== origin.lineId || trip.lineId !== destination.lineId) return [];
    const leg = legFor(trip, origin.id, destination.id);
    if (!leg || leg.arrivalSeconds > arriveBy) return [];
    return [{
      departureSeconds: leg.departureSeconds,
      arrivalSeconds: leg.arrivalSeconds,
      totalSeconds: leg.arrivalSeconds - leg.departureSeconds,
      transferSeconds: 0,
      legs: [leg],
    }];
  });
}

function transferOptions(
  simulation: DaySimulation,
  stations: Station[],
  origin: Station,
  destination: Station,
  arriveBy: number,
): JourneyOption[] {
  const transferPairs = stations.flatMap((first) => {
    if (first.lineId !== origin.lineId || !first.interchangeWith?.includes(destination.lineId)) return [];
    return stations
      .filter((second) =>
        second.lineId === destination.lineId &&
        second.interchangeWith?.includes(origin.lineId) &&
        Math.abs(second.position[0] - first.position[0]) < 0.00001 &&
        Math.abs(second.position[1] - first.position[1]) < 0.00001
      )
      .map((second) => ({ first, second }));
  });

  const results: JourneyOption[] = [];
  for (const pair of transferPairs) {
    const firstTrips = simulation.trips.filter((trip) => trip.lineId === origin.lineId);
    const secondTrips = simulation.trips.filter((trip) => trip.lineId === destination.lineId);

    for (const firstTrip of firstTrips) {
      const firstLeg = legFor(firstTrip, origin.id, pair.first.id);
      if (!firstLeg) continue;

      for (const secondTrip of secondTrips) {
        const secondLeg = legFor(secondTrip, pair.second.id, destination.id);
        if (!secondLeg || secondLeg.departureSeconds < firstLeg.arrivalSeconds + TRANSFER_BUFFER_SECONDS) continue;
        if (secondLeg.arrivalSeconds > arriveBy) continue;

        results.push({
          departureSeconds: firstLeg.departureSeconds,
          arrivalSeconds: secondLeg.arrivalSeconds,
          totalSeconds: secondLeg.arrivalSeconds - firstLeg.departureSeconds,
          transferSeconds: secondLeg.departureSeconds - firstLeg.arrivalSeconds,
          legs: [firstLeg, secondLeg],
        });
      }
    }
  }
  return results;
}

/**
 * Finds journeys that reach the destination by the requested time.
 * Results prioritize the latest possible departure, then shorter total travel time.
 */
export function findJourneyOptions(
  simulation: DaySimulation,
  stations: Station[],
  originStationId: string,
  destinationStationId: string,
  arriveBy: number,
  limit = 3,
): JourneyOption[] {
  if (originStationId === destinationStationId) return [];

  const origin = stationById(stations, originStationId);
  const destination = stationById(stations, destinationStationId);
  if (!origin || !destination) return [];
  if (origin.serviceStatus !== "active-stop" || destination.serviceStatus !== "active-stop") return [];

  const options = origin.lineId === destination.lineId
    ? directOptions(simulation, origin, destination, arriveBy)
    : transferOptions(simulation, stations, origin, destination, arriveBy);

  const unique = new Map<string, JourneyOption>();
  for (const option of options) {
    const key = option.legs.map((leg) => `${leg.trainId}:${leg.fromStationId}:${leg.toStationId}`).join("|");
    const previous = unique.get(key);
    if (!previous || option.departureSeconds > previous.departureSeconds) unique.set(key, option);
  }

  return [...unique.values()]
    .sort((a, b) =>
      b.departureSeconds - a.departureSeconds ||
      a.totalSeconds - b.totalSeconds ||
      a.transferSeconds - b.transferSeconds
    )
    .slice(0, limit);
}
