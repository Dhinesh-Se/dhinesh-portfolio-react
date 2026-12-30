/**
 * GitHub activity math for the portfolio's Coding Clock card.
 *
 * Everything here is a pure function of the public GitHub API payloads
 * (user, repos, events), so the card can run on a static host with no server.
 */

/**
 * Turns GitHub public events into a 24-hour IST (Asia/Kolkata) coding clock,
 * weekday cadence, peak window, recent commit/push totals and a short feed.
 */
export function analyzeGitHubTime(events = [], nowMs = Date.now(), repos = []) {
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, day) => ({
    day,
    label,
    count: 0,
  }));

  let pushEvents = 0;
  let totalCommits = 0;
  let latestEventMs = 0;
  const recentFeed = [];
  const seenDays = new Set();
  const seenRepoDays = new Set();
  const WINDOW_MS = 365 * 24 * 3600 * 1000;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();

  for (const ev of events) {
    if (!ev || !ev.created_at) continue;
    const ms = Date.parse(ev.created_at);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestEventMs) latestEventMs = ms;

    // Convert UTC to IST (UTC+5:30) without locale quirks
    const istDate = new Date(ms + 5.5 * 3600 * 1000);
    const istHour = istDate.getUTCHours();
    const istDay = istDate.getUTCDay();

    hourly[istHour].count += 1;
    weekdays[istDay].count += 1;
    seenDays.add(istDate.toISOString().slice(0, 10));

    if (typeof ev.repo?.name === "string") {
      seenRepoDays.add(`${ev.repo.name.replace(/^[^/]+\//, "")}|${istDate.toISOString().slice(0, 10)}`);
    }

    if (ev.type === "PushEvent") {
      pushEvents += 1;
      const commitCount = Array.isArray(ev.payload?.commits) ? ev.payload.commits.length : 1;
      totalCommits += Math.max(1, commitCount);
    }

    if (recentFeed.length < 6) {
      const repoShort = typeof ev.repo?.name === "string" ? ev.repo.name.replace(/^[^/]+\//, "") : "repository";
      seenRepoDays.add(`${repoShort}|${istDate.toISOString().slice(0, 10)}`);
      recentFeed.push({
        id: String(ev.id || `${ev.type}-${ms}`),
        type: ev.type || "Event",
        repo: repoShort,
        createdAt: ev.created_at,
        istHour,
        summary: formatEventSummary(ev, repoShort),
      });
    }
  }

  // Public events only reach back 90 days and can be sparse, so the last push
  // time of each repo fills in the rest of the year. Repos already represented
  // by an event on the same day are skipped so nothing is counted twice.
  let pushedRepos = 0;
  if (Array.isArray(repos)) {
    for (const r of repos) {
      if (!r || !r.pushed_at) continue;
      const ms = Date.parse(r.pushed_at);
      if (!Number.isFinite(ms)) continue;
      if (now - ms > WINDOW_MS) continue;
      if (seenRepoDays.has(`${String(r.name || "repository")}|${new Date(ms + 5.5 * 3600 * 1000).toISOString().slice(0, 10)}`)) continue;
      pushedRepos += 1;
      if (ms > latestEventMs) latestEventMs = ms;

      const istDate = new Date(ms + 5.5 * 3600 * 1000);
      const istHour = istDate.getUTCHours();
      const istDay = istDate.getUTCDay();

      hourly[istHour].count += 1;
      weekdays[istDay].count += 1;
      seenDays.add(istDate.toISOString().slice(0, 10));
      totalCommits += 1;

      if (recentFeed.length < 6) {
        const repoShort = String(r.name || "repository");
        recentFeed.push({
          id: `repo-push-${r.id || repoShort}`,
          type: "RepoPush",
          repo: repoShort,
          createdAt: r.pushed_at,
          istHour,
          summary: `Pushed updates to ${repoShort}${r.language ? ` (${r.language})` : ""}`,
        });
      }
    }
  }

  let peakHour = 21;
  let peakCount = -1;
  for (const h of hourly) {
    if (h.count > peakCount) {
      peakCount = h.count;
      peakHour = h.hour;
    }
  }

  let peakDay = "Wed";
  let peakDayCount = -1;
  for (const d of weekdays) {
    if (d.count > peakDayCount) {
      peakDayCount = d.count;
      peakDay = d.label;
    }
  }

  const windowLabel =
    peakCount <= 0
      ? "No recent public activity"
      : peakHour >= 5 && peakHour < 12
      ? "Morning builder"
      : peakHour >= 12 && peakHour < 17
      ? "Afternoon sprint"
      : peakHour >= 17 && peakHour < 22
      ? "Evening deep work"
      : "Night owl";

  const lastActiveAgo = latestEventMs > 0 ? formatRelativeAge(now - latestEventMs) : "No recent activity";

  return {
    hourly,
    weekdays,
    peakHour,
    peakHourLabel: `${String(peakHour).padStart(2, "0")}:00 IST`,
    peakDay,
    windowLabel,
    pushEvents,
    pushedRepos,
    activeDays: seenDays.size,
    totalCommits,
    totalEvents: events.length,
    lastActiveAgo,
    recentFeed,
  };
}

function formatEventSummary(ev, repoShort) {
  switch (ev.type) {
    case "PushEvent": {
      const n = Array.isArray(ev.payload?.commits) ? ev.payload.commits.length : 1;
      return `Pushed ${n} commit${n === 1 ? "" : "s"} to ${repoShort}`;
    }
    case "CreateEvent":
      return `Created ${ev.payload?.ref_type || "branch"} in ${repoShort}`;
    case "PullRequestEvent":
      return `${ev.payload?.action || "Updated"} PR in ${repoShort}`;
    case "IssuesEvent":
      return `${ev.payload?.action || "Updated"} issue in ${repoShort}`;
    case "WatchEvent":
      return `Starred ${repoShort}`;
    default:
      return `${(ev.type || "Activity").replace(/Event$/, "")} on ${repoShort}`;
  }
}

export function formatRelativeAge(diffMs) {
  if (!Number.isFinite(diffMs) || diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

/**
 * Top language shares by repository count, forks excluded.
 */
export function computeLanguageBreakdown(repos = []) {
  const counts = new Map();
  let total = 0;
  for (const r of repos) {
    if (!r || r.fork || !r.language) continue;
    counts.set(r.language, (counts.get(r.language) || 0) + 1);
    total += 1;
  }
  if (total === 0) return [];
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([language, count]) => ({
      language,
      count,
      pct: Math.round((count / total) * 100),
    }));
}
