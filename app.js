(() => {
  // Automatically point to your tunnel/API origin when hosted on GitHub Pages;
  // use same-origin ("") when running locally on 127.0.0.1 / localhost.
  const host = window.location.hostname;
  const PROD_API_BASE = "https://unwoven-pretender-tidal.ngrok-free.dev";
  const isLocal = host === "127.0.0.1" || host === "localhost" || host === "";
  const API_BASE = isLocal ? "" : PROD_API_BASE;

  const API_HEADERS = {
    "ngrok-skip-browser-warning": "true",
  };

  async function apiFetch(path, opts = {}) {
    const headers = { ...API_HEADERS, ...(opts.headers || {}) };
    return fetch(`${API_BASE}${path}`, { ...opts, headers });
  }

  function trackEvent(eventName, meta = "") {
    try {
      apiFetch("/api/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: eventName,
          page: `${window.location.hostname}${window.location.pathname}`,
          referrer: document.referrer || "",
          meta: String(meta || "").slice(0, 180),
        }),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  }

  trackEvent("page_view");

  const scanForm = document.getElementById("scanForm");
  const urlInput = document.getElementById("urlInput");
  const modeSelect = document.getElementById("modeSelect");
  const scanBtn = document.getElementById("scanBtn");
  const errorBox = document.getElementById("errorBox");

  const progressCard = document.getElementById("progressCard");
  const progressLabel = document.getElementById("progressLabel");
  const progressPct = document.getElementById("progressPct");
  const progressBar = document.getElementById("progressBar");

  const resultsSection = document.getElementById("resultsSection");
  const unlockedBanner = document.getElementById("unlockedBanner");
  const downloadBtn = document.getElementById("downloadBtn");
  const paywallCard = document.getElementById("paywallCard");
  const demoModeNote = document.getElementById("demoModeNote");

  let activeScanId = null;
  let pollTimer = null;

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove("hidden");
  }
  function clearError() {
    errorBox.textContent = "";
    errorBox.classList.add("hidden");
  }

  function updateStepHighlights(pct) {
    const map = [
      ["st1", 10],
      ["st2", 45],
      ["st3", 65],
      ["st4", 82],
    ];
    for (const [id, thresh] of map) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (pct >= thresh) el.classList.add("active");
      else el.classList.remove("active");
    }
  }

  function renderFreeSummary(data) {
    const s = data.free_summary;
    if (!s) return;

    activeScanId = data.scan_id;
    resultsSection.classList.remove("hidden");
    progressCard.classList.add("hidden");

    document.getElementById("resUrl").textContent = `Audited URL: ${s.audited_url} (${s.elapsed_sec}s)`;
    document.getElementById("resHeadline").textContent =
      s.severity_score >= 65
        ? "Critical Privacy / Tracking Exposure Detected"
        : s.severity_score >= 38
        ? "High-Risk Tracking or Compliance Gaps Found"
        : s.severity_score >= 15
        ? "Moderate Tracking / DOM Gaps Detected"
        : "Low Risk Observed on Public Page";

    const badge = document.getElementById("scoreBadge");
    const scoreEl = document.getElementById("resScore");
    const tierEl = document.getElementById("resTier");
    scoreEl.textContent = `${s.severity_score}/100`;
    tierEl.textContent = `${s.risk_tier} RISK`;
    const color =
      s.severity_score >= 65
        ? "#ef4444"
        : s.severity_score >= 38
        ? "#f59e0b"
        : s.severity_score >= 15
        ? "#38bdf8"
        : "#22c55e";
    badge.style.borderColor = color;
    scoreEl.style.color = color;

    const m = s.metrics || {};
    document.getElementById("kpiCold").textContent = m.cold_trackers_count ?? 0;
    document.getElementById("kpiGpc").textContent = m.gpc_trackers_count ?? 0;
    document.getElementById("kpiReject").textContent = m.reject_button_found
      ? m.post_reject_trackers_count ?? 0
      : "No Btn";
    document.getElementById("kpiAda").textContent = m.unlabeled_buttons ?? 0;

    // Meta pills
    const pillsEl = document.getElementById("metaPills");
    pillsEl.innerHTML = "";
    const addPill = (txt, cls) => {
      const sp = document.createElement("span");
      sp.className = `pill ${cls}`;
      sp.textContent = txt;
      pillsEl.appendChild(sp);
    };
    addPill(`Profile: ${(s.profile || "general").toUpperCase()}`, "blue");
    if (m.cmp_detected && m.cmp_detected.length) {
      addPill(`CMP: ${m.cmp_detected.join(", ")}`, m.cold_trackers_count > 0 ? "red" : "green");
    }
    if (m.gtm_race_condition) addPill("GTM Loads Before CMP", "red");
    if (m.ada_widgets && m.ada_widgets.length) {
      addPill(`ADA Widget: ${m.ada_widgets.join(", ")}`, m.unlabeled_buttons > 0 ? "amber" : "green");
    }
    if ((m.blocked_ai_bots_count || 0) > 0) {
      addPill(`${m.blocked_ai_bots_count} AI Crawlers Blocked`, "amber");
    }

    // Free 20% Findings
    const listEl = document.getElementById("freeFindingsList");
    listEl.innerHTML = "";
    const freeFindings = s.free_findings || [];
    if (!freeFindings.length) {
      const div = document.createElement("div");
      div.className = "finding-item";
      div.style.borderLeftColor = "#22c55e";
      div.innerHTML =
        '<span class="pill green">CLEAN</span><strong>No high-severity pre-consent trackers detected.</strong><p>Download the full timestamped HAR verification certificate for your compliance archive.</p>';
      listEl.appendChild(div);
    } else {
      for (const f of freeFindings) {
        const div = document.createElement("div");
        div.className = "finding-item";
        const pCls = f.severity === "CRITICAL" || f.severity === "HIGH" ? "red" : "amber";
        const span = document.createElement("span");
        span.className = `pill ${pCls}`;
        span.textContent = `${f.severity} · ${f.pillar}`;
        const strong = document.createElement("strong");
        strong.textContent = f.title;
        const p = document.createElement("p");
        p.textContent = f.impact;
        div.appendChild(span);
        div.appendChild(strong);
        div.appendChild(p);
        listEl.appendChild(div);
      }
    }

    // Screenshot (loaded via apiFetch -> Blob so ngrok free tier never intercepts <img>)
    const shot = document.getElementById("resScreenshot");
    apiFetch(`${s.screenshot_url}?t=${Date.now()}`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (blob) shot.src = URL.createObjectURL(blob);
      })
      .catch(() => {});

    // Locked preview counts
    const lp = s.locked_preview || {};
    document.getElementById("lockedCountPill").textContent =
      `+${lp.locked_findings_count || 0} MORE FINDINGS · ${lp.raw_har_files_count || 3} RAW .HAR FILES · ${lp.ada_selector_rows || 0} ADA DOM ROWS LOCKED`;

    if (data.provider === "demo") {
      demoModeNote.classList.remove("hidden");
    }

    if (data.paid && data.download_url) {
      showUnlockedState(data.download_url);
    } else {
      unlockedBanner.classList.add("hidden");
      paywallCard.classList.remove("hidden");
    }
  }

  let activeDownloadPath = null;

  function showUnlockedState(downloadPath) {
    activeDownloadPath = downloadPath;
    unlockedBanner.classList.remove("hidden");
    paywallCard.classList.add("hidden");
    downloadBtn.href = "#";
  }

  downloadBtn.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!activeDownloadPath) return;
    const orig = downloadBtn.textContent;
    downloadBtn.textContent = "Downloading ZIP...";
    try {
      const res = await apiFetch(activeDownloadPath);
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `TagProof_Evidence_Bundle_${activeScanId || "report"}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (_) {
      showError("Download failed. Please click Download again.");
    } finally {
      downloadBtn.textContent = orig;
    }
  });

  async function pollScan(scanId) {
    try {
      const res = await apiFetch(`/api/scan/${encodeURIComponent(scanId)}`);
      const data = await res.json();
      if (!res.ok) {
        clearInterval(pollTimer);
        scanBtn.disabled = false;
        showError(data.error || "Failed to check scan status.");
        return;
      }

      const pct = data.progress_pct || 5;
      progressBar.style.width = `${pct}%`;
      progressPct.textContent = `${pct}%`;
      progressLabel.textContent = data.progress_msg || "Scanning...";
      updateStepHighlights(pct);

      if (data.status === "done") {
        clearInterval(pollTimer);
        scanBtn.disabled = false;
        renderFreeSummary(data);
        const u = new URL(window.location.href);
        u.searchParams.set("scan_id", scanId);
        window.history.replaceState({}, "", u.toString());
      } else if (data.status === "error") {
        clearInterval(pollTimer);
        scanBtn.disabled = false;
        progressCard.classList.add("hidden");
        showError(data.error || "Audit failed. Please check the URL and try again.");
      }
    } catch (err) {
      clearInterval(pollTimer);
      scanBtn.disabled = false;
      showError("Could not reach audit server. Please retry in a moment.");
    }
  }

  scanForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearError();
    const url = urlInput.value.trim();
    if (!url) return;

    scanBtn.disabled = true;
    trackEvent("scan_start", url);
    resultsSection.classList.add("hidden");
    progressCard.classList.remove("hidden");
    progressBar.style.width = "6%";
    progressPct.textContent = "6%";
    progressLabel.textContent = "Validating public URL & queuing browser...";

    try {
      const res = await apiFetch(`/api/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, mode: modeSelect.value }),
      });
      const data = await res.json();
      if (!res.ok) {
        scanBtn.disabled = false;
        progressCard.classList.add("hidden");
        showError(data.error || "Invalid URL.");
        return;
      }
      activeScanId = data.scan_id;
      clearInterval(pollTimer);
      pollTimer = setInterval(() => pollScan(activeScanId), 1200);
      pollScan(activeScanId);
    } catch (err) {
      scanBtn.disabled = false;
      progressCard.classList.add("hidden");
      showError("Backend API unreachable. Please retry in a moment.");
    }
  });

  // Checkout button handlers
  document.querySelectorAll(".checkout-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!activeScanId) return;
      clearError();
      const plan = btn.getAttribute("data-plan") || "standard";
      trackEvent("checkout_click", `${plan}:${activeScanId}`);
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Preparing secure checkout...";
      try {
        const res = await apiFetch(`/api/checkout`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scan_id: activeScanId, plan }),
        });
        const data = await res.json();
        if (!res.ok) {
          showError(data.error || "Checkout initialization failed.");
          btn.disabled = false;
          btn.textContent = origText;
          return;
        }
        if (data.already_paid && data.download_url) {
          showUnlockedState(data.download_url);
          return;
        }
        if (data.checkout_url) {
          if (data.provider === "gumroad" || data.provider === "lemonsqueezy") {
            const popup = window.open(data.checkout_url, "_blank", "noopener");
            if (!popup) {
              window.location.href = data.checkout_url;
              return;
            }
            btn.textContent = "Waiting for payment confirmation...";
            // Auto-poll every 2.5s until Ping/Webhook unlocks the scan
            const waitTimer = setInterval(async () => {
              try {
                const pr = await apiFetch(`/api/scan/${encodeURIComponent(activeScanId)}`);
                const pd = await pr.json();
                if (pd.paid && pd.download_url) {
                  clearInterval(waitTimer);
                  showUnlockedState(pd.download_url);
                }
              } catch (_) {}
            }, 2500);
          } else {
            window.location.href = data.checkout_url;
          }
        }
      } catch (err) {
        showError("Could not start checkout.");
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });

  // Handle return from Stripe / Demo unlock or deep link ?scan_id=...
  async function bootFromQuery() {
    const qs = new URLSearchParams(window.location.search);
    const scanId = qs.get("scan_id");
    if (!scanId) return;

    const sessionId = qs.get("session_id");
    const demoUnlock = qs.get("demo_unlock") === "1";
    const plan = qs.get("plan") || "standard";

    if (sessionId || demoUnlock) {
      progressCard.classList.remove("hidden");
      progressBar.style.width = "88%";
      progressPct.textContent = "88%";
      progressLabel.textContent = "Verifying payment & generating PDF + raw HAR ZIP bundle...";
      try {
        await apiFetch(`/api/verify-payment`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scan_id: scanId, session_id: sessionId, plan, demo_unlock: demoUnlock }),
        });
      } catch (_) {}
    }

    pollScan(scanId);
  }

  bootFromQuery();
})();
