const apiPath = /^\/api\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/;

// Run only in the isolated worker network, with a scratch database.
export async function verifyLastSeat(baseUrl, probe, fetchImpl = fetch) {
  const request = (path, body) => {
    if (!apiPath.test(path)) throw new Error("Invalid capacity-check path");
    return fetchImpl(new URL(path, baseUrl), {
      method: body === undefined ? "GET" : "POST",
      ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  };
  const readRemaining = async () => {
    const response = await request(probe.readPath);
    if (!response.ok) throw new Error(`Reading capacity returned HTTP ${response.status}`);
    let remaining = await response.json();
    for (const key of probe.remainingPath) {
      if (!remaining || !Object.hasOwn(remaining, key)) throw new Error("Capacity field missing from GET response");
      remaining = remaining[key];
    }
    if (!Number.isSafeInteger(remaining)) throw new Error("Capacity field is not an integer");
    return remaining;
  };
  for (const body of probe.setup) {
    const response = await request(probe.writePath, body);
    await response.body?.cancel();
    if (response.status !== 201) throw new Error(`Capacity setup returned HTTP ${response.status}`);
  }
  if (await readRemaining() !== 1) throw new Error("Test fixture did not leave exactly one place");
  const results = await Promise.allSettled(probe.contenders.map(async (body) => {
    const response = await request(probe.writePath, body);
    await response.body?.cancel();
    return response.status;
  }));
  const statuses = results.map((result) => result.status === "fulfilled" ? result.value : "request failed").sort();
  if (statuses.join("/") !== "201/409") throw new Error(`Expected HTTP 201/409; received ${statuses.join("/")}`);
  if (await readRemaining() !== 0) throw new Error("Remaining capacity after the registration is not zero");
}

if (process.env.I2A_CAPACITY_PROBE) {
  const base = "http://preview.test:4173";
  try {
    let ready = false;
    for (let i = 0; i < 30; i++) {
      const response = await fetch(`${base}/api/health`, { redirect: "error", signal: AbortSignal.timeout(1500) }).catch(() => null);
      await response?.body?.cancel();
      if (response?.ok) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!ready) throw new Error("Sandbox API did not become ready");
    await verifyLastSeat(base, JSON.parse(process.env.I2A_CAPACITY_PROBE));
    process.stdout.write(JSON.stringify({ passed: true, detail: "Exactly one registration accepted; capacity is zero." }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ passed: false, detail: String(error.message).slice(0, 500) }));
  }
}
