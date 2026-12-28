import { useMemo, useState } from "react";
import type { ProgressRecord } from "../../types/progress.types";
import { isInProgressPeriod, type ProgressPeriod } from "./progressPeriod";
import { metrics, comparisonVisual, type Metric, type MetricKey } from "./progressComparisonConfig";
import "./ProgressComparison.css";

type Point = { id: string; date: Date; x: number; y: number };

const format = (value: number) => value.toLocaleString(undefined, { maximumSignificantDigits: 6 });
const dateLabel = (date: Date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const isOrdinal = (key: MetricKey) => key === "stressLevel" || key === "workoutFrequency";

type PlotBounds = { min: number; max: number };
const makeBounds = (values: number[]): PlotBounds => {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = max === min ? Math.max(Math.abs(max) * 0.05, 1) : (max - min) * 0.12;
  return { min: min - padding, max: max + padding };
};

type TrendPlotProps = {
  points: Point[];
  first: Metric;
  second?: Metric;
  axis: "x" | "y";
  bounds: PlotBounds;
  secondBounds?: PlotBounds;
};

const TrendPlot = ({ points, first, second, axis, bounds, secondBounds }: TrendPlotProps) => {
  const start = points[0].date.getTime();
  const end = points[points.length - 1].date.getTime();
  const xAt = (time: number) => end === start ? 360 : 72 + ((time - start) / (end - start)) * 576;
  const yAt = (value: number, scale = bounds) => 150 - ((value - scale.min) / (scale.max - scale.min)) * 110;
  const path = (key: "x" | "y", scale = bounds) => points.map((point) => `${xAt(point.date.getTime())},${yAt(point[key], scale)}`).join(" ");
  const series = (key: "x" | "y") => {
    const scale = key === "y" && secondBounds ? secondBounds : bounds;
    return points.length === 1
      ? <line x1="352" x2="368" y1={yAt(points[0][key], scale)} y2={yAt(points[0][key], scale)} className={`progress-comparison__trend-line progress-comparison__trend-line--${key}`} />
      : <polyline points={path(key, scale)} className={`progress-comparison__trend-line progress-comparison__trend-line--${key}`} />;
  };
  return (
    <div className="progress-comparison__trend-card">
      <div className="progress-comparison__trend-label">
        <span className={`progress-comparison__legend-mark progress-comparison__legend-mark--${axis}`} aria-hidden="true" />
        <strong>{first.label}</strong><span>{first.unit}</span>
        {second && <><span className="progress-comparison__legend-mark progress-comparison__legend-mark--y" aria-hidden="true" /><strong>{second.label}</strong><span>{second.unit}</span></>}
      </div>
      <div className="progress-comparison__plot-scroll">
        <svg className="progress-comparison__trend-svg" viewBox="0 0 720 192" role="img" aria-label={`${first.label}${second ? ` and ${second.label}` : ""} over time. ${secondBounds ? `Left scale is ${first.unit}; right scale is ${second?.unit}.` : `Vertical scale in ${first.unit}.`} Exact paired values are in the table below.`}>
          {[bounds.max, (bounds.max + bounds.min) / 2, bounds.min].map((value, index) => {
            const y = 40 + index * 55;
            const secondValue = secondBounds ? [secondBounds.max, (secondBounds.max + secondBounds.min) / 2, secondBounds.min][index] : undefined;
            return <g key={index}><line x1="72" x2="648" y1={y} y2={y} className="progress-comparison__grid" /><text x="62" y={y + 4} textAnchor="end" className="progress-comparison__axis progress-comparison__axis--x">{format(value)}</text>{secondBounds && <text x="658" y={y + 4} textAnchor="start" className="progress-comparison__axis progress-comparison__axis--y">{format(secondValue!)}</text>}</g>;
          })}
          {series(axis)}
          {second && series("y")}
          <text x={start === end ? "360" : "72"} y="177" textAnchor={start === end ? "middle" : "start"} className="progress-comparison__axis">{dateLabel(points[0].date)}</text>
          {start !== end && <text x="648" y="177" textAnchor="end" className="progress-comparison__axis">{dateLabel(points[points.length - 1].date)}</text>}
        </svg>
      </div>
    </div>
  );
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
  const visual = comparisonVisual(xKey, yKey);
  const points = useMemo<Point[]>(() => history.flatMap((record) => {
    const x = record[xKey];
    const y = record[yKey];
    const date = new Date(record.createdAt);
    return typeof x === "number" && Number.isFinite(x) &&
      typeof y === "number" && Number.isFinite(y) && isInProgressPeriod(date.getTime(), period)
      ? [{ id: record.id, date, x, y }]
      : [];
  }).sort((a, b) => a.date.getTime() - b.date.getTime()), [history, xKey, yKey, period]);

  const groups = useMemo(() => {
    if (visual !== "grouped-averages") return [];
    const groupAxis = isOrdinal(xKey) ? "x" : "y";
    const valueAxis = groupAxis === "x" ? "y" : "x";
    return [...new Set(points.map((point) => point[groupAxis]))].sort((a, b) => a - b).map((value) => {
      const matching = points.filter((point) => point[groupAxis] === value);
      return { value, count: matching.length, mean: matching.reduce((sum, point) => sum + point[valueAxis], 0) / matching.length };
    });
  }, [points, visual, xKey]);

  const xValues = useMemo(() => [...new Set(points.map((point) => point.x))].sort((a, b) => a - b), [points]);
  const yValues = useMemo(() => [...new Set(points.map((point) => point.y))].sort((a, b) => b - a), [points]);
  const maxGroup = Math.max(0, ...groups.map((group) => group.mean));
  const minGroup = Math.min(0, ...groups.map((group) => group.mean));
  const groupRange = maxGroup - minGroup || 1;
  const groupZero = ((0 - minGroup) / groupRange) * 100;
  const groupMetric = isOrdinal(xKey) ? xMetric : yMetric;
  const averageMetric = isOrdinal(xKey) ? yMetric : xMetric;
  const maxCount = visual === "frequency-matrix"
    ? Math.max(1, ...xValues.flatMap((x) => yValues.map((y) => points.filter((point) => point.x === x && point.y === y).length)))
    : 1;

  return (
    <section className="progress-comparison" aria-labelledby="progress-comparison-title">
      <p className="progress-comparison__eyebrow">Explore your check-ins</p>
      <h3 id="progress-comparison-title">Compare two measurements</h3>
      <p className="progress-comparison__intro">Choose two measurements to explore values recorded in the same check-ins.</p>

      <div className="progress-comparison__controls">
        <label><span>X measurement</span><select value={xKey} onChange={(event) => {
          const next = event.target.value as MetricKey;
          if (next === yKey) setYKey(xKey);
          setXKey(next);
        }}>{metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label} ({metric.unit})</option>)}</select></label>
        <label><span>Y measurement</span><select value={yKey} onChange={(event) => {
          const next = event.target.value as MetricKey;
          if (next === xKey) setXKey(yKey);
          setYKey(next);
        }}>{metrics.map((metric) => <option key={metric.key} value={metric.key}>{metric.label} ({metric.unit})</option>)}</select></label>
      </div>

      {loading ? <p className="progress-comparison__state" role="status">Loading check-ins…</p> : error ? (
        <div className="progress-comparison__state" role="alert"><p>{error}</p><button type="button" onClick={onRetry}>Try again</button></div>
      ) : points.length === 0 ? (
        <p className="progress-comparison__state">No check-ins in this period have both {xMetric.label.toLowerCase()} and {yMetric.label.toLowerCase()}. Choose another period or add a check-in with both values.</p>
      ) : (
        <>
          <div className="progress-comparison__summary">
            <div><span>Paired check-ins</span><strong>{points.length}</strong></div>
            <div><span>Latest {xMetric.label.toLowerCase()}</span><strong>{format(points[points.length - 1].x)} <small>{xMetric.unit}</small></strong></div>
            <div><span>Latest {yMetric.label.toLowerCase()}</span><strong>{format(points[points.length - 1].y)} <small>{yMetric.unit}</small></strong></div>
          </div>
          {(visual === "shared-trend" || visual === "aligned-trends") ? (
            <div className="progress-comparison__trends">
              <div className="progress-comparison__plot-heading">
                <strong>{xMetric.label} and {yMetric.label} over time</strong>
                <span>{visual === "shared-trend" ? `Both measurements use ${xMetric.unit}.` : "Both lines share the same check-in dates; left and right scales preserve each unit."}</span>
              </div>
              {visual === "shared-trend" ? (
                <TrendPlot points={points} first={xMetric} second={yMetric} axis="x" bounds={makeBounds(points.flatMap((point) => [point.x, point.y]))} />
              ) : (
                <TrendPlot
                  points={points}
                  first={xMetric}
                  second={yMetric}
                  axis="x"
                  bounds={makeBounds(points.map((point) => point.x))}
                  secondBounds={makeBounds(points.map((point) => point.y))}
                />
              )}
              <p className="progress-comparison__note">Horizontal axis: check-in date. Values come from the same check-ins; the lines do not show a cause and effect relationship.</p>
            </div>
          ) : visual === "grouped-averages" ? (
            <div className="progress-comparison__bars">
              <div className="progress-comparison__plot-heading"><strong>Average {averageMetric.label.toLowerCase()} by {groupMetric.label.toLowerCase()}</strong><span>Each bar summarizes check-ins with the same {groupMetric.label.toLowerCase()}.</span></div>
              <div className="progress-comparison__bar-axis"><span>{format(minGroup)} {averageMetric.unit}</span><span>{format(maxGroup)} {averageMetric.unit}</span></div>
              {groups.map((group) => {
                const end = ((group.mean - minGroup) / groupRange) * 100;
                return <div className="progress-comparison__bar-row" key={group.value}>
                  <span className="progress-comparison__bar-label">{format(group.value)} <small>{groupMetric.unit}</small></span>
                  <div className="progress-comparison__bar-track" aria-hidden="true"><span className="progress-comparison__bar-zero" style={{ left: `${groupZero}%` }} /><span className="progress-comparison__bar-fill" style={{ left: `${Math.min(groupZero, end)}%`, width: `${Math.abs(end - groupZero)}%` }} /></div>
                  <span className="progress-comparison__bar-value">{format(group.mean)} {averageMetric.unit}<small>{group.count} {group.count === 1 ? "check-in" : "check-ins"}</small></span>
                </div>;
              })}
              <p className="progress-comparison__note">Bars show the mean; counts show how many check-ins contributed. Averages do not establish cause and effect.</p>
            </div>
          ) : (
            <div className="progress-comparison__matrix-wrap">
              <div className="progress-comparison__plot-heading"><strong>Check-ins by {xMetric.label.toLowerCase()} and {yMetric.label.toLowerCase()}</strong><span>Each cell counts check-ins with that pair of values.</span></div>
              <div className="progress-comparison__table-wrap">
                <table className="progress-comparison__matrix">
                  <caption>Number of paired check-ins. Stronger color indicates more check-ins.</caption>
                  <thead><tr><th scope="col">{yMetric.label} ({yMetric.unit}) ↓ / {xMetric.label} ({xMetric.unit}) →</th>{xValues.map((value) => <th scope="col" key={value}>{format(value)}</th>)}</tr></thead>
                  <tbody>{yValues.map((y) => <tr key={y}><th scope="row">{format(y)}</th>{xValues.map((x) => {
                    const count = points.filter((point) => point.x === x && point.y === y).length;
                    return <td key={x} className={count ? "has-count" : ""} style={{ backgroundColor: count ? `rgba(0, 170, 190, ${0.13 + (count / maxCount) * 0.5})` : undefined }}>{count}</td>;
                  })}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
          {points.length === 1 && <p className="progress-comparison__note">One paired check-in is shown. Add more to see how the measurements vary.</p>}
          <p className="progress-comparison__note">Unchanged values may have been carried forward from a previous entry.</p>
          <details className="progress-comparison__details"><summary>View paired check-ins</summary><div className="progress-comparison__table-wrap"><table>
            <caption>{yMetric.label} and {xMetric.label} from the same check-in</caption>
            <thead><tr><th scope="col">Date and time</th><th scope="col">{xMetric.label} ({xMetric.unit})</th><th scope="col">{yMetric.label} ({yMetric.unit})</th></tr></thead>
            <tbody>{[...points].reverse().map((point) => <tr key={point.id}><td>{point.date.toLocaleString()}</td><td>{point.x}</td><td>{point.y}</td></tr>)}</tbody>
          </table></div></details>
        </>
      )}
    </section>
  );
};

export default ProgressComparison;
