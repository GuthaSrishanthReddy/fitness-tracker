import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import ThemeToggle from "./ThemeToggle";

import "./Navbar.css";

const Navbar = () => {
  const { user, profiles, selectProfile, registrationEmail, logout } = useAuth();
  const home = !user ? "/" : user.role === "TRAINER" ? "/trainer/dashboard" : "/user/plan";

  return (
    <nav className="navbar">
      <Link to={home} className="navbar__logo">FitnessTracker</Link>

      <div className="navbar__links">
        {!user && profiles.length === 0 && !registrationEmail && (
          <>
            <Link to="/login">Login</Link>
            <Link to="/register">Sign up</Link>
          </>
        )}

        {user?.role === "USER" && (
          <>
            <Link to="/user/plan">Your Plan</Link>
            <Link to="/user/progress">Progress</Link>
            <Link to="/user/my-trainer">Assigned Trainer</Link>
            <Link to="/user/explore-trainers">Find Trainers</Link>
            <Link to="/user/inbox">Inbox</Link>
            <Link to="/user/profile">Profile</Link>
          </>
        )}

        {user?.role === "TRAINER" && (
          <>
            <Link to="/trainer/dashboard">Dashboard</Link>
            <Link to="/trainer/clients">My Clients</Link>
            <Link to="/trainer/inbox">Inbox</Link>
            <Link to="/trainer/explore-clients">Explore Clients</Link>
            <Link to="/trainer/history">My History</Link>
            <Link to="/trainer/profile">Profile</Link>
          </>
        )}

      </div>

      <div className="navbar__actions">
        <ThemeToggle />
        {user && profiles.length > 1 && (
          <button type="button" className="navbar__switch"
            title={user.name} onClick={() => selectProfile(null)}>
            <span>{user.name}</span>Switch profile
          </button>
        )}
        {user && <button type="button" onClick={logout}>Logout</button>}
      </div>
    </nav>
  );
};

export default Navbar;
