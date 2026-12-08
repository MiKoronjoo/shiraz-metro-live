"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { DaySimulation, Language, MetroLine, Station } from "@/lib/types";
import { findJourneyOptions, type JourneyOption } from "@/lib/journey-planner";
import { formatSecondsAsClock, getServiceWindow } from "@/lib/simulation";
import { t } from "@/lib/i18n";

interface JourneyPlannerProps {
  stations: Station[];
  lines: MetroLine[];
  simulation: DaySimulation;
  language: Language;
  holidayMode: boolean;
  onRequestMapPick: (target: "origin" | "destination") => void;
  mapPickedStation: { target: "origin" | "destination"; stationId: string; key: number } | null;
  onSelectJourney: (option: JourneyOption | null) => void;
}

function stationName(stations: Station[], id: string, language: Language) {
  return stations.find((station) => station.id === id)?.name[language] ?? id;
}

function formatDuration(seconds: number, language: Language) {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (language === "fa") {
    if (hours) return `${hours} ساعت و ${remaining} دقیقه`;
    return `${remaining} دقیقه`;
  }
  if (hours) return `${hours}h ${remaining}m`;
  return `${remaining} min`;
}

function JourneyOptionCard({ option, stations, language, index, selected, onSelect }: {
  option: JourneyOption;
  stations: Station[];
  language: Language;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const copy = t(language);
  const arrow = language === "fa" ? "←" : "→";
  return (
    <article className={`journey-option ${index === 0 ? "recommended" : ""} ${selected ? "journey-option-selected" : ""}`} onClick={onSelect} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(); } }}>
      <div className="journey-option-heading">
        <strong>{index === 0 ? copy.bestJourney : `${copy.alternative} ${index + 1}`}</strong>
        <span>{formatDuration(option.totalSeconds, language)}</span>
      </div>
      <div className="journey-time-summary">
        <div><small>{copy.leaveAt}</small><strong>{formatSecondsAsClock(option.departureSeconds, language)}</strong></div>
        <span aria-hidden>{arrow}</span>
        <div><small>{copy.arriveAt}</small><strong>{formatSecondsAsClock(option.arrivalSeconds, language)}</strong></div>
      </div>
      <ol className="journey-legs">
        {option.legs.map((leg, legIndex) => (
          <li key={`${leg.trainId}-${leg.fromStationId}-${leg.toStationId}`}>
            <span className="journey-leg-dot" />
            <div className="journey-leg-copy">
              <strong>{copy.line} {leg.lineId.replace("line-", "")}</strong>
              <span>{stationName(stations, leg.fromStationId, language)} {arrow} {stationName(stations, leg.toStationId, language)}</span>
              <small>{formatSecondsAsClock(leg.departureSeconds, language)} – {formatSecondsAsClock(leg.arrivalSeconds, language)}</small>
              {legIndex === 0 && option.legs.length > 1 && (
                <small className="journey-transfer-note">{copy.transferWait}: {formatDuration(option.transferSeconds, language)}</small>
              )}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}

export default function JourneyPlanner({ stations, lines, simulation, language, holidayMode, onRequestMapPick, mapPickedStation, onSelectJourney }: JourneyPlannerProps) {
  const copy = t(language);
  const activeStations = useMemo(() => stations.filter((station) => station.serviceStatus === "active-stop"), [stations]);
  const [originLineId, setOriginLineId] = useState("line-1");
  const [destinationLineId, setDestinationLineId] = useState("line-2");
  const [originId, setOriginId] = useState("shahid-dastgheyb");
  const [destinationId, setDestinationId] = useState("adelabad");
  const [arriveBy, setArriveBy] = useState("08:00");
  const [submitted, setSubmitted] = useState(true);

  useEffect(() => {
    if (!mapPickedStation) return;
    const station = stations.find((item) => item.id === mapPickedStation.stationId);
    if (!station || station.serviceStatus !== "active-stop") return;
    if (mapPickedStation.target === "origin") {
      setOriginLineId(station.lineId);
      setOriginId(station.id);
    } else {
      setDestinationLineId(station.lineId);
      setDestinationId(station.id);
    }
    setSubmitted(true);
  }, [mapPickedStation, stations]);

  const originStations = activeStations.filter((station) => station.lineId === originLineId);
  const destinationStations = activeStations.filter((station) => station.lineId === destinationLineId);
  const origin = originStations.some((station) => station.id === originId) ? originId : originStations[0]?.id ?? "";
  const destination = destinationStations.some((station) => station.id === destinationId) ? destinationId : destinationStations[0]?.id ?? "";

  const arriveBySeconds = useMemo(() => {
    const [hours, minutes] = arriveBy.split(":").map(Number);
    return hours * 3600 + minutes * 60;
  }, [arriveBy]);

  const serviceWarnings = useMemo(() => {
    const requiredLineIds = [...new Set([originLineId, destinationLineId])];
    return requiredLineIds.flatMap((lineId) => {
      const line = lines.find((item) => item.id === lineId);
      const window = getServiceWindow(simulation, lineId);
      if (!window) return [{ lineId, message: `${line?.name[language] ?? lineId}: ${copy.lineNotOperating}` }];
      if (arriveBySeconds > window.end) return [{ lineId, message: `${line?.name[language] ?? lineId}: ${copy.serviceEndedAt} ${formatSecondsAsClock(window.end, language)}` }];
      if (arriveBySeconds < window.start) return [{ lineId, message: `${line?.name[language] ?? lineId}: ${copy.serviceStartsAt} ${formatSecondsAsClock(window.start, language)}` }];
      return [];
    });
  }, [arriveBySeconds, copy.lineNotOperating, copy.serviceEndedAt, copy.serviceStartsAt, language, lines, originLineId, destinationLineId, simulation]);

  const options = useMemo(() => submitted && serviceWarnings.length === 0
    ? findJourneyOptions(simulation, stations, origin, destination, arriveBySeconds, 3)
    : [], [simulation, stations, origin, destination, arriveBySeconds, submitted, serviceWarnings.length]);
  const [selectedJourneyKey, setSelectedJourneyKey] = useState("");
  const journeyKey = (option: JourneyOption) => option.legs.map((leg) => `${leg.trainId}:${leg.fromStationId}:${leg.toStationId}`).join("|");

  useEffect(() => {
    const selected = options.find((option) => journeyKey(option) === selectedJourneyKey) ?? options[0] ?? null;
    if (selected) {
      const nextKey = journeyKey(selected);
      if (nextKey !== selectedJourneyKey) setSelectedJourneyKey(nextKey);
      onSelectJourney(selected);
    } else {
      setSelectedJourneyKey("");
      onSelectJourney(null);
    }
  }, [options, selectedJourneyKey, onSelectJourney]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
  }

  return (
    <section className="journey-planner">
      <div className="journey-planner-title">
        <div><span className="journey-eyebrow">{copy.journeyPlanner}</span><h2>{copy.planYourTrip}</h2></div>
        <span className="journey-planner-icon" aria-hidden>↗</span>
      </div>
      <form className="journey-form" onSubmit={handleSubmit}>
        <label><span>{copy.originLine}</span>
          <select value={originLineId} onChange={(event) => {
            const nextLine = event.target.value;
            const nextStation = activeStations.find((station) => station.lineId === nextLine);
            setOriginLineId(nextLine);
            if (nextStation) setOriginId(nextStation.id);
            setSubmitted(true);
          }}>{lines.map((line) => <option key={line.id} value={line.id}>{line.name[language]}</option>)}</select>
        </label>
        <div className="journey-station-picker">
          <label><span>{copy.origin}</span>
            <select value={origin} onChange={(event) => { setOriginId(event.target.value); setSubmitted(true); }}>
              {originStations.map((station) => <option key={station.id} value={station.id}>{station.name[language]}</option>)}
            </select>
          </label>
          <button type="button" className="map-pick-button" onClick={() => onRequestMapPick("origin")}>{copy.pickOnMap}</button>
        </div>
        <label><span>{copy.destinationLine}</span>
          <select value={destinationLineId} onChange={(event) => {
            const nextLine = event.target.value;
            const nextStation = activeStations.find((station) => station.lineId === nextLine);
            setDestinationLineId(nextLine);
            if (nextStation) setDestinationId(nextStation.id);
            setSubmitted(true);
          }}>{lines.map((line) => <option key={line.id} value={line.id}>{line.name[language]}</option>)}</select>
        </label>
        <div className="journey-station-picker">
          <label><span>{copy.destination}</span>
            <select value={destination} onChange={(event) => { setDestinationId(event.target.value); setSubmitted(true); }}>
              {destinationStations.map((station) => <option key={station.id} value={station.id}>{station.name[language]}</option>)}
            </select>
          </label>
          <button type="button" className="map-pick-button" onClick={() => onRequestMapPick("destination")}>{copy.pickOnMap}</button>
        </div>
        <label><span>{copy.arriveBy}</span><input type="time" value={arriveBy} onChange={(event) => { setArriveBy(event.target.value); setSubmitted(true); }} required /></label>
        <button type="submit">{copy.findJourney}</button>
      </form>
      <div className="journey-day-note">{holidayMode ? copy.holidayScheduleUsed : copy.regularScheduleUsed}</div>

      {origin && destination && origin === destination ? (
        <p className="journey-empty">{copy.chooseDifferentStations}</p>
      ) : serviceWarnings.length > 0 ? (
        <div className="journey-service-warning" role="status">{serviceWarnings.map((warning) => <p key={warning.lineId}>{warning.message}</p>)}</div>
      ) : options.length > 0 ? (
        <div className="journey-results">
          <div className="journey-results-heading"><strong>{copy.journeySuggestions}</strong><small>{copy.latestDepartureFirst}</small></div>
          {options.map((option, index) => <JourneyOptionCard key={`${option.departureSeconds}-${option.legs.map((leg) => leg.trainId).join("-")}`} option={option} stations={stations} language={language} index={index} selected={journeyKey(option) === selectedJourneyKey} onSelect={() => { setSelectedJourneyKey(journeyKey(option)); onSelectJourney(option); }} />)}
        </div>
      ) : <p className="journey-empty">{copy.noJourneyFound}</p>}
      <p className="journey-disclaimer">{copy.journeyEstimateNote}</p>
    </section>
  );
}
