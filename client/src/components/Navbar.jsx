import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Avatar from "./Avatar";
import NotificationBell from "./NotificationBell";

export default function Navbar() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    // Hand-rolled rather than Bootstrap's Collapse. React owns className on
    // these nodes; Bootstrap's Collapse also writes it, and the two fight --
    // a re-render mid-transition resets the class and the menu snaps shut.
    // One piece of state avoids the whole category of problem.
    const [menuOpen, setMenuOpen] = useState(false);
    const navRef = useRef(null);

    const isStudent = user?.role === "student";

    // Navigating closes it, which is what a nav menu should do anyway.
    useEffect(() => {
        setMenuOpen(false);
    }, [location.pathname]);

    // Escape, and a tap anywhere outside. A menu that stays open when you tap
    // past it is the main way these feel broken on a phone.
    useEffect(() => {
        if (!menuOpen) return;

        const onKeyDown = (e) => {
            if (e.key === "Escape") setMenuOpen(false);
        };

        const onPointerDown = (e) => {
            if (!navRef.current?.contains(e.target)) setMenuOpen(false);
        };

        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown);

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [menuOpen]);

    const handleLogout = () => {
        logout();
        navigate("/login");
    };

    const homeLink = user
        ? user.role === "teacher"
        ? "/teacher"
        : "/student"
        : "/login";

    return (
        <nav className="navbar navbar-light px-3 sticky-top" ref={navRef}>
            <div className="d-flex align-items-center gap-3">
                <Link className="navbar-brand fw-bold mb-0" to={homeLink} style={{ fontFamily: "'Philosopher', serif", fontSize: "1.4rem" }}>
                    ClassSaga
                </Link>

                {/* Six links will not fit across a phone, and wrapping them
                    to a second row pushes the whole page down. Below md they
                    collapse behind the toggle instead. */}
                {user?.role === "student" && (
                    <button
                        type="button"
                        className="nav-burger d-md-none"
                        aria-expanded={menuOpen}
                        aria-controls="student-nav"
                        aria-label={menuOpen ? "Close menu" : "Open menu"}
                        onClick={() => setMenuOpen((open) => !open)}
                    >
                        <i className={`bi ${menuOpen ? "bi-x-lg" : "bi-list"}`} aria-hidden="true" />
                    </button>
                )}

                {user?.role === "student" && (
                    <div id="student-nav" className={`nav-links ${menuOpen ? "is-open" : ""}`}>
                        <Link className="nav-link" to="/student">
                            Dashboard
                        </Link>

                        <Link className="nav-link" to="/student/pet">
                            Pet
                        </Link>

                        <Link className="nav-link" to="/student/training">
                            Training
                        </Link>

                        <Link className="nav-link" to="/student/battle">
                            Battle
                        </Link>

                        <Link className="nav-link" to="/student/shop">
                            Shop
                        </Link>

                        <Link className="nav-link" to="/student/achievements">
                            Achievements
                        </Link>
                    </div>
                )}

                {user?.role === "teacher" && (
                    <div className="d-flex gap-4">
                        <Link className="nav-link" to="/teacher">
                            Dashboard
                        </Link>
                    </div>
                )}
            </div>

            {user && (
                <div className="d-flex align-items-center">
                    {isStudent && <NotificationBell />}

                    <Link
                        className="me-3 fw-semibold student-link d-flex align-items-center gap-2"
                        to="/settings"
                        title="Settings"
                    >
                        <Avatar species={user.avatar} name={user.name} size={32} />
                        {user.name}
                    </Link>

                    {user.role === "student" && (
                        <span className="me-3 text-muted">
                            Points: {user.points ?? 0}
                        </span>
                    )}

                    <button
                        className="btn btn-outline-danger btn-sm"
                        onClick={handleLogout}
                    >
                        Logout
                    </button>
                </div>
            )}
        </nav>
    );
}