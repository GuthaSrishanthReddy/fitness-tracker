import type { AuthUser } from "../../types/auth.types";
import "./ProfilePicker.css";

interface ProfilePickerProps {
  profiles: AuthUser[];
  onSelect: (profile: AuthUser) => void;
  onLogout: () => void;
}

const groups = [
  { role: "USER", label: "User" },
  { role: "TRAINER", label: "Trainer" },
] as const;

export default function ProfilePicker({ profiles, onSelect, onLogout }: ProfilePickerProps) {
  return (
    <section className="profile-picker" aria-labelledby="profile-picker-title">
      <header className="profile-picker__header">
        <div>
          <h1 id="profile-picker-title">Choose a profile</h1>
          <p>Signed in as {profiles[0]?.email}</p>
        </div>
        <button type="button" className="profile-picker__logout" onClick={onLogout}>
          Sign out
        </button>
      </header>

      <div className="profile-picker__groups">
        {groups.map(({ role, label }) => {
          const entries = profiles.filter((profile) => profile.role === role);
          if (!entries.length) return null;

          return (
            <section className="profile-picker__group" key={role}>
              <h2>{entries.length === 1 ? label : `${label}s`} ({entries.length})</h2>
              <ul>
                {entries.map((profile) => {
                  const duplicate = entries.some(
                    (other) => other.id !== profile.id && other.name === profile.name
                  );
                  const name = duplicate ? `${profile.name} · ${profile.id.slice(-6)}` : profile.name;
                  return (
                    <li key={profile.id}>
                      <button
                        type="button"
                        className="profile-picker__choice"
                        aria-label={`${name}, ${label}`}
                        onClick={() => onSelect(profile)}
                      >
                        <span className="profile-picker__initial" aria-hidden="true">
                          {Array.from(profile.name.trim())[0]?.toUpperCase()}
                        </span>
                        <bdi>{name}</bdi>
                        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                          <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                        </svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
