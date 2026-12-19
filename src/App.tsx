import { SignInButton, useUser } from "@clerk/react";
import { useMemo } from "react";
import ForbiddenPage, { isForbiddenPath } from "./components/ForbiddenPage";
import GarminLinkProvider from "./components/GarminLinkProvider";
import NotFoundPage, { isPlannerPath } from "./components/NotFoundPage";
import PrivacyPage, { isPrivacyPath } from "./components/PrivacyPage";
import TermsPage, { isTermsPath } from "./components/TermsPage";
import { readWorkouts, withWorkouts, type SavedWorkout } from "./lib/workouts";
import GarminBox from "./planner/GarminBox";
import Planner from "./planner/Planner";

const clerkEnabled = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);

function ClerkPlanner() {
  const { isLoaded, isSignedIn, user } = useUser();
  const savedWorkouts = useMemo(
    () => readWorkouts(user?.unsafeMetadata as Record<string, unknown> | undefined),
    [user],
  );
  const signedIn = Boolean(isLoaded && isSignedIn);

  const persist = async (workouts: SavedWorkout[]) => {
    if (!user) return;
    await user.update({
      unsafeMetadata: withWorkouts(user.unsafeMetadata as Record<string, unknown>, workouts),
    });
  };

  return (
    <GarminLinkProvider>
      <Planner
        clerkEnabled
        garmin={signedIn ? <GarminBox /> : undefined}
        onPersist={isSignedIn ? persist : undefined}
        savedWorkouts={savedWorkouts}
        signInButton={
          <SignInButton>
            <button className="btn btn-line" type="button">
              Sign in
            </button>
          </SignInButton>
        }
        signedIn={signedIn}
      />
    </GarminLinkProvider>
  );
}

export default function App() {
  if (isPrivacyPath()) return <PrivacyPage />;
  if (isTermsPath()) return <TermsPage />;
  if (isForbiddenPath()) return <ForbiddenPage />;
  if (!isPlannerPath()) return <NotFoundPage />;
  if (!clerkEnabled) return <Planner />;
  return <ClerkPlanner />;
}
