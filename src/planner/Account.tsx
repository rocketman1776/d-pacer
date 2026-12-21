import { ClerkLoading, Show, SignInButton, SignUpButton, UserButton } from "@clerk/react";
import "./runs.css";

const ICON = {
  "aria-hidden": true,
  fill: "none",
  focusable: "false",
  height: 16,
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 1.8,
  viewBox: "0 0 24 24",
  width: 16,
} as const;

function RunsIcon() {
  return (
    <svg {...ICON}>
      <path d="M6 3.5h12v17l-6-4-6 4z" />
    </svg>
  );
}

function WatchIcon() {
  return (
    <svg {...ICON}>
      <rect height="12" rx="3" width="12" x="6" y="6" />
      <path d="M9 6l.6-3h4.8L15 6M9 18l.6 3h4.8L15 18M12 9.5V12l1.6 1.2" />
    </svg>
  );
}

/**
 * Scrolls to a section and focuses it. Runs after Clerk's menu has closed, so the menu
 * handing focus back to the avatar doesn't undo it. Garmin falls back to My runs when its box isn't shown.
 */
function goTo(id: string, fallback?: string) {
  window.setTimeout(() => {
    const el = document.getElementById(id) ?? (fallback ? document.getElementById(fallback) : null);
    if (!el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    el.focus({ preventScroll: true });
  }, 60);
}

/** The header's account area: Sign in and Sign up, or the account menu. Nothing when Clerk is off. */
export default function Account({ clerkEnabled }: { clerkEnabled: boolean }) {
  if (!clerkEnabled) return null;
  return (
    <div className="account" id="account">
      {/* Holds Sign in and Sign up's space until Clerk has loaded (about a second), so the header doesn't jump. */}
      <ClerkLoading>
        <span aria-hidden="true" className="btn btn-quiet is-placeholder">
          Sign in
        </span>
        <span aria-hidden="true" className="btn btn-line is-placeholder">
          Sign up
        </span>
      </ClerkLoading>
      <Show when="signed-out">
        <SignInButton>
          <button className="btn btn-quiet" id="head-signin" type="button">
            Sign in
          </button>
        </SignInButton>
        <SignUpButton>
          <button className="btn btn-line" id="head-signup" type="button">
            Sign up
          </button>
        </SignUpButton>
      </Show>
      <Show when="signed-in">
        <UserButton>
          <UserButton.MenuItems>
            <UserButton.Action label="My runs" labelIcon={<RunsIcon />} onClick={() => goTo("my-runs")} />
            <UserButton.Action label="Garmin" labelIcon={<WatchIcon />} onClick={() => goTo("garmin", "my-runs")} />
            <UserButton.Action label="manageAccount" />
            <UserButton.Action label="signOut" />
          </UserButton.MenuItems>
        </UserButton>
      </Show>
    </div>
  );
}
