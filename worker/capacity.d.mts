import type { CapacityProbe } from "../src/lib/agents/contracts";

export function verifyLastSeat(
  baseUrl: string,
  probe: CapacityProbe,
  fetchImpl?: (url: URL, init: RequestInit) => Promise<Response>,
): Promise<void>;
