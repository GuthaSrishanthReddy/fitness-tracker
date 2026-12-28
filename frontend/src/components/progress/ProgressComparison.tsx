import { useMemo, useState } from "react";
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

const format = (value: number) => value.toLocaleString(undefined, { maximumSignificantDigits: 15 });
const isDiscrete = (key: MetricKey) => key === "stressLevel" || key === "workoutFrequency";

type Bin = { label: string; matches: (value: number) => boolean };
const makeBins = (values: number[], discrete: boolean): Bin[] => {
  const unique = [...new Set(values)].sort((a, b) => a - b);
  if (discrete || unique.length <= 6) {
    return unique.map((value) => ({ label: format(value), matches: (candidate) => candidate === value }));
  }
  const min = unique[0];
  const max = unique[unique.length - 1];
  const size = (max - min) / 5;
  const rawEdges = Array.from({ length: 6 }, (_, index) => index === 5 ? max : min + index * size);
  const roundedEdges = rawEdges.map((edge, index) => index === 0 || index === 5 ? edge : Number(edge.toPrecision(8)));
  const edges = roundedEdges.every((edge, index) => index === 0 || edge > roundedEdges[index - 1])
    ? roundedEdges : rawEdges;
  return Array.from({ length: 5 }, (_, index) => {
    const start = edges[index];
    const end = edges[index + 1];
    return {
      label: `[${format(start)}, ${format(end)}${index === 4 ? "]" : ")"}`,
      matches: (value: number) => value >= start && (index === 4 ? value <= end : value < end),
    };
  });
};

interface Props {
  period: ProgressPeriod;
  history: ProgressRecord[];
  loading: boolean;
  error: string;
  onRetry: () => void;
}

