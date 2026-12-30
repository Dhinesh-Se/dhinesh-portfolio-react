import { useEffect, useState } from "react";
import { analyzeGitHubTime, computeLanguageBreakdown, formatRelativeAge } from "../utils/devPulseMath";

const USER = "Dhinesh-Se";
const CACHE_KEY = "dv-github-activity-v1";
const CACHE_TTL_MS = 10 * 60 * 1000;

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || Date.now() - parsed.savedAt > CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(data) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    /* storage disabled, nothing to do */
  }
}

export default function GitHubPulseCard({ accent = "var(--accent-color)", isMobile = false }) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    let alive = true;
    const cached = readCache();
    if (cached) {
      setData(cached);
      setStatus("cached");
    }

    const load = async () => {
      try {
        const headers = { Accept: "application/vnd.github+json" };
        const [userRes, reposRes, eventsRes] = await Promise.all([
          fetch(`https://api.github.com/users/${USER}`, { headers }),
          fetch(`https://api.github.com/users/${USER}/repos?sort=pushed&per_page=100`, { headers }),
          fetch(`https://api.github.com/users/${USER}/events/public?per_page=100`, { headers }),
        ]);
        const user = userRes.ok ? await userRes.json() : null;
        const repos = reposRes.ok ? await reposRes.json() : [];
        const events = eventsRes.ok ? await eventsRes.json() : [];
        if (!alive) return;

        const next = {
          login: user?.login || USER,
          publicRepos: typeof user?.public_repos === "number" ? user.public_repos : null,
          languages: computeLanguageBreakdown(Array.isArray(repos) ? repos : []),
          time: analyzeGitHubTime(Array.isArray(events) ? events : [], Date.now(), Array.isArray(repos) ? repos : []),
        };
        setData(next);
        setStatus("live");
        writeCache(next);
      } catch {
        if (alive) setStatus((prev) => (prev === "loading" ? "offline" : prev));
      }
    };

    load();
    return () => {
      alive = false;
    };
  }, []);

  const hourly = data?.time?.hourly ?? null;
  const peakCount = hourly ? Math.max(1, ...hourly.map((h) => h.count)) : 1;
  const languages = (data?.languages ?? []).slice(0, 4);
  const feed = (data?.time?.recentFeed ?? []).slice(0, 2);
  const barHeight = isMobile ? 30 : 40;

  const statusText =
    status === "live" ? "● LIVE" : status === "cached" ? "● CACHED" : status === "offline" ? "● OFFLINE" : "SYNCING…";
  const statusColor = status === "live" ? "#00C9A7" : status === "offline" ? "#FF6B6B" : "#8C93A8";

  const metrics = [
    { label: "Public repos", value: data?.publicRepos ?? "—" },
    { label: "Active days", value: data?.time ? data.time.activeDays : "—" },
    { label: "Peak hour", value: data?.time ? data.time.peakHourLabel.replace(" IST", "") : "—" },
    { label: "Last active", value: data?.time ? data.time.lastActiveAgo : "—" },
  ];

  return (
    <div
      className="card"
      style={{
        padding: isMobile ? "20px 18px" : "24px 26px",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ fontSize: 18 }}>🐙</span>
        <div style={{ minWidth: 0 }}>
          <div className="syne" style={{ fontWeight: 700, fontSize: 14, color: "#E8E8F0" }}>
            GitHub Activity
          </div>
          <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "#AEB4C6", marginTop: 2 }}>
            @{data?.login || USER} · Asia/Kolkata (IST)
          </div>
        </div>
        <span style={{ marginLeft: "auto", fontFamily: "'DM Mono',monospace", fontSize: 10, color: statusColor, whiteSpace: "nowrap" }}>
          {statusText}
        </span>
      </div>

      {!data && status === "offline" ? (
        <p style={{ fontFamily: "'DM Mono',monospace", fontSize: 11.5, color: "#AEB4C6", lineHeight: 1.7 }}>
          Live GitHub data could not be loaded right now. The profile is still at{" "}
          <a href="https://github.com/Dhinesh-Se" target="_blank" rel="noreferrer" style={{ color: accent }}>
            github.com/Dhinesh-Se
          </a>
          .
        </p>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2,1fr)" : "repeat(4,1fr)", gap: 8 }}>
            {metrics.map((m) => (
              <div
                key={m.label}
                style={{
                  background: "rgba(255,255,255,.03)",
                  border: "1px solid rgba(255,255,255,.07)",
                  borderRadius: 4,
                  padding: "9px 6px",
                  textAlign: "center",
                  minWidth: 0,
                }}
              >
                <div
                  className="syne"
                  style={{
                    fontWeight: 800,
                    fontSize: String(m.value).length > 5 ? (isMobile ? 12.5 : 13.5) : isMobile ? 15 : 17,
                    color: accent,
                    lineHeight: 1.2,
                    whiteSpace: "nowrap",
                  }}
                >
                  {m.value}
                </div>
                <div style={{ fontSize: 8.5, color: "#A0A6B8", textTransform: "uppercase", letterSpacing: ".08em", marginTop: 3 }}>
                  {m.label}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              background: "rgba(255,255,255,.02)",
              border: "1px solid rgba(255,255,255,.06)",
              borderRadius: 4,
              padding: "12px 12px 10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: barHeight }}>
              {(hourly || Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }))).map((h) => (
                <div
                  key={h.hour}
                  title={`${String(h.hour).padStart(2, "0")}:00 IST · ${h.count} event${h.count === 1 ? "" : "s"}`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: Math.max(3, Math.round((h.count / peakCount) * barHeight)),
                    background: h.count ? accent : "rgba(255,255,255,.07)",
                    opacity: h.count ? 0.45 + 0.55 * (h.count / peakCount) : 1,
                    borderRadius: 1,
                  }}
                />
              ))}
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontFamily: "'DM Mono',monospace",
                fontSize: 8.5,
                color: "#8C93A8",
                marginTop: 6,
              }}
            >
              {["00", "06", "12", "18", "23"].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "#AEB4C6", marginTop: 8 }}>
              {data?.time ? `${data.time.windowLabel} · peak ${data.time.peakHourLabel}` : "Loading recent activity…"}
            </div>
          </div>

          {languages.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              <div className="section-label" style={{ fontSize: 9 }}>Languages by repo</div>
              {languages.map((l) => (
                <div key={l.language} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10.5, color: "#C8CDDA", width: 78, flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {l.language}
                  </span>
                  <span style={{ flex: 1, height: 3, background: "rgba(255,255,255,.07)", borderRadius: 2, overflow: "hidden", minWidth: 0 }}>
                    <span style={{ display: "block", width: `${Math.max(4, l.pct)}%`, height: "100%", background: accent, opacity: 0.7 }} />
                  </span>
                  <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 10, color: "#8C93A8", width: 30, textAlign: "right", flexShrink: 0 }}>
                    {l.pct}%
                  </span>
                </div>
              ))}
            </div>
          )}

          {feed.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              {feed.map((f) => (
                <div key={f.id} style={{ display: "flex", gap: 8, fontFamily: "'DM Mono',monospace", fontSize: 10, color: "#9BA1B4", lineHeight: 1.5 }}>
                  <span style={{ color: accent, flexShrink: 0 }}>›</span>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.summary}</span>
                  <span style={{ marginLeft: "auto", color: "#8C93A8", flexShrink: 0 }}>
                    {formatRelativeAge(Date.now() - Date.parse(f.createdAt))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <div style={{ marginTop: "auto", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <a
          href="https://github.com/Dhinesh-Se"
          target="_blank"
          rel="noreferrer"
          data-hover
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: accent, fontFamily: "'DM Mono',monospace", textDecoration: "none", letterSpacing: ".05em" }}
        >
          View on GitHub ↗
        </a>
        <span style={{ fontFamily: "'DM Mono',monospace", fontSize: 9.5, color: "#7E8598" }}>
          public activity · last 12 months
        </span>
      </div>
    </div>
  );
}
