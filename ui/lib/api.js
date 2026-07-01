// Client for the Atlas jobs backend (external-jobs search).
// Base URL is configurable; defaults to the local docker-compose API (port 8001).

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8001/api/v1";

async function asJson(res) {
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

// Normalize a backend JobOut into the shape the cards/detail panels expect.
function normalizeJob(job) {
  return {
    ...job,
    score: typeof job.score === "number" ? job.score : 0,
    ats: typeof job.ats === "number" ? job.ats : 0,
    skills: job.skills || [],
    reasons: job.reasons || [],
    wants: job.wants || [],
    location: job.location || "",
    type: job.type || "Full-time",
    verdict: job.verdict || "Match",
    why: job.why || "",
    mono: job.mono || (job.company ? job.company[0].toUpperCase() : "•"),
  };
}

// GET /models → { models: string[], default: string }
export async function getModels() {
  try {
    return await asJson(await fetch(`${API_BASE}/models`));
  } catch {
    return { models: [], default: "" };
  }
}

// Submit a search, poll until it completes, then return the fit-ranked cards.
// onStatus(status, search) is called as the job progresses (queued → running → completed).
export async function runJobSearch(query, model, { onStatus } = {}) {
  const started = await asJson(
    await fetch(`${API_BASE}/searches`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, model: model || undefined }),
    })
  );
  const id = started.id;
  onStatus?.("queued", started);

  // Apify scrape + GPT scoring can take ~60-120s, so poll generously (up to ~4 min).
  for (let i = 0; i < 160; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const search = await asJson(await fetch(`${API_BASE}/searches/${id}`));
    onStatus?.(search.status, search);
    if (search.status === "completed") break;
    if (search.status === "failed") throw new Error(search.error || "Search failed");
  }

  const jobs = await asJson(await fetch(`${API_BASE}/searches/${id}/jobs`));
  return jobs.map(normalizeJob);
}

// Paste a raw JD → extract + fit-score → a saved card (source=pasted).
export async function pasteJD(text, model) {
  const job = await asJson(
    await fetch(`${API_BASE}/jobs/paste`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, model: model || undefined }),
    })
  );
  return normalizeJob(job);
}

// Start tailoring a job; returns the tailor run (id + status).
export async function startTailor(jobId, instructions, model) {
  return asJson(
    await fetch(`${API_BASE}/jobs/${jobId}/tailor`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instructions: instructions || undefined, model: model || undefined }),
    })
  );
}

// Fetch a tailor run's current state (for polling).
export async function getTailor(runId) {
  return asJson(await fetch(`${API_BASE}/tailor/${runId}`));
}

// Download URL for a completed tailor run's PDF.
export function tailorPdfUrl(runId) {
  return `${API_BASE}/tailor/${runId}/resume.pdf`;
}
