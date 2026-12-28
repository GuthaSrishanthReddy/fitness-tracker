import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchProgressInsights } from "../../services/progress.service";
import type { InsightResponse } from "../../types/progress.types";
import ProgressInsights from "../../components/progress/ProgressInsights";
import ProgressCharts from "../../components/progress/ProgressCharts";
import ProgressComparison from "../../components/progress/ProgressComparison";
import { localDateStart, nextLocalDay, type ProgressPeriod } from "../../components/progress/progressPeriod";
import "./MyProgress.css";

const MyProgress = () => {
  const [insights, setInsights] = useState<InsightResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const dateError = period === "custom" && fromDate && toDate && fromDate > toDate
    ? "The start date must be on or before the end date."
    : "";
  const graphPeriod = useMemo<ProgressPeriod>(() => {
    if (period === "custom") {
      const start = localDateStart(fromDate);
      const lastDay = localDateStart(toDate);
      return { start, end: lastDay === null ? null : nextLocalDay(lastDay) };
    }
    if (period === "all") return { start: null, end: null };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = nextLocalDay(today.getTime());
    today.setDate(today.getDate() - (Number(period) - 1));
    return { start: today.getTime(), end };
  }, [period, fromDate, toDate]);

  const handleAnalyze = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchProgressInsights();
      setInsights(data);
    } catch (err: any) {
      setError(err?.message ?? "Failed to fetch insights.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="my-progress">
      <div className="my-progress__header">
        <div>
          <p className="my-progress__eyebrow">Your journey</p>
          <h2>My Progress</h2>
          <p className="my-progress__intro">Explore your trends and keep track of each check-in.</p>
        </div>
        <div className="my-progress__actions">
          <button className="my-progress__analyze-btn" onClick={handleAnalyze} disabled={loading}>
            {loading ? "Analyzing..." : "Analyze My Progress"}
          </button>
          <Link className="my-progress__update-btn" to="/user/progress/update">Add check-in</Link>
        </div>
      </div>

      {error && <p className="my-progress__error">{error}</p>}
      {insights && <ProgressInsights data={insights} />}

      <section className="my-progress__period" aria-label="Graph period">
        <label htmlFor="graph-period">Graph period</label>
        <select id="graph-period" value={period} onChange={(event) => setPeriod(event.target.value)}>
          <option value="all">All time</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
          <option value="365">Last 365 days</option>
          <option value="custom">Custom dates</option>
        </select>
        {period === "custom" && (
          <div className="my-progress__dates">
            <label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
            <label>To <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
          </div>
        )}
        <p>Applies to both graphs and their measurement tables.</p>
        {dateError && <p className="my-progress__error" role="alert">{dateError}</p>}
      </section>
      {!dateError && <>
        <ProgressCharts period={graphPeriod} />
        <ProgressComparison period={graphPeriod} />
      </>}
    </div>
  );
};

export default MyProgress;

