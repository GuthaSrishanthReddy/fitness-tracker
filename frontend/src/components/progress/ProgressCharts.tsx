import { useEffect, useMemo, useState } from "react";
import { fetchProgress } from "../../services/progress.service";
import type { ProgressRecord } from "../../types/progress.types";
import { isInProgressPeriod, type ProgressPeriod } from "./progressPeriod";
import "./ProgressCharts.css";

const metrics = [
  { key: "weight", label: "Weight", unit: "kg" },
  { key: "waistCircumference", label: "Waist", unit: "cm" },
  { key: "restingHeartRate", label: "Resting heart rate", unit: "bpm" },
  { key: "sleepHours", label: "Sleep", unit: "hours" },
  { key: "bodyFat", label: "Body fat", unit: "%" },
  { key: "muscleMass", label: "Muscle mass", unit: "kg" },
] as const;

type Metric = typeof metrics[number];
type Point = { id: string; date: Date; time: number; value: number };

const dateLabel = (date: Date) => date.toLocaleDateString(undefined, {
  year: "numeric", month: "short", day: "numeric",
});

const ProgressCharts = ({ period }: { period: ProgressPeriod }) => {
  const [history, setHistory] = useState<ProgressRecord[]>([]);
  const [metric, setMetric] = useState<Metric>(metrics[0]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetchProgress().then((data) => {
      if (active) setHistory(data);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : "Could not load your progress.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  const points = useMemo<Point[]>(() => history.flatMap((record) => {
    const value = record[metric.key];
    const time = new Date(record.createdAt).getTime();
    return typeof value === "number" && Number.isFinite(value) && isInProgressPeriod(time, period)
      ? [{ id: record.id, value, time, date: new Date(time) }]
      : [];
  }).sort((a, b) => a.time - b.time), [history, metric, period]);

  const graph = useMemo(() => {
    if (!points.length) return null;
    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = max === min ? Math.max(Math.abs(max) * 0.05, 1) : (max - min) * 0.15;
    const lower = min - padding;
    const upper = max + padding;
    const start = points[0].time;
    const end = points[points.length - 1].time;
    const x = (time: number) => end === start ? 360 : 64 + ((time - start) / (end - start)) * 592;
    const y = (value: number) => 196 - ((value - lower) / (upper - lower)) * 158;
    return {
      positioned: points.map((point) => ({ ...point, x: x(point.time), y: y(point.value) })),
      labels: [upper, (upper + lower) / 2, lower],
    };
  }, [points]);

  const latest = points[points.length - 1];
  const first = points[0];
  const change = points.length > 1 ? latest.value - first.value : null;

  return (
    <section className="progress-charts" aria-labelledby="progress-charts-title">
      <div className="progress-charts__heading">
        <div>
          <p className="progress-charts__eyebrow">Your history</p>
          <h3 id="progress-charts-title">Progress over time</h3>
          <p>Explore your recorded measurements and habits.</p>
        </div>
      </div>

      <div className="progress-charts__metrics" aria-label="Choose a measurement">
        {metrics.map((option) => (
          <button
            key={option.key}
            type="button"
            className={metric.key === option.key ? "is-active" : ""}
            aria-pressed={metric.key === option.key}
            onClick={() => setMetric(option)}
          >{option.label}</button>
        ))}
      </div>

      {loading ? <p className="progress-charts__state" role="status">Loading your progress…</p> : error ? (
        <div className="progress-charts__state" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      ) : !graph || !latest ? (
        <p className="progress-charts__state">No {metric.label.toLowerCase()} measurements in this period. Choose another period or add a check-in.</p>
      ) : (
        <>
          <div className="progress-charts__summary">
            <div><span>Latest {metric.label.toLowerCase()}</span><strong>{latest.value} <small>{metric.unit}</small></strong></div>
            <div><span>Change since first in period</span><strong>{change === null ? "—" : `${change > 0 ? "+" : ""}${Number(change.toFixed(2))} ${metric.unit}`}</strong></div>
            <div><span>Measurements</span><strong>{points.length}</strong></div>
          </div>
          <div className="progress-charts__plot">
            <svg viewBox="0 0 720 230" role="img" aria-label={`${metric.label} over time, ${points.length} measurement${points.length === 1 ? "" : "s"}. Exact values are in the table below.`}>
              {graph.labels.map((label, index) => {
                const y = 38 + index * 79;
                return <g key={index}>
                  <line x1="64" x2="656" y1={y} y2={y} className="progress-charts__grid-line" />
                  <text x="55" y={y + 4} textAnchor="end" className="progress-charts__axis">{Number(label.toFixed(2))}</text>
                </g>;
              })}
              {graph.positioned.length > 1 && (
                <polyline points={graph.positioned.map((point) => `${point.x},${point.y}`).join(" ")} className="progress-charts__line" />
              )}
              {graph.positioned.map((point) => (
                <circle key={point.id} cx={point.x} cy={point.y} r="5" className="progress-charts__point">
                  <title>{point.date.toLocaleString()}: {point.value} {metric.unit}</title>
                </circle>
              ))}
              <text x="64" y="222" textAnchor="start" className="progress-charts__axis">{dateLabel(first.date)}</text>
              {first.time !== latest.time && <text x="656" y="222" textAnchor="end" className="progress-charts__axis">{dateLabel(latest.date)}</text>}
            </svg>
          </div>
          {points.length === 1 && <p className="progress-charts__note">Add another check-in to see a trend.</p>}
          <p className="progress-charts__note">Each point is a saved check-in. Unchanged measurements may be carried forward from your previous entry.</p>
          <details className="progress-charts__details">
            <summary>View measurement history</summary>
            <div className="progress-charts__table-wrap">
              <table>
                <caption>{metric.label} measurements</caption>
                <thead><tr><th scope="col">Date and time</th><th scope="col">{metric.label} ({metric.unit})</th></tr></thead>
                <tbody>{[...points].reverse().map((point) => (
                  <tr key={point.id}><td>{point.date.toLocaleString()}</td><td>{point.value}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
};

export default ProgressCharts;
