import { useState } from "react";
import { Link } from "react-router-dom";
import { fetchProgressInsights } from "../../services/progress.service";
import type { InsightResponse } from "../../types/progress.types";
import ProgressInsights from "../../components/progress/ProgressInsights";
import ProgressCharts from "../../components/progress/ProgressCharts";
import "./MyProgress.css";

const MyProgress = () => {
  const [insights, setInsights] = useState<InsightResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

      <ProgressCharts />
    </div>
  );
};

export default MyProgress;

