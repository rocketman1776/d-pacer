import { useAuth } from "@clerk/react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { GarminLinkContext } from "../lib/garminLink";

/** Must render inside ClerkProvider. GarminConnect reports the status it loads; SavedWorkouts reads it. */
export default function GarminLinkProvider({ children }: { children: ReactNode }) {
  const { getToken } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [connected, setConnected] = useState(false);

  const value = useMemo(
    () => ({ connected, setConnected, getToken: () => getTokenRef.current() }),
    [connected],
  );
  return <GarminLinkContext.Provider value={value}>{children}</GarminLinkContext.Provider>;
}
