import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ChatLauncher from "../../components/messaging/ChatLauncher";
import { fetchTrainerUserProfile, type TrainerVisibleUserProfile } from "../../services/trainer.service";
import "./TrainerUserProfile.css";

const displayValue = (value?: string | null) => value
  ? value.toLowerCase().split("_").map((word) => word[0]?.toUpperCase() + word.slice(1)).join(" ")
  : "Not set";

const TrainerUserProfile = () => {
  const { userId } = useParams();
  const [profile, setProfile] = useState<TrainerVisibleUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!userId) {
      setError("User not found.");
      setLoading(false);
      return;
    }
    void fetchTrainerUserProfile(userId).then((data) => {
      if (active) setProfile(data);
    }).catch((requestError) => {
      if (active) setError(requestError instanceof Error ? requestError.message : "Unable to load this user profile.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  const latest = useMemo(() => profile?.progressHistory[0] ?? null, [profile]);
  const user = profile?.user;

  if (loading) return <main className="trainer-user-profile trainer-user-profile--state">Loading member profile…</main>;
  if (error || !profile || !user) {
    return (
      <main className="trainer-user-profile trainer-user-profile--state">
        <p role="alert">{error || "User not found."}</p>
        <Link to="/trainer/explore-clients">Back to clients</Link>
      </main>
    );
  }

  return (
    <main className="trainer-user-profile">
      <Link className="trainer-user-profile__back" to={profile.assignment ? "/trainer/clients" : "/trainer/explore-clients"}>
        ← Back to {profile.assignment ? "my clients" : "explore clients"}
      </Link>
      <section className="trainer-user-profile__hero">
        <div className="trainer-user-profile__identity">
          <span className="trainer-user-profile__avatar" aria-hidden="true">
            {user.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}
          </span>
          <div>
            <p className="trainer-user-profile__eyebrow">Member profile</p>
            <h1>{user.name}</h1>
            <p className="trainer-user-profile__email">{user.email}</p>
          </div>
        </div>
        <div className="trainer-user-profile__actions">
          {profile.assignment && <span className="trainer-user-profile__badge">Your client</span>}
          <ChatLauncher otherUserId={user.id} otherUserName={user.name} buttonLabel="Message" canSchedule={Boolean(profile.assignment)} />
        </div>
      </section>

      <section className="trainer-user-profile__grid" aria-label="Fitness profile">
        <article className="trainer-user-profile__card">
          <span>Fitness goal</span><strong>{displayValue(user.fitnessGoal)}</strong>
        </article>
        <article className="trainer-user-profile__card">
          <span>Experience level</span><strong>{displayValue(user.fitnessLevel)}</strong>
        </article>
        <article className="trainer-user-profile__card">
          <span>Preferred activity</span><strong>{displayValue(user.activityType)}</strong>
        </article>
        <article className="trainer-user-profile__card">
          <span>Member since</span><strong>{new Date(user.createdAt).toLocaleDateString()}</strong>
        </article>
      </section>

      {profile.assignment ? (
        <section className="trainer-user-profile__panel">
          <div className="trainer-user-profile__section-heading">
            <div><p className="trainer-user-profile__eyebrow">Coaching progress</p><h2>Latest check-in</h2></div>
            <span>Assigned {new Date(profile.assignment.createdAt).toLocaleDateString()}</span>
          </div>
          {latest ? (
            <>
              <p className="trainer-user-profile__date">{new Date(latest.createdAt).toLocaleString()}</p>
              <div className="trainer-user-profile__stats">
                <div><span>Weight</span><strong>{latest.weight ?? "—"} kg</strong></div>
                <div><span>Waist</span><strong>{latest.waistCircumference ?? "—"} cm</strong></div>
                <div><span>Resting heart rate</span><strong>{latest.restingHeartRate ?? "—"} bpm</strong></div>
                <div><span>Sleep</span><strong>{latest.sleepHours ?? "—"} hrs</strong></div>
                <div><span>Protein</span><strong>{latest.proteinIntake ?? "—"} g</strong></div>
                <div><span>Cardio</span><strong>{latest.cardioMinutes ?? "—"} min</strong></div>
                <div><span>Stress</span><strong>{latest.stressLevel ?? "—"} / 5</strong></div>
                <div><span>Check-ins</span><strong>{profile.progressHistory.length}</strong></div>
              </div>
            </>
          ) : <p className="trainer-user-profile__empty">This client has not added a check-in yet.</p>}
        </section>
      ) : (
        <section className="trainer-user-profile__panel trainer-user-profile__panel--notice">
          <h2>Not your client yet</h2>
          <p>This member’s detailed progress is private. Their check-ins will appear here if they join your coaching roster.</p>
        </section>
      )}

      {profile.assignment && profile.progressHistory.length > 1 && (
        <section className="trainer-user-profile__panel">
          <div className="trainer-user-profile__section-heading">
            <div><p className="trainer-user-profile__eyebrow">Recent activity</p><h2>Check-in history</h2></div>
          </div>
          <div className="trainer-user-profile__history">
            {profile.progressHistory.slice(1).map((entry) => (
              <article key={entry.id}>
                <strong>{new Date(entry.createdAt).toLocaleDateString()}</strong>
                <span>{entry.weight ?? "—"} kg</span>
                <span>{entry.sleepHours ?? "—"} hrs sleep</span>
                <span>{entry.cardioMinutes ?? "—"} min cardio</span>
                {entry.notes && <p>{entry.notes}</p>}
              </article>
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

export default TrainerUserProfile;
