"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { DaySimulation, Language, Station } from "@/lib/types";
import { findJourneyOptions, type JourneyOption } from "@/lib/journey-planner";
import { formatSecondsAsClock } from "@/lib/simulation";
import { t } from "@/lib/i18n";

interface JourneyPlannerProps {
  stations: Station[];
  simulation: DaySimulation;
  language: Language;
  holidayMode: boolean;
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

function JourneyOptionCard({
  option,
  stations,
  language,
  index,
}: {
  option: JourneyOption;
  stations: Station[];
  language: Language;
  index: number;
}) {
  const copy = t(language);
  return (
    <article className={`journey-option ${index === 0 ? "recommended" : ""}`}>
      <div className="journey-option-heading">
        <strong>{index === 0 ? copy.bestJourney : `${copy.alternative} ${index + 1}`}</strong>
        <span>{formatDuration(option.totalSeconds, language)}</span>
      </div>
      <div className="journey-time-summary">
        <div><small>{copy.leaveAt}</small><strong>{formatSecondsAsClock(option.departureSeconds, language)}</strong></div>
        <span aria-hidden>→</span>
        <div><small>{copy.arriveAt}</small><strong>{formatSecondsAsClock(option.arrivalSeconds, language)}</strong></div>
      </div>
      <ol className="journey-legs">
        {option.legs.map((leg, legIndex) => (
          <li key={`${leg.trainId}-${leg.fromStationId}-${leg.toStationId}`}>
            <span className="journey-leg-dot" />
            <div className="journey-leg-copy">
              <strong>{copy.line} {leg.lineId.replace("line-", "")}</strong>
              <span>
                {stationName(stations, leg.fromStationId, language)}
                {" → "}
                {stationName(stations, leg.toStationId, language)}
              </span>
              <small>
                {formatSecondsAsClock(leg.departureSeconds, language)}
                {" – "}
                {formatSecondsAsClock(leg.arrivalSeconds, language)}
              </small>
              {legIndex === 0 && option.legs.length > 1 && (
                <small className="journey-transfer-note">
                  {copy.transferWait}: {formatDuration(option.transferSeconds, language)}
                </small>
              )}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}

export default function JourneyPlanner({
  stations,
  simulation,
  language,
  holidayMode,
}: JourneyPlannerProps) {
  const copy = t(language);
  const activeStations = useMemo(
    () => stations.filter((station) => station.serviceStatus === "active-stop"),
    [stations],
  );

  const [originId, setOriginId] = useState("shahid-dastgheyb");
  const [destinationId, setDestinationId] = useState("ehsan");
  const [arriveBy, setArriveBy] = useState("08:00");
  const [submitted, setSubmitted] = useState(true);

  const arriveBySeconds = useMemo(() => {
    const [hours, minutes] = arriveBy.split(":").map(Number);
    return hours * 3600 + minutes * 60;
  }, [arriveBy]);

  const options = useMemo(
    () => submitted
      ? findJourneyOptions(simulation, stations, originId, destinationId, arriveBySeconds, 3)
      : [],
    [simulation, stations, originId, destinationId, arriveBySeconds, submitted],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
  }

  return (
    <section className="journey-planner">
      <div className="journey-planner-title">
        <div>
          <span className="journey-eyebrow">{copy.journeyPlanner}</span>
          <h2>{copy.planYourTrip}</h2>
        </div>
        <span className="journey-planner-icon" aria-hidden>↗</span>
      </div>

      <form className="journey-form" onSubmit={handleSubmit}>
        <label>
          <span>{copy.origin}</span>
          <select value={originId} onChange={(event) => { setOriginId(event.target.value); setSubmitted(true); }}>
            {activeStations.map((station) => (
              <option key={station.id} value={station.id}>{station.name[language]} · {copy.line} {station.lineId.replace("line-", "")}</option>
            ))}
          </select>
        </label>
        <label>
          <span>{copy.destination}</span>
          <select value={destinationId} onChange={(event) => { setDestinationId(event.target.value); setSubmitted(true); }}>
            {activeStations.map((station) => (
              <option key={station.id} value={station.id}>{station.name[language]} · {copy.line} {station.lineId.replace("line-", "")}</option>
            ))}
          </select>
        </label>
        <label>
          <span>{copy.arriveBy}</span>
          <input type="time" value={arriveBy} onChange={(event) => { setArriveBy(event.target.value); setSubmitted(true); }} required />
        </label>
        <button type="submit">{copy.findJourney}</button>
      </form>

      <div className="journey-day-note">
        {holidayMode ? copy.holidayScheduleUsed : copy.regularScheduleUsed}
      </div>

      {originId === destinationId ? (
        <p className="journey-empty">{copy.chooseDifferentStations}</p>
      ) : options.length > 0 ? (
        <div className="journey-results">
          <div className="journey-results-heading">
            <strong>{copy.journeySuggestions}</strong>
            <small>{copy.latestDepartureFirst}</small>
          </div>
          {options.map((option, index) => (
            <JourneyOptionCard
              key={`${option.departureSeconds}-${option.legs.map((leg) => leg.trainId).join("-")}`}
              option={option}
              stations={stations}
              language={language}
              index={index}
            />
          ))}
        </div>
      ) : (
        <p className="journey-empty">{copy.noJourneyFound}</p>
      )}

      <p className="journey-disclaimer">{copy.journeyEstimateNote}</p>
    </section>
  );
}
