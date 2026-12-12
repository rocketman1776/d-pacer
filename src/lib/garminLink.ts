import { createContext, useContext } from "react";

/** Garmin connection state shared by the connection card and the saved run list. */
export interface GarminLink {
  connected: boolean;
  setConnected: (connected: boolean) => void;
  getToken: () => Promise<string | null>;
}

export const GarminLinkContext = createContext<GarminLink | null>(null);

export function useGarminLink() {
  return useContext(GarminLinkContext);
}
