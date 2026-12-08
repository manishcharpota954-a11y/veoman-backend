export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const falKey = process.env.FAL_KEY;
  if (!falKey) {
    return res.status(500).json({ error: "FAL_KEY is not configured" });
  }

  const rawTarget =
    req.query?.url ||
    req.query?.target ||
    req.headers["x-target-url"] ||
    "";

  if (!rawTarget) {
    return res.status(400).json({
      error: "Missing target fal.ai URL",
      hint: "Pass ?url=https://queue.fal.run/... or ?url=https://fal.run/..."
    });
  }

  let targetUrl;
  try {
    targetUrl = new URL(String(rawTarget));
  } catch {
    return res.status(400).json({ error: "Invalid target URL" });
  }

  const allowedHosts = new Set(["fal.run", "queue.fal.run", "fal.media", "v3.fal.media"]);
  if (!allowedHosts.has(targetUrl.hostname)) {
    return res.status(403).json({
      error: "Host not allowed",
      hostname: targetUrl.hostname
    });
  }

  const forwardQuery = new URLSearchParams(targetUrl.search);
  for (const [key, value] of Object.entries(req.query || {})) {
    if (key !== "url" && key !== "target" && value !== undefined) {
      forwardQuery.set(key, String(value));
    }
  }
  const queryString = forwardQuery.toString();
  const finalUrl = `${targetUrl.origin}${targetUrl.pathname}${queryString ? `?${queryString}` : ""}`;

  const fetchOptions = {
    method: req.method,
    headers: {
      Authorization: `Key ${falKey}`,
      ...(req.headers["content-type"] ? { "Content-Type": req.headers["content-type"] } : {}),
      ...(req.headers["accept"] ? { Accept: req.headers["accept"] } : {})
    }
  };

  if (req.method !== "GET" && req.method !== "HEAD" && req.body !== undefined) {
    fetchOptions.body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  }

  try {
    const upstreamResponse = await fetch(finalUrl, fetchOptions);
    const contentType = upstreamResponse.headers.get("content-type") || "application/json";
    const text = await upstreamResponse.text();

    res.status(upstreamResponse.status);
    res.setHeader("Content-Type", contentType);
    return res.send(text);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to reach fal.ai",
      details: err instanceof Error ? err.message : "Unknown error"
    });
  }
}
  
