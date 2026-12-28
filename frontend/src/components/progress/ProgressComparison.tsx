import { useEffect, useMemo, useState } from "react";
import { fetchProgress } from "../../services/progress.service";
import type { ProgressRecord } from "../../types/progress.types";
import { isInProgressPeriod, type ProgressPeriod } from "./progressPeriod";
import "./ProgressComparison.css";

const metrics = [
  { key: "weight", label: "Weight", unit: "kg" },
  { key: "waistCircumference", label: "Waist", unit: "cm" },
  { key: "bodyFat", label: "Body fat", unit: "%" },
  { key: "muscleMass", label: "Muscle mass", unit: "kg" },
  { key: "restingHeartRate", label: "Resting heart rate", unit: "bpm" },
  { key: "sleepHours", label: "Sleep", unit: "hours" },
  { key: "proteinIntake", label: "Protein intake", unit: "g" },
  { key: "cardioMinutes", label: "Cardio", unit: "min" },
  { key: "stressLevel", label: "Stress level", unit: "/ 5" },
  { key: "workoutFrequency", label: "Workout frequency", unit: "per week" },
  { key: "workoutDuration", label: "Workout duration", unit: "min" },
] as const;

type MetricKey = typeof metrics[number]["key"];
type Point = { id: string; date: Date; x: number; y: number };

const bounds = (values: number[]) => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = max === min ? Math.max(Math.abs(max) * 0.05, 1) : (max - min) * 0.1;
  return { min: min - padding, max: max + padding };
};

const tick = (value: number) => Number(value.toPrecision(4)).toLocaleString();

const ProgressComparison = ({ period }: { period: ProgressPeriod }) => {
  const [history, setHistory] = useState<ProgressRecord[]>([]);
  const [xKey, setXKey] = useState<MetricKey>("sleepHours");
  const [yKey, setYKey] = useState<MetricKey>("restingHeartRate");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetchProgress().then((records) => {
      if (active) setHistory(records);
    }).catch((err: unknown) => {
      if (active) setError(err instanceof Error ? err.message : "Could not load your check-ins.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt]);

  const xMetric = metrics.find((metric) => metric.key === xKey)!;
  const yMetric = metrics.find((metric) => metric.key === yKey)!;
  const points = useMemo<Point[]>(() => history.flatMap((record) => {
    const x = record[xKey];
    const y = record[yKey];
    const date = new Date(record.createdAt);
    return typeof x === "number" && Number.isFinite(x) &&
      typeof y === "number" && Number.isFinite(y) && isInProgressPeriod(date.getTime(), period)
      ? [{ id: record.id, date, x, y }]
      : [];
  }).sort((a, b) => a.date.getTime() - b.date.getTime()), [history, xKey, yKey, period]);

  const chart = useMemo(() => {
    if (!points.length) return null;
    const xBounds = bounds(points.map((point) => point.x));
    const yBounds = bounds(points.map((point) => point.y));
    const xAt = (value: number) => 82 + ((value - xBounds.min) / (xBounds.max - xBounds.min)) * 564;
    const yAt = (value: number) => 245 - ((value - yBounds.min) / (yBounds.max - yBounds.min)) * 205;
    return {
      points: points.map((point) => ({ ...point, cx: xAt(point.x), cy: yAt(point.y) })),
      xTicks: [xBounds.min, (xBounds.min + xBounds.max) / 2, xBounds.max],
      yTicks: [yBounds.max, (yBounds.min + yBounds.max) / 2, yBounds.min],
    };
  }, [points]);

  return (
    <section className="progress-comparison" aria-labelledby="progress-comparison-title">
      <p className="progress-comparison__eyebrow">Explore your check-ins</p>
      <h3 id="progress-comparison-title">Compare two measurements</h3>
      <p className="progress-comparison__intro">See how two values appear together in the same check-in.</p>

      <div className="progress-comparison__controls">
        <label>
          <span>Horizontal axis (X)</span>
          <select value={xKey} onChange={(event) => {
            const next = event.target.value as MetricKey;
            if (next === yKey) setYKey(xKey);
            setXKey(next);
          }}>
            {metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label} ({metric.unit})</option>)}
          </select>
        </label>
        <label>
          <span>Vertical axis (Y)</span>
          <select value={yKey} onChange={(event) => {
            const next = event.target.value as MetricKey;
            if (next === xKey) setXKey(yKey);
            setYKey(next);
          }}>
            {metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label} ({metric.unit})</option>)}
          </select>
        </label>
      </div>

      {loading ? <p className="progress-comparison__state" role="status">Loading check-ins…</p> : error ? (
        <div className="progress-comparison__state" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
        </div>
      ) : !chart ? (
        <p className="progress-comparison__state">No check-ins in this period have both {xMetric.label.toLowerCase()} and {yMetric.label.toLowerCase()}. Choose another period or add a check-in with both values.</p>
      ) : (
        <>
          <p className="progress-comparison__count">{points.length} paired check-in{points.length === 1 ? "" : "s"}</p>
          <div className="progress-comparison__plot">
            <svg viewBox="0 0 720 315" role="img" aria-label={`${yMetric.label} compared with ${xMetric.label} across ${points.length} check-in${points.length === 1 ? "" : "s"}. Exact values are in the table below.`}>
              {chart.yTicks.map((value, index) => {
                const y = 40 + index * 102.5;
                return <g key={index}><line x1="82" x2="646" y1={y} y2={y} className="progress-comparison__grid" /><text x="72" y={y + 4} textAnchor="end" className="progress-comparison__axis">{tick(value)}</text></g>;
              })}
              {chart.xTicks.map((value, index) => {
                const x = 82 + index * 282;
                return <g key={index}><line x1={x} x2={x} y1="40" y2="245" className="progress-comparison__grid" /><text x={x} y="267" textAnchor="middle" className="progress-comparison__axis">{tick(value)}</text></g>;
              })}
              {chart.points.map((point) => (
                <circle key={point.id} cx={point.cx} cy={point.cy} r="6" className="progress-comparison__point">
                  <title>{point.date.toLocaleString()}: {xMetric.label} {point.x} {xMetric.unit}; {yMetric.label} {point.y} {yMetric.unit}</title>
                </circle>
              ))}
              <text x="364" y="299" textAnchor="middle" className="progress-comparison__axis-title">{xMetric.label} ({xMetric.unit})</text>
              <text x="17" y="143" textAnchor="middle" transform="rotate(-90 17 143)" className="progress-comparison__axis-title">{yMetric.label} ({yMetric.unit})</text>
            </svg>
          </div>
          <p className="progress-comparison__note">Each dot is one check-in; overlapping dots can represent multiple check-ins. A pattern does not establish cause and effect. Unchanged values may have been carried forward from a previous entry.</p>
          {points.length === 1 && <p className="progress-comparison__note">Add more check-ins to compare how these measurements vary.</p>}
          <details className="progress-comparison__details">
            <summary>View paired check-ins</summary>
            <div className="progress-comparison__table-wrap">
              <table>
                <caption>{yMetric.label} and {xMetric.label} from the same check-in</caption>
                <thead><tr><th scope="col">Date and time</th><th scope="col">{xMetric.label} ({xMetric.unit})</th><th scope="col">{yMetric.label} ({yMetric.unit})</th></tr></thead>
                <tbody>{[...points].reverse().map((point) => <tr key={point.id}><td>{point.date.toLocaleString()}</td><td>{point.x}</td><td>{point.y}</td></tr>)}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
};

export default ProgressComparison;
