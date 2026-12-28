import ProgressUpdateForm from "../../components/progress/ProgressUpdateForm";
import { Link } from "react-router-dom";
import "./UpdateProgress.css";

const UpdateProgress = () => {
  return (
    <main className="progress-checkin-page">
      <Link className="progress-checkin-page__back" to="/user/progress">← Back to progress</Link>
      <div className="progress-checkin-page__intro">
        <p className="progress-checkin-page__eyebrow">Your journey</p>
        <h1>Log a check-in</h1>
        <p>Add your measurements and habits to see how they change over time.</p>
      </div>
      <ProgressUpdateForm title="Your measurements" />
    </main>
  );
};

export default UpdateProgress;
