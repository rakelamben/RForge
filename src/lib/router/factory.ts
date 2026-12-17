import { InMemoryRouterClient } from "./in-memory-client";
import { RealRouterClient } from "./real-client";
import { getConfiguredRouterProfiles, toPublicRouterInfo } from "./registry";
import type { PublicRouterInfo, RouterClient, RouterProfile } from "./types";

const sharedMockClient = new InMemoryRouterClient({
  version: "7.25.3",
  boardName: "CHR Sandbox (Mock)",
  wanInterface: "ether1",
  wanAddress: "10.0.2.15/24",
  hasWifi: false,
});

export function createRouterClient(profile: RouterProfile): RouterClient {
  if (profile.id === "mock") {
    return sharedMockClient;
  }
  return new RealRouterClient(profile);
}

export async function listPublicRouters(
  timeoutMs = 2000
): Promise<PublicRouterInfo[]> {
  const profiles = getConfiguredRouterProfiles();
  return Promise.all(
    profiles.map(async (profile) => {
      const client = createRouterClient(profile);
      const status = await client.pingStatus(timeoutMs);
      return toPublicRouterInfo(profile, status);
    })
  );
}
