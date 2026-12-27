import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../../services/api";
import "./ScheduleCallPanel.css";

interface ScheduledCall {
  id: string;
  meetUrl: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  scheduler: {
    id: string;
    name: string;
  };
}

interface ScheduleCallPanelProps {
  otherUserId: string;
  otherUserName: string;
}

const localDateTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);

const formatCallTime = (call: ScheduledCall) =>
  new Intl.DateTimeFormat(undefined, {
    timeZone: call.timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(call.startsAt));

const ScheduleCallPanel = ({
  otherUserId,
  otherUserName,
}: ScheduleCallPanelProps) => {
  const [calls, setCalls] = useState<ScheduledCall[]>([]);
  const [startsAt, setStartsAt] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    let cancelled = false;

    const loadCalls = async () => {
      try {
        const upcomingCalls = await api<ScheduledCall[]>(
          `/calls/${encodeURIComponent(otherUserId)}`
        );
        if (!cancelled) setCalls(upcomingCalls);
      } catch (error) {
        console.error("Failed to load scheduled calls:", error);
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "Could not load scheduled calls."
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    setIsLoading(true);
    setLoadError("");
    void loadCalls();
    return () => {
      cancelled = true;
    };
  }, [otherUserId]);

  const handleSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError("");
    setSuccessMessage("");

    const startDate = new Date(startsAt);
    if (!startsAt || startDate.getTime() <= Date.now()) {
      setSubmitError("Choose a date and time in the future.");
      return;
    }

    try {
      setIsSubmitting(true);
      const call = await api<ScheduledCall>(
        `/calls/${encodeURIComponent(otherUserId)}`,
        {
          method: "POST",
          body: JSON.stringify({
            startsAt: startDate.toISOString(),
            timeZone,
          }),
        }
      );
      setCalls((current) =>
        [...current, call].sort(
          (first, second) =>
            new Date(first.startsAt).getTime() -
            new Date(second.startsAt).getTime()
        )
      );
      setStartsAt("");
      setSuccessMessage(`Google Meet call scheduled with ${otherUserName}.`);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not schedule the call."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="schedule-call">
      <section className="schedule-call__form-card">
        <div>
          <p className="schedule-call__eyebrow">Plan a check-in</p>
          <h3>Schedule a call</h3>
          <p className="schedule-call__description">
            Pick a time in your local time zone. A 60-minute Google Meet
            invitation will be sent to you and {otherUserName}.
          </p>
        </div>

        <form className="schedule-call__form" onSubmit={handleSchedule}>
          <label htmlFor="schedule-call-start">
            Date and time
            <input
              id="schedule-call-start"
              type="datetime-local"
              min={localDateTime(new Date())}
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              required
            />
          </label>
          <p className="schedule-call__timezone">Time zone: {timeZone}</p>
          {submitError && (
            <p className="schedule-call__error" role="alert">
              {submitError}
            </p>
          )}
          {successMessage && (
            <p className="schedule-call__success" role="status">
              {successMessage}
            </p>
          )}
          <button
            className="schedule-call__submit"
            type="submit"
            disabled={isSubmitting || !startsAt}
          >
            {isSubmitting ? "Scheduling..." : "Create Meet invitation"}
          </button>
        </form>
      </section>

      <section className="schedule-call__upcoming" aria-live="polite">
        <div className="schedule-call__upcoming-heading">
          <h3>Upcoming calls</h3>
          <span>{calls.length}</span>
        </div>
        {isLoading ? (
          <p className="schedule-call__empty" role="status">Loading scheduled calls...</p>
        ) : loadError ? (
          <p className="schedule-call__error" role="alert">{loadError}</p>
        ) : calls.length === 0 ? (
          <p className="schedule-call__empty">
            No upcoming calls yet. Schedule one to get started.
          </p>
        ) : (
          <ul className="schedule-call__list">
            {calls.map((call) => (
              <li className="schedule-call__item" key={call.id}>
                <div>
                  <strong>{formatCallTime(call)}</strong>
                  <p>
                    Scheduled by {call.scheduler.name} · 60 minutes
                  </p>
                </div>
                <a
                  className="schedule-call__join"
                  href={call.meetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Join Meet
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default ScheduleCallPanel;