const ProgressComparison = ({ period, history, loading, error, onRetry }: Props) => {
  const [xKey, setXKey] = useState<MetricKey>("sleepHours");
  const [yKey, setYKey] = useState<MetricKey>("restingHeartRate");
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
    if (points.length <= 1) return null;
    const xDiscrete = isDiscrete(xKey);
    const yDiscrete = isDiscrete(yKey);
    if (xDiscrete !== yDiscrete) {
      const groupAxis = xDiscrete ? "x" : "y";
      const valueAxis = xDiscrete ? "y" : "x";
      const groups = [...new Set(points.map((point) => point[groupAxis]))].sort((a, b) => a - b)
        .map((value) => {
          const group = points.filter((point) => point[groupAxis] === value);
          return { value, count: group.length, mean: group.reduce((sum, point) => sum + point[valueAxis], 0) / group.length };
        });
      const min = Math.min(0, ...groups.map((group) => group.mean));
      const max = Math.max(0, ...groups.map((group) => group.mean));
      return { type: "bars" as const, groupAxis, groups, min, max };
    }
    const xBins = makeBins(points.map((point) => point.x), xDiscrete);
    const yBins = makeBins(points.map((point) => point.y), yDiscrete).reverse();
    const cells = yBins.map((y) => xBins.map((x) => points.filter((point) => x.matches(point.x) && y.matches(point.y)).length));
    return { type: "heatmap" as const, xBins, yBins, cells, max: Math.max(...cells.flat()) };
  }, [points, xKey, yKey]);

  return (
    <section className="progress-comparison" aria-labelledby="progress-comparison-title">
      <p className="progress-comparison__eyebrow">Explore your check-ins</p>
      <h3 id="progress-comparison-title">Compare two measurements</h3>
      <p className="progress-comparison__intro">See how two values appear together in the same check-in.</p>

      <div className="progress-comparison__controls">
        <label>
          <span>X measurement</span>
          <select value={xKey} onChange={(event) => {
            const next = event.target.value as MetricKey;
            if (next === yKey) setYKey(xKey);
            setXKey(next);
          }}>
            {metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label} ({metric.unit})</option>)}
          </select>
        </label>
        <label>
          <span>Y measurement</span>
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
          <button type="button" onClick={onRetry}>Try again</button>
        </div>
      ) : points.length === 0 ? (
        <p className="progress-comparison__state">No check-ins in this period have both {xMetric.label.toLowerCase()} and {yMetric.label.toLowerCase()}. Choose another period or add a check-in with both values.</p>
      ) : (
        <>
          <p className="progress-comparison__count">{points.length} paired check-in{points.length === 1 ? "" : "s"}</p>
          {points.length === 1 ? (
            <div className="progress-comparison__single">
              <p>One paired check-in on {points[0].date.toLocaleDateString()}</p>
              <strong>{xMetric.label}: {format(points[0].x)} {xMetric.unit}</strong>
              <strong>{yMetric.label}: {format(points[0].y)} {yMetric.unit}</strong>
              <span>Add more check-ins to see a comparison.</span>
            </div>
          ) : chart?.type === "bars" ? (() => {
            const groupMetric = chart.groupAxis === "x" ? xMetric : yMetric;
            const valueMetric = chart.groupAxis === "x" ? yMetric : xMetric;
            const range = chart.max - chart.min || 1;
            const zero = ((0 - chart.min) / range) * 100;
            return (
              <div className="progress-comparison__bars">
                <p>Average {valueMetric.label.toLowerCase()} ({valueMetric.unit}), grouped by {groupMetric.label.toLowerCase()} ({groupMetric.unit})</p>
                <div className="progress-comparison__bar-axis"><span>{format(chart.min)}</span><span>{format(chart.max)}</span></div>
                {chart.groups.map((group) => {
                  const end = ((group.mean - chart.min) / range) * 100;
                  return (
                    <div className="progress-comparison__bar-row" key={group.value}>
                      <span className="progress-comparison__bar-label">{format(group.value)}</span>
                      <div className="progress-comparison__bar-track" aria-hidden="true">
                        <span className="progress-comparison__bar-zero" style={{ left: `${zero}%` }} />
                        <span className="progress-comparison__bar-fill" style={{ left: `${Math.min(zero, end)}%`, width: `${Math.abs(end - zero)}%` }} />
                      </div>
                      <span className="progress-comparison__bar-value">{format(Number(group.mean.toFixed(2)))} {valueMetric.unit} <small>({group.count} {group.count === 1 ? "check-in" : "check-ins"})</small></span>
                    </div>
                  );
                })}
                <p className="progress-comparison__note">Bars show the mean for each recorded {groupMetric.label.toLowerCase()} value; check-in counts show how many values contributed.</p>
              </div>
            );
          })() : chart?.type === "heatmap" ? (
            <div className="progress-comparison__heatmap-wrap">
              <p>Check-in frequency: {yMetric.label} ({yMetric.unit}) vs {xMetric.label} ({xMetric.unit})</p>
              <div className="progress-comparison__heatmap-scroll">
                <table className="progress-comparison__heatmap">
                  <caption>Number of check-ins for each pair of values or ranges. Stronger color shows more check-ins.</caption>
                  <thead><tr><th scope="col">{yMetric.label} ↓ / {xMetric.label} →</th>{chart.xBins.map((bin, i) => <th scope="col" key={i}>{bin.label}</th>)}</tr></thead>
                  <tbody>{chart.yBins.map((bin, row) => (
                    <tr key={row}><th scope="row">{bin.label}</th>{chart.cells[row].map((count, col) => (
                      <td key={col} className={count ? "has-count" : ""} style={{ backgroundColor: count ? `rgba(0, 190, 205, ${0.13 + (count / chart.max) * 0.58})` : undefined }}>
                        {count}
                      </td>
                    ))}</tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="progress-comparison__note">Numbers are check-in counts. Ranges include the first value and exclude the last; the final range includes both endpoints.</p>
            </div>
          ) : null}
          <p className="progress-comparison__note">A pattern does not establish cause and effect. Unchanged values may have been carried forward from a previous entry.</p>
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
