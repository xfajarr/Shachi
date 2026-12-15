import { NavLink } from "react-router";

const tabs = [
  { path: "/races", label: "Races" },
  { path: "/duels", label: "Duels" },
  { path: "/portfolio", label: "My pod" },
];

function OrcaBadge({ index }: { index: number }) {
  return (
    <svg className="nav-badge" viewBox="0 0 32 32" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {index === 0 ? (
        <>
          <path d="M9 23V6h15v10H9" fill="#ecf4ff" stroke="#ecf4ff" />
          <path d="M10 7h4v4h-4zm8 0h5v4h-5zm-4 4h4v4h-4z" fill="#365482" />
          <path d="M9 18v5" stroke="#ecf4ff" strokeWidth="2" />
        </>
      ) : index === 1 ? (
        <>
          <path d="M5 22c1-6 4-11 8-13-1 6 0 10 2 13Z" fill="#ecf4ff" />
          <path d="M27 22c-1-6-4-11-8-13 1 6 0 10-2 13Z" fill="#89a9df" />
          <path d="M16 4v4m-2-2h4" stroke="#6b9bff" />
        </>
      ) : (
        <>
          <path d="M8 18c-3-1-4-3-4-6 2 0 4 1 6 3 2-2 4-3 7-3l-1-5c3 1 5 3 6 6 4 1 6 3 6 6 0 2-3 4-8 4-6 0-9-1-12-5Z" fill="#365482" stroke="#89a9df" />
          <path d="M12 19c4 1 8 1 15-1v1c0 2-3 3-7 3-4 0-7-1-8-3Z" fill="#ecf4ff" />
          <ellipse cx="22" cy="16" rx="2.5" ry="1.35" fill="#ecf4ff" />
        </>
      )}
      <path d="M6 26h3l2-2 3 2h12" stroke="#6b9bff" />
    </svg>
  );
}

export function OrcaNav() {
  return (
    <nav className="nav" aria-label="Main">
      {tabs.map(({ path, label }, i) => (
        <NavLink key={path} to={path}>
          <OrcaBadge index={i} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
