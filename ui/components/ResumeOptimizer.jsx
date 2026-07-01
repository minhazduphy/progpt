"use client";

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { sx } from "@/lib/css";
import FitRing from "./FitRing";
import { getModels, runJobSearch, pasteJD, startTailor as apiStartTailor, getTailor, tailorPdfUrl } from "@/lib/api";
import {
  JOBS, CAND, STEPS, PAGES, PAGE_SCALE,
  INSTRUCTION_PRESETS, REOPTIMIZE_PRESETS,
  buildResume, buildChanges, RESUME,
} from "@/lib/data";

const SETTINGS_NAV = [
  { key: "general", icon: "settings", label: "General" },
  { key: "account", icon: "person", label: "Account" },
  { key: "privacy", icon: "shield", label: "Privacy" },
  { key: "notifications", icon: "notifications", label: "Notifications" },
  { key: "appearance", icon: "palette", label: "Appearance" },
  { key: "saved", icon: "bookmark", label: "Saved roles" },
  { key: "shortlist", icon: "star", label: "Your shortlist", badge: 3 },
  { key: "help", icon: "help", label: "Help & feedback" },
];

const appendNote = (cur, txt) => {
  cur = (cur || "").trim();
  if (cur.toLowerCase().includes(txt.toLowerCase())) return cur;
  return !cur ? txt + "." : cur.replace(/\.?\s*$/, "") + ". " + txt + ".";
};

// Merge a backend tailor-run poll response into a queue item.
function mergeRun(q, run) {
  const status = run.status === "completed" ? "done" : run.status === "failed" ? "failed" : "active";
  const out = {
    ...q,
    progress: typeof run.progress === "number" ? run.progress : q.progress,
    stepLabel: run.step || q.stepLabel,
    status,
  };
  if (status === "done") {
    const r = run.result || {};
    out.resume = r.resume || null;
    out.changes = r.changes || [];
    out.targetAts = typeof run.ats_after === "number" ? run.ats_after : q.targetAts;
    out.changeCount = typeof run.change_count === "number" ? run.change_count : (r.changes || []).length;
  } else if (status === "failed") {
    out.stepLabel = run.error || "Failed";
  }
  return out;
}

// Adapt a backend TailoredResume into the shape the Atlas résumé template renders.
function adaptResume(r) {
  if (!r) return null;
  return {
    name: r.name,
    role: r.headline || r.role || "",
    contact: r.contact || "",
    summary: r.summary || "",
    experience: r.experience || [],
    skills: r.skills || [],
    education: Array.isArray(r.education) ? r.education.join("      ") : (r.education || ""),
    projects: r.projects || [],
    certifications: r.certifications || "",
  };
}

export default function ResumeOptimizer() {
  // ---- core flow state ----------------------------------------------------
  const [selectedId, setSelectedId] = useState(null);
  const [panel, setPanel] = useState("profile"); // profile | job | instructions | queue
  const [instr, setInstr] = useState("");
  const [queue, setQueue] = useState([]);
  const uidRef = useRef(1);

  // ---- external job search (connected to the backend) --------------------
  const [jobsData, setJobsData] = useState([]);   // fit-ranked cards from the API
  const [searchInput, setSearchInput] = useState("");
  const [lastQuery, setLastQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchStatus, setSearchStatus] = useState(null);
  const [searchError, setSearchError] = useState(null);
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState("");

  // ---- paste-a-JD ---------------------------------------------------------
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasting, setPasting] = useState(false);

  // ---- résumé preview state ----------------------------------------------
  const [viewing, setViewing] = useState(null); // queue item uid
  const [viewFmt, setViewFmt] = useState("pdf"); // pdf | docx
  const [viewSize, setViewSize] = useState("letter"); // letter | a4 | legal
  const [viewTemplate, setViewTemplate] = useState("atlas"); // atlas | classic
  const [viewInstr, setViewInstr] = useState("");

  // ---- settings state -----------------------------------------------------
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");
  const [settingsTheme, setSettingsTheme] = useState("warm");
  const [toggles, setToggles] = useState({});
  const [keepInMind, setKeepInMind] = useState(
    "Prioritise GenAI, agentic AI, and MLOps roles. Emphasise measurable impact and production systems I have shipped. Skip pure-research-only or non-technical roles."
  );

  // ---- responsive state ---------------------------------------------------
  const [narrow, setNarrow] = useState(false);   // viewport <= 900px
  const [navOpen, setNavOpen] = useState(false);  // mobile: sidebar drawer
  const [panelOpen, setPanelOpen] = useState(false); // mobile: right panel drawer

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= 900);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // On mobile, surfacing a workspace view slides the right panel in.
  const present = () => { setPanelOpen(true); setNavOpen(false); };

  // ---- real tailoring progress: poll active runs on the backend ----------
  const activeTailorKey = queue
    .filter((q) => q.status === "active" && q.tailorId)
    .map((q) => q.tailorId)
    .join(",");
  useEffect(() => {
    if (!activeTailorKey) return;
    const ids = activeTailorKey.split(",");
    let cancelled = false;
    const poll = () =>
      Promise.all(
        ids.map(async (tid) => {
          try {
            const run = await getTailor(tid);
            if (!cancelled) setQueue((qs) => qs.map((q) => (q.tailorId === tid ? mergeRun(q, run) : q)));
          } catch {}
        })
      );
    poll();
    const iv = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(iv);
    };
  }, [activeTailorKey]);

  // ---- load GPT model options for the picker -----------------------------
  useEffect(() => {
    getModels().then((m) => {
      setModels(m.models || []);
      setSelectedModel((cur) => cur || m.default || (m.models && m.models[0]) || "");
    });
  }, []);

  // ---- run an external job search against the backend --------------------
  const runSearch = async (q) => {
    const query = (q ?? searchInput).trim();
    if (!query || searching) return;
    setSearching(true);
    setSearchError(null);
    setSearchStatus("queued");
    setLastQuery(query);
    setSelectedId(null);
    setPanel("profile");
    try {
      const results = await runJobSearch(query, selectedModel, {
        onStatus: (status) => setSearchStatus(status),
      });
      setJobsData(results);
    } catch (e) {
      setSearchError(e?.message || "Search failed");
      setJobsData([]);
    } finally {
      setSearching(false);
      setSearchStatus(null);
    }
  };

  const newSearch = () => {
    setJobsData([]);
    setLastQuery("");
    setSearchInput("");
    setSearchError(null);
    setSelectedId(null);
    setPanel("profile");
  };

  // ---- handlers -----------------------------------------------------------
  const selectJob = (id) => { setSelectedId(id); setPanel("job"); present(); };
  const startTailor = (id) => { setSelectedId(id); setPanel("instructions"); present(); };
  const toProfile = () => { setPanel("profile"); present(); };
  const toQueue = () => { setPanel("queue"); present(); };
  const toJob = () => { if (selectedId) { setPanel("job"); present(); } };
  const startSel = () => { if (selectedId) { setPanel("instructions"); present(); } };
  const addInstrPreset = (txt) => setInstr((cur) => appendNote(cur, txt));

  const confirmTailor = async () => {
    const job = jobsData.find((j) => j.id === selectedId);
    if (!job) return;
    const uid = "q" + uidRef.current;
    uidRef.current += 1;
    const baseAts = typeof job.ats === "number" ? job.ats : 70;
    const item = {
      uid, tailorId: null, jobId: job.id, title: job.title, company: job.company, mono: job.mono,
      baseAts, targetAts: baseAts, changeCount: 0, changes: [], resume: null,
      instr: instr.trim(), progress: 5, stepLabel: "Queued", status: "active",
    };
    setQueue((q) => [item, ...q]);
    setPanel("queue");
    setInstr("");
    present();
    try {
      const run = await apiStartTailor(job.id, item.instr, selectedModel);
      setQueue((q) => q.map((it) => (it.uid === uid ? { ...it, tailorId: run.id } : it)));
    } catch (e) {
      setQueue((q) => q.map((it) => (it.uid === uid ? { ...it, status: "failed", stepLabel: e?.message || "Failed" } : it)));
    }
  };

  const submitPaste = async () => {
    const text = pasteText.trim();
    if (text.length < 20 || pasting) return;
    setPasting(true);
    try {
      const job = await pasteJD(text, selectedModel);
      setJobsData((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setSelectedId(job.id);
      setPanel("job");
      setPasteOpen(false);
      setPasteText("");
      present();
    } catch (e) {
      setSearchError("Couldn't analyze that JD: " + (e?.message || "error"));
    } finally {
      setPasting(false);
    }
  };

  const openView = (uid) => { setViewing(uid); setViewInstr(""); setViewFmt("pdf"); setViewSize("letter"); };
  const closeView = () => setViewing(null);
  const addViewPreset = (txt) => setViewInstr((cur) => appendNote(cur, txt));

  const reOptimize = async () => {
    const item = queue.find((it) => it.uid === viewing);
    if (!item) return;
    const extra = viewInstr.trim();
    const combined = extra
      ? item.instr ? item.instr.replace(/\.?\s*$/, "") + ". " + extra : extra
      : item.instr;
    const uid = item.uid;
    setQueue((q) =>
      q.map((it) =>
        it.uid === uid
          ? { ...it, status: "active", progress: 6, stepLabel: "Queued", tailorId: null, instr: combined, resume: null }
          : it
      )
    );
    setViewing(null);
    setViewInstr("");
    setPanel("queue");
    try {
      const run = await apiStartTailor(item.jobId, combined, selectedModel);
      setQueue((q) => q.map((it) => (it.uid === uid ? { ...it, tailorId: run.id } : it)));
    } catch (e) {
      setQueue((q) => q.map((it) => (it.uid === uid ? { ...it, status: "failed", stepLabel: e?.message || "Failed" } : it)));
    }
  };

  const toggleSet = (id, def) =>
    setToggles((t) => {
      const cur = t[id] === undefined ? def : t[id];
      return { ...t, [id]: !cur };
    });

  // ---- derived values -----------------------------------------------------
  const jobs = jobsData.map((j) => ({
    ...j,
    companyLine: (j.company || "") + (j.location ? " · " + j.location : ""),
    selected: selectedId === j.id,
  }));

  const selRaw = jobsData.find((j) => j.id === selectedId) || null;
  const sel = selRaw ? { ...selRaw, companyLine: selRaw.company + " · " + selRaw.location } : null;

  const dqueue = queue.map((it) => ({
    ...it,
    pct: (typeof it.progress === "number" ? it.progress : 0).toFixed(1) + "%",
    pctNum: Math.round(it.progress || 0),
    stepLabel: it.stepLabel || "Working…",
    active: it.status === "active",
    done: it.status === "done",
    failed: it.status === "failed",
    hasInstr: !!(it.instr && it.instr.length),
    pillText: it.status === "done" ? "Ready" : it.status === "failed" ? "Failed" : "Tailoring…",
    pillBg: it.status === "done" ? "#E7EEE7" : it.status === "failed" ? "#F6E4DF" : "#F1EEE5",
    pillColor: it.status === "done" ? "#2F5A48" : it.status === "failed" ? "#B5462F" : "#8a7a52",
  }));

  const activeN = dqueue.filter((q) => q.active).length;
  const doneN = dqueue.filter((q) => q.done).length;
  let queueHeading = "In progress";
  if (dqueue.length === 0) queueHeading = "Nothing yet";
  else if (activeN === 0) queueHeading = doneN + (doneN === 1 ? " resume ready" : " resumes ready");
  else queueHeading = activeN + " in progress";

  const viewingItem = dqueue.find((q) => q.uid === viewing) || null;
  const viewJob = viewingItem ? jobsData.find((j) => j.id === viewingItem.jobId) : null;
  let view = null;
  if (viewingItem && viewJob) {
    const P = PAGES[viewSize];
    view = {
      ...viewingItem,
      pdfBg: viewFmt === "pdf" ? "#1F4D3F" : "transparent",
      pdfColor: viewFmt === "pdf" ? "#F3F0E8" : "#6b6557",
      docxBg: viewFmt === "docx" ? "#1F4D3F" : "transparent",
      docxColor: viewFmt === "docx" ? "#F3F0E8" : "#6b6557",
      dlLabel: viewFmt === "pdf" ? "Download PDF" : "Download Word (.docx)",
      pageW: Math.round(P.w * PAGE_SCALE) + "px",
      pageH: Math.round(P.h * PAGE_SCALE) + "px",
      sizeName: P.label,
      sizeDims: P.dims,
      sizes: ["letter", "a4", "legal"].map((k) => ({
        key: k, label: PAGES[k].label, sel: k === viewSize, on: () => setViewSize(k),
        bg: k === viewSize ? "#1F4D3F" : "#ffffff", color: k === viewSize ? "#F3F0E8" : "#6b6557",
      })),
      template: viewTemplate,
      templates: [
        { key: "atlas", label: "Atlas" },
        { key: "classic", label: "Classic" },
      ].map((t) => ({ ...t, sel: t.key === viewTemplate, on: () => setViewTemplate(t.key), bg: t.key === viewTemplate ? "#1F4D3F" : "#ffffff", color: t.key === viewTemplate ? "#F3F0E8" : "#6b6557" })),
      keywords: viewJob.skills,
      changes: (viewingItem.changes && viewingItem.changes.length) ? viewingItem.changes : buildChanges(viewJob, viewingItem.instr),
      resume: viewingItem.resume ? adaptResume(viewingItem.resume) : buildResume(viewJob),
      pdfUrl: viewingItem.tailorId ? tailorPdfUrl(viewingItem.tailorId) : null,
      presets: REOPTIMIZE_PRESETS.map((label) => ({ label, on: () => addViewPreset(label) })),
      instrText: viewInstr,
    };
  }

  // ---- settings model -----------------------------------------------------
  const tv = (id, def) => (toggles[id] === undefined ? def : toggles[id]);
  const tog = (id, def, label, sub) => {
    const isOn = tv(id, def);
    return {
      isToggle: true, id, label, sub, on: isOn, onToggle: () => toggleSet(id, def),
      trackBg: isOn ? "#1F4D3F" : "#D9D3C5", knobLeft: isOn ? "19px" : "3px",
    };
  };
  const field = (label, value) => ({ isField: true, label, value });
  const select = (label, value) => ({ isSelect: true, label, value });
  const rowItem = (label, value, action, danger) => ({
    isRow: true, label, value, action,
    labelColor: danger ? "#B5462F" : "#1c1a14",
    btnColor: danger ? "#B5462F" : "#3a362c",
    btnBorder: danger ? "#E7C9BF" : "#E2DDCF",
  });

  const buildPane = (tab) => {
    if (tab === "general")
      return {
        title: "Profile",
        rows: [
          { isAvatar: true, initials: "MR" },
          field("Full name", "Minhazur Rahman"),
          field("What should we call you?", "Minhazur"),
          select("Primary discipline", "Machine Learning"),
          select("Target role level", "Mid–Senior"),
          select("Work preference", "Remote · Full-time"),
          { isTextarea: true, label: "What should Atlas keep in mind?", sub: "Atlas uses this to tune every match and tailored résumé for you." },
        ],
      };
    if (tab === "account")
      return {
        title: "Account",
        rows: [
          field("Email", "minhazduphy@gmail.com"),
          field("Phone", "+1 605 ••• 9482"),
          select("Location", "Sioux Falls, SD"),
          rowItem("Password", "Last changed 3 months ago", "Change"),
          rowItem("Connected accounts", "Google · LinkedIn", "Manage"),
          rowItem("Plan", "Atlas Pro · renews Jul 2026", "Manage"),
          rowItem("Delete account", "Permanently remove your data", "Delete", true),
        ],
      };
    if (tab === "privacy")
      return {
        title: "Privacy",
        rows: [
          tog("p_recruiters", true, "Discoverable by recruiters", "Let verified recruiters find your profile."),
          tog("p_improve", true, "Improve matching with my data", "Anonymised, aggregated, never sold."),
          tog("p_activity", false, "Show activity status", "Display when you were last active."),
          rowItem("Export my data", "Download everything we store about you", "Export"),
        ],
      };
    if (tab === "notifications")
      return {
        title: "Notifications",
        rows: [
          tog("n_match", true, "New role matches", "When a strong-fit role appears."),
          tog("n_done", true, "Tailoring complete", "When a résumé is ready to download."),
          tog("n_remind", true, "Application reminders", "Nudges before saved deadlines."),
          tog("n_digest", false, "Weekly digest", "A Monday summary of new matches."),
          tog("n_product", false, "Product updates", "Occasional news from Atlas."),
        ],
      };
    if (tab === "appearance") {
      const opt = (key, label, swatch) => ({
        key, label, swatch, sel: settingsTheme === key,
        on: () => setSettingsTheme(key), ring: settingsTheme === key ? "#1F4D3F" : "#E2DDCF",
      });
      return {
        title: "Appearance",
        rows: [
          { isTheme: true, label: "Theme", options: [opt("light", "Light", "#FBFBFA"), opt("warm", "Warm", "#F3F0E8"), opt("dark", "Dark", "#17150F")] },
          select("Accent colour", "Forest green"),
          select("Density", "Comfortable"),
          tog("a_motion", false, "Reduce motion", "Minimise animations across Atlas."),
        ],
      };
    }
    if (tab === "saved")
      return { title: "Saved roles", rows: jobsData.slice(0, 4).map((j) => ({ isRole: true, mono: j.mono, title: j.title, company: j.company, score: j.score, action: "View" })) };
    if (tab === "shortlist")
      return { title: "Your shortlist", rows: jobsData.slice(0, 3).map((j) => ({ isRole: true, mono: j.mono, title: j.title, company: j.company, score: j.score, action: "Open" })) };
    return {
      title: "Help & feedback",
      rows: [
        rowItem("Help centre", "Guides, FAQs and walkthroughs", "Open"),
        rowItem("Contact support", "Typically replies within a few hours", "Email"),
        rowItem("Keyboard shortcuts", "Work faster across Atlas", "View"),
        rowItem("What’s new", "Atlas v2.4 · June 2026", "Read"),
        rowItem("Send feedback", "Tell us what to build next", "Write"),
      ],
    };
  };

  const nav = SETTINGS_NAV.map((n) => ({
    ...n,
    sel: n.key === settingsTab,
    on: () => setSettingsTab(n.key),
    bg: n.key === settingsTab ? "#ffffff" : "transparent",
    color: n.key === settingsTab ? "#1c1a14" : "#4f4a3d",
    iconColor: n.key === settingsTab ? "#1F4D3F" : "#8a8472",
    shadow: n.key === settingsTab ? "0 1px 3px rgba(40,36,24,0.10)" : "none",
  }));
  const pane = buildPane(settingsTab);

  // ---- responsive style strings (mirror of the prototype's M object) ------
  const asideStyle =
    "flex:none;background:#17150F;color:#C7C2B4;flex-direction:column;padding:18px 14px 16px;" +
    (narrow
      ? "width:min(84vw,320px);position:fixed;top:0;bottom:0;left:0;z-index:70;box-shadow:0 30px 80px -20px rgba(0,0,0,0.55);" +
        (navOpen ? "display:flex;animation:slideInLeft .3s cubic-bezier(.4,0,.2,1);" : "display:none;")
      : "display:flex;width:clamp(214px,17vw,264px);position:relative;");
  const panelStyle =
    "background:#FBF9F3;border-left:1px solid #E6E1D4;flex-direction:column;" +
    (narrow
      ? "position:fixed;top:0;bottom:0;left:0;width:100%;z-index:60;" +
        (panelOpen ? "display:flex;animation:slideInRight .32s cubic-bezier(.4,0,.2,1);" : "display:none;")
      : "display:flex;width:clamp(330px,26vw,408px);flex:none;position:relative;");
  const scrimStyle =
    "position:fixed;inset:0;z-index:65;background:rgba(0,0,0,0.42);transition:opacity .25s ease;" +
    (navOpen ? "opacity:1;pointer-events:auto;" : "opacity:0;pointer-events:none;");
  const m = {
    narrow,
    previewBackdrop:
      "position:absolute;inset:0;z-index:85;background:rgba(23,21,15,0.46);display:flex;align-items:center;justify-content:center;animation:fadeIn .2s ease;" +
      (narrow ? "padding:0;" : "padding:30px;"),
    previewCard:
      "background:#FBF9F3;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 40px 100px rgba(0,0,0,0.45);animation:modalIn .28s cubic-bezier(.4,0,.2,1);" +
      (narrow ? "width:100%;height:100%;" : "width:100%;max-width:1080px;height:100%;border-radius:20px;"),
    previewBody: "flex:1;display:flex;min-height:0;" + (narrow ? "flex-direction:column;" : ""),
    previewDoc: (narrow ? "flex:none;height:54vh;" : "flex:1;") + "display:flex;flex-direction:column;min-width:0;background:#E4E0D6;",
    previewControls:
      "background:#FBF9F3;display:flex;flex-direction:column;" +
      (narrow ? "width:100%;border-top:1px solid #E6E1D4;flex:1;min-height:0;" : "width:346px;flex:none;border-left:1px solid #E6E1D4;"),
    settingsBackdrop:
      "position:absolute;inset:0;z-index:95;background:rgba(23,21,15,0.5);display:flex;align-items:center;justify-content:center;animation:fadeIn .2s ease;" +
      (narrow ? "padding:0;" : "padding:34px;"),
    settingsModal:
      "background:#FBF9F3;overflow:hidden;display:flex;animation:modalIn .28s cubic-bezier(.4,0,.2,1);" +
      (narrow ? "width:100%;height:100%;" : "width:100%;max-width:1000px;height:100%;border-radius:22px;box-shadow:0 50px 120px rgba(0,0,0,0.5);"),
    settingsRail:
      "flex:none;background:#F1EEE5;border-right:1px solid #E6E1D4;display:flex;flex-direction:column;" +
      (narrow ? "width:68px;padding:14px 8px 12px;align-items:center;" : "width:284px;padding:22px 16px 16px;"),
  };

  // -------------------------------------------------------------------------
  return (
    <div style={sx("position:fixed;inset:0;background:#E8E5DE;overflow:hidden;")}>
      <div style={sx("position:absolute;inset:0;background:#F3F0E8;overflow:hidden;display:flex;")}>

        {/* mobile scrim behind the nav drawer */}
        {narrow && <div onClick={() => setNavOpen(false)} style={sx(scrimStyle)} />}

        {/* ============================= SIDEBAR ============================= */}
        <aside style={sx(asideStyle)}>
          <div style={sx("display:flex;align-items:center;gap:10px;padding:4px 6px 16px;")}>
            <div style={sx("width:30px;height:30px;border-radius:9px;background:linear-gradient(150deg,#2F6B54,#1F4D3F);display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:17px;color:#F3F0E8;font-weight:600;")}>A</div>
            <div style={sx("font-family:Newsreader,serif;font-size:17px;color:#F3F0E8;font-weight:500;letter-spacing:0.01em;")}>Atlas</div>
            <span style={sx("margin-left:auto;color:#6f6a5b;font-size:13px;")}>⌄</span>
          </div>

          <button onClick={newSearch} style={sx("display:flex;align-items:center;gap:9px;width:100%;border:none;cursor:pointer;background:#26241B;color:#EDE9DD;border-radius:11px;padding:11px 13px;font-size:13.5px;font-weight:500;text-align:left;")}>
            <span style={sx("font-size:15px;line-height:1;")}>＋</span> New search
          </button>

          <div style={sx("font-size:11px;letter-spacing:0.09em;color:#6f6a5b;font-weight:600;margin:22px 8px 9px;")}>YOUR WORKSPACE</div>
          <button onClick={toProfile} style={sx("display:flex;align-items:center;gap:10px;width:100%;border:none;cursor:pointer;background:transparent;color:#C7C2B4;border-radius:9px;padding:9px 9px;font-size:13.5px;text-align:left;")}>
            <span style={sx("width:6px;height:6px;border-radius:50%;background:#8a8472;")} /> Your profile
          </button>
          <button onClick={toQueue} style={sx("display:flex;align-items:center;gap:10px;width:100%;border:none;cursor:pointer;background:transparent;color:#C7C2B4;border-radius:9px;padding:9px 9px;font-size:13.5px;text-align:left;")}>
            <span style={sx("width:6px;height:6px;border-radius:50%;background:#3E9B7B;")} /> Tailored resumes
            <span style={sx("margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:7px;background:#26241B;color:#9bd3bd;font-size:11.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;")}>{dqueue.length}</span>
          </button>
          <button style={sx("display:flex;align-items:center;gap:10px;width:100%;border:none;cursor:pointer;background:transparent;color:#C7C2B4;border-radius:9px;padding:9px 9px;font-size:13.5px;text-align:left;")}>
            <span style={sx("width:6px;height:6px;border-radius:50%;background:#8a8472;")} /> Applications
            <span style={sx("margin-left:auto;color:#6f6a5b;font-size:12px;")}>1</span>
          </button>

          <div style={sx("font-size:11px;letter-spacing:0.09em;color:#6f6a5b;font-weight:600;margin:22px 8px 9px;")}>RECENT</div>
          <div style={sx("display:flex;flex-direction:column;gap:1px;")}>
            <div style={sx("padding:8px 9px;border-radius:8px;font-size:13px;color:#A8A294;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#201E16;")}>GenAI & agents · remote</div>
            <div style={sx("padding:8px 9px;border-radius:8px;font-size:13px;color:#A8A294;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>MLOps / ML platform roles</div>
            <div style={sx("padding:8px 9px;border-radius:8px;font-size:13px;color:#A8A294;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>Applied science + research</div>
          </div>

          <div style={sx("flex:1;")} />

          <div onClick={() => setSettingsOpen(true)} style={sx("display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;background:#201E16;cursor:pointer;")}>
            <div style={sx("width:32px;height:32px;border-radius:50%;background:linear-gradient(150deg,#C98B5A,#9A5E36);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#fff;")}>MR</div>
            <div style={sx("line-height:1.3;min-width:0;")}>
              <div style={sx("font-size:13px;color:#EDE9DD;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>Minhazur Rahman</div>
              <div style={sx("font-size:11.5px;color:#807a6b;")}>Data Scientist / System Architect</div>
            </div>
            <span style={sx("margin-left:auto;color:#6f6a5b;font-size:13px;")}>⌃</span>
          </div>
        </aside>

        {/* ============================= CHAT =============================== */}
        <main style={sx("flex:1;min-width:0;background:#F3F0E8;display:flex;flex-direction:column;")}>
          {narrow && (
            <div style={sx("display:flex;align-items:center;gap:12px;padding:11px 14px;border-bottom:1px solid #2A2820;background:#17150F;flex:none;")}>
              <button onClick={() => setNavOpen((v) => !v)} style={sx("width:38px;height:38px;border:none;background:#26241B;color:#EDE9DD;border-radius:10px;cursor:pointer;font-size:17px;display:flex;align-items:center;justify-content:center;")}>☰</button>
              <div style={sx("display:flex;align-items:center;gap:8px;")}>
                <div style={sx("width:26px;height:26px;border-radius:7px;background:linear-gradient(150deg,#2F6B54,#1F4D3F);display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:14px;color:#F3F0E8;font-weight:600;")}>A</div>
                <span style={sx("font-family:Newsreader,serif;font-size:17px;color:#F3F0E8;font-weight:500;")}>Atlas</span>
              </div>
              <button onClick={() => setSettingsOpen(true)} style={sx("margin-left:auto;width:34px;height:34px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(150deg,#C98B5A,#9A5E36);color:#fff;font-size:11px;font-weight:700;")}>MR</button>
            </div>
          )}

          <div style={sx("padding:22px clamp(24px,4vw,56px) 16px;border-bottom:1px solid #E6E1D4;")}>
            <div style={sx("max-width:920px;margin:0 auto;display:flex;align-items:flex-start;gap:14px;")}>
              <div style={sx("min-width:0;")}>
                <div style={sx("font-family:Newsreader,serif;font-size:23px;color:#1c1a14;font-weight:500;letter-spacing:-0.01em;")}>Roles that fit you</div>
                <div style={sx("font-size:13px;color:#8a8472;margin-top:2px;")}>{searching ? "Searching…" : jobs.length ? `${jobs.length} matches · ranked by fit · synced to your profile` : "Search to find roles that fit you"}</div>
              </div>
              <div style={sx("margin-left:auto;display:inline-flex;align-items:center;gap:7px;background:#E7EEE7;color:#2F5A48;border-radius:999px;padding:6px 12px;font-size:12px;font-weight:600;white-space:nowrap;")}>
                <span style={sx("width:7px;height:7px;border-radius:50%;background:#3E9B7B;")} /> Profile synced
              </div>
            </div>
          </div>

          <div className="scry" style={sx("flex:1;overflow-y:auto;padding:24px clamp(24px,4vw,56px) 14px;")}>
            <div style={sx("max-width:920px;margin:0 auto;")}>
              <div style={sx("display:flex;justify-content:flex-end;gap:11px;margin-bottom:22px;")}>
                <div style={sx("max-width:64%;background:#E9E3D5;color:#2a271f;border-radius:16px 16px 4px 16px;padding:11px 15px;font-size:14px;line-height:1.5;")}>{lastQuery || "Find GenAI / ML engineering roles that match my profile — remote-friendly, senior."}</div>
                <div style={sx("width:30px;height:30px;flex:none;border-radius:50%;background:linear-gradient(150deg,#C98B5A,#9A5E36);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;")}>MR</div>
              </div>

              <div style={sx("display:flex;gap:12px;")}>
                <div style={sx("width:30px;height:30px;flex:none;border-radius:9px;background:linear-gradient(150deg,#2F6B54,#1F4D3F);display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:15px;color:#F3F0E8;font-weight:600;")}>A</div>
                <div style={sx("min-width:0;flex:1;")}>
                  <div style={sx("display:flex;align-items:center;gap:8px;margin-bottom:7px;")}>
                    <span style={sx("font-size:13.5px;font-weight:600;color:#1c1a14;")}>Atlas</span>
                    <span style={sx("font-size:12px;color:#a8a294;")}>{searching ? "searching…" : `found ${jobs.length} roles`}</span>
                  </div>
                  <div style={sx("font-size:14px;line-height:1.55;color:#37342b;margin-bottom:16px;")}>
                    {searchError
                      ? <span style={{ color: "#B5462F" }}>Couldn’t reach the jobs service: {searchError}</span>
                      : searching
                      ? "Searching live job boards and scoring each role against your profile…"
                      : jobs.length
                      ? <>Here are your <strong style={{ fontWeight: 600 }}>{jobs.length} strongest matches</strong>, ranked by fit. Open a role to see how you line up — or tailor your resume to it.</>
                      : "Type a search below — e.g. “Senior GenAI engineer, remote” — and I’ll find and rank real roles against your profile."}
                  </div>

                  {searching && (
                    <div style={sx("display:flex;align-items:center;gap:9px;padding:14px 16px;background:#fff;border:1px solid #E6E1D4;border-radius:14px;margin-bottom:12px;")}>
                      <span style={sx("width:9px;height:9px;border-radius:50%;background:#2F6B54;animation:pulsedot 1s ease-in-out infinite;")} />
                      <span style={sx("font-size:13px;color:#5f5949;")}>{`Finding and scoring roles${searchStatus ? " · " + searchStatus : ""}…`}</span>
                    </div>
                  )}

                  <div style={sx("display:flex;flex-direction:column;gap:12px;")}>
                    {jobs.map((job) => (
                      <div key={job.id} onClick={() => selectJob(job.id)} style={sx("position:relative;background:#FFFFFF;border:1px solid #E6E1D4;border-radius:17px;padding:15px 17px;cursor:pointer;box-shadow:0 1px 2px rgba(40,36,24,0.04);")}>
                        {job.selected && <div style={sx("position:absolute;inset:-1px;border:2px solid #1F4D3F;border-radius:17px;pointer-events:none;")} />}
                        <div style={sx("display:flex;gap:13px;align-items:flex-start;")}>
                          <div style={sx("width:42px;height:42px;flex:none;border-radius:11px;background:#EEEAE0;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:19px;color:#1F4D3F;font-weight:600;")}>{job.mono}</div>
                          <div style={sx("min-width:0;flex:1;padding-top:1px;")}>
                            <div style={sx("font-family:Newsreader,serif;font-size:17.5px;color:#1c1a14;font-weight:500;line-height:1.2;")}>{job.title}</div>
                            <div style={sx("font-size:13px;color:#7c7563;margin-top:2px;")}>{job.companyLine}</div>
                          </div>
                        </div>

                        <div style={sx("font-size:13px;line-height:1.5;color:#5f5949;margin:11px 0 11px;padding-left:1px;")}>{job.why}</div>

                        <div style={sx("display:flex;align-items:flex-end;justify-content:space-between;gap:12px;")}>
                          <div style={sx("display:flex;flex-direction:column;gap:10px;min-width:0;")}>
                            <div style={sx("display:flex;flex-wrap:wrap;gap:6px;")}>
                              {job.skills.map((skill) => (
                                <span key={skill} style={sx("font-size:11.5px;color:#2F5A48;background:#E9EFE9;border:1px solid #D8E4D7;border-radius:7px;padding:4px 9px;font-weight:500;white-space:nowrap;")}>{skill}</span>
                              ))}
                            </div>
                            <button onClick={(e) => { e.stopPropagation(); startTailor(job.id); }} style={sx("align-self:flex-start;display:inline-flex;align-items:center;gap:7px;border:none;cursor:pointer;background:#1F4D3F;color:#F3F0E8;border-radius:10px;padding:9px 15px;font-size:13px;font-weight:600;")}>
                              Tailor Resume <span style={sx("font-size:14px;line-height:1;")}>→</span>
                            </button>
                          </div>

                          <div style={sx("display:flex;flex-direction:column;align-items:center;gap:3px;flex:none;")}>
                            <FitRing score={job.score} size={56} />
                            <span style={sx("font-size:9.5px;letter-spacing:0.1em;color:#a8a294;font-weight:700;")}>FIT</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div style={sx("padding:12px clamp(24px,4vw,56px) 18px;border-top:1px solid #E6E1D4;background:#F3F0E8;")}>
            <div style={sx("max-width:920px;margin:0 auto;")}>
              <div style={sx("display:flex;align-items:center;gap:7px;margin-bottom:11px;")}>
                <span style={sx("font-size:12px;font-weight:600;color:#2F5A48;background:#E7EEE7;border-radius:999px;padding:5px 11px;")}>Matches · {jobs.length}</span>
                <span style={sx("font-size:12px;color:#7c7563;background:#EDE9DD;border-radius:999px;padding:5px 11px;")}>Saved · 3</span>
                <span style={sx("font-size:12px;color:#7c7563;background:#EDE9DD;border-radius:999px;padding:5px 11px;")}>Applied · 1</span>
                <button onClick={() => setPasteOpen(true)} style={sx("font-size:12px;color:#2F5A48;background:#fff;border:1px solid #D8E4D7;border-radius:999px;padding:5px 11px;cursor:pointer;font-weight:600;")}>＋ Paste JD</button>
                <div style={sx("margin-left:auto;display:flex;align-items:center;gap:6px;")}>
                  <span style={sx("font-size:11px;color:#a8a294;font-weight:600;")}>Model</span>
                  <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} style={sx("border:1px solid #E2DDCF;background:#fff;color:#3a362c;border-radius:8px;padding:4px 8px;font-size:12px;cursor:pointer;")}>
                    {models.length === 0 && <option value="">default</option>}
                    {models.map((mid) => (<option key={mid} value={mid}>{mid}</option>))}
                  </select>
                </div>
              </div>
              <div style={sx("display:flex;align-items:center;gap:10px;background:#FFFFFF;border:1px solid #E2DDCF;border-radius:14px;padding:11px 12px 11px 16px;box-shadow:0 1px 2px rgba(40,36,24,0.04);")}>
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") runSearch(); }}
                  placeholder="Search roles — e.g. Senior GenAI engineer, remote"
                  style={sx("flex:1;border:none;outline:none;background:transparent;font-size:14px;color:#2a271f;")}
                />
                <button onClick={() => runSearch()} disabled={searching || !searchInput.trim()} style={{ ...sx("width:34px;height:34px;flex:none;border:none;cursor:pointer;border-radius:10px;background:#1F4D3F;color:#F3F0E8;font-size:15px;display:flex;align-items:center;justify-content:center;"), opacity: searching || !searchInput.trim() ? 0.5 : 1 }}>{searching ? "…" : "↑"}</button>
              </div>
            </div>
          </div>
        </main>

        {/* =========================== RIGHT PANEL ========================== */}
        <section style={sx(panelStyle)}>
          {narrow && (
            <div style={sx("display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #E6E1D4;background:#FBF9F3;flex:none;")}>
              <button onClick={() => setPanelOpen(false)} style={sx("display:inline-flex;align-items:center;gap:6px;border:1px solid #E2DDCF;background:#fff;color:#3a362c;border-radius:10px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer;")}>
                <span style={sx("font-size:15px;line-height:1;")}>‹</span> Back
              </button>
              <span style={sx("font-size:13px;color:#8a8472;")}>Atlas workspace</span>
            </div>
          )}
          {panel === "profile" && <ProfilePanel />}
          {panel === "job" && sel && <JobPanel sel={sel} onClose={toProfile} onTailor={startSel} />}
          {panel === "instructions" && sel && (
            <InstructionsPanel sel={sel} instr={instr} setInstr={setInstr} presets={INSTRUCTION_PRESETS} addPreset={addInstrPreset} onBack={toJob} onConfirm={confirmTailor} />
          )}
          {panel === "queue" && <QueuePanel heading={queueHeading} queue={dqueue} onNew={toProfile} onView={openView} />}
        </section>

        {/* ========================= RÉSUMÉ PREVIEW ========================= */}
        {view && (
          <ResumePreview
            m={m}
            view={view}
            onSetPdf={() => setViewFmt("pdf")}
            onSetDocx={() => setViewFmt("docx")}
            onClose={closeView}
            viewInstr={viewInstr}
            setViewInstr={setViewInstr}
            onReoptimize={reOptimize}
          />
        )}

        {/* ============================= SETTINGS =========================== */}
        {settingsOpen && (
          <SettingsModal
            m={m}
            nav={nav}
            pane={pane}
            keepInMind={keepInMind}
            setKeepInMind={setKeepInMind}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {/* ============================ PASTE A JD ========================== */}
        {pasteOpen && (
          <div style={sx("position:absolute;inset:0;z-index:96;background:rgba(23,21,15,0.5);display:flex;align-items:center;justify-content:center;padding:24px;animation:fadeIn .2s ease;")}>
            <div style={sx("width:100%;max-width:640px;background:#FBF9F3;border-radius:18px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 40px 100px rgba(0,0,0,0.45);animation:modalIn .28s cubic-bezier(.4,0,.2,1);")}>
              <div style={sx("display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-bottom:1px solid #E6E1D4;")}>
                <div style={sx("font-family:Newsreader,serif;font-size:19px;color:#1c1a14;font-weight:500;")}>Paste a job description</div>
                <button onClick={() => setPasteOpen(false)} style={sx("width:30px;height:30px;border:1px solid #E2DDCF;background:#fff;border-radius:8px;cursor:pointer;color:#7c7563;")}>✕</button>
              </div>
              <div style={sx("padding:18px 20px;")}>
                <div style={sx("font-size:13px;color:#7c7563;margin-bottom:10px;")}>Atlas will extract the role, score your fit, and save it as a card you can tailor.</div>
                <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Paste the full job description here…" style={sx("width:100%;min-height:220px;resize:vertical;border:1px solid #E2DDCF;background:#fff;border-radius:12px;padding:13px 14px;font-size:13.5px;line-height:1.5;color:#2a271f;")} />
              </div>
              <div style={sx("padding:0 20px 18px;display:flex;gap:10px;justify-content:flex-end;")}>
                <button onClick={() => setPasteOpen(false)} style={sx("border:1px solid #E2DDCF;background:#fff;color:#5f5949;border-radius:11px;padding:11px 16px;font-size:13.5px;font-weight:500;cursor:pointer;")}>Cancel</button>
                <button onClick={submitPaste} disabled={pasting || pasteText.trim().length < 20} style={{ ...sx("border:none;background:#1F4D3F;color:#F3F0E8;border-radius:11px;padding:11px 18px;font-size:13.5px;font-weight:600;cursor:pointer;"), opacity: pasting || pasteText.trim().length < 20 ? 0.5 : 1 }}>{pasting ? "Analyzing…" : "Analyze & save"}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* =========================================================================
   Presentational sub-views. They read only props, so they're easy to lift
   into their own files later.
   ========================================================================= */

const LABEL = "font-size:11px;letter-spacing:0.1em;color:#a8a294;font-weight:700;";

function ProfilePanel() {
  return (
    <div className="scry" style={sx("flex:1;overflow-y:auto;padding:24px 24px 28px;")}>
      <div style={sx("display:flex;align-items:center;justify-content:space-between;")}>
        <span style={sx(LABEL)}>YOUR PROFILE</span>
        <span style={sx("font-size:12px;color:#2F5A48;font-weight:600;cursor:pointer;")}>Edit</span>
      </div>
      <div style={sx("display:flex;align-items:center;gap:13px;margin-top:16px;")}>
        <div style={sx("width:52px;height:52px;flex:none;border-radius:50%;background:linear-gradient(150deg,#C98B5A,#9A5E36);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:700;color:#fff;")}>MR</div>
        <div>
          <div style={sx("font-family:Newsreader,serif;font-size:22px;color:#1c1a14;font-weight:500;line-height:1.15;")}>{CAND.name}</div>
          <div style={sx("font-size:13px;color:#7c7563;margin-top:2px;")}>{CAND.roleLine}</div>
        </div>
      </div>
      <div style={sx("font-size:13.5px;line-height:1.6;color:#4f4a3d;margin-top:16px;")}>{CAND.summary}</div>

      <div style={sx(LABEL + "margin:24px 0 10px;")}>TOP SKILLS</div>
      <div style={sx("display:flex;flex-wrap:wrap;gap:7px;")}>
        {CAND.skills.map((s) => (
          <span key={s} style={sx("font-size:12px;color:#2F5A48;background:#E9EFE9;border:1px solid #D8E4D7;border-radius:8px;padding:5px 11px;font-weight:500;")}>{s}</span>
        ))}
      </div>

      <div style={sx(LABEL + "margin:24px 0 10px;")}>EXPERIENCE</div>
      <div style={sx("display:flex;flex-direction:column;gap:2px;")}>
        {CAND.exp.map((e) => (
          <div key={e.company} style={sx("display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid #ECE7DA;")}>
            <div style={sx("min-width:0;")}>
              <div style={sx("font-size:14px;color:#1c1a14;font-weight:500;")}>{e.role}</div>
              <div style={sx("font-size:12.5px;color:#8a8472;")}>{e.company}</div>
            </div>
            <div style={sx("font-size:12px;color:#a8a294;white-space:nowrap;font-variant-numeric:tabular-nums;")}>{e.period}</div>
          </div>
        ))}
      </div>

      <div style={sx("margin-top:22px;background:#F1EEE5;border:1px dashed #D8D2C2;border-radius:13px;padding:15px 16px;font-size:13px;line-height:1.55;color:#6b6557;")}>
        <span style={sx("color:#1F4D3F;font-weight:600;")}>Pick a role →</span> see exactly how you match, then tailor your resume to it in one click.
      </div>
    </div>
  );
}

function JobPanel({ sel, onClose, onTailor }) {
  return (
    <>
      <div className="scry" style={sx("flex:1;overflow-y:auto;padding:22px 24px 16px;")}>
        <div style={sx("display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;")}>
          <span style={sx(LABEL)}>ROLE DETAIL</span>
          <button onClick={onClose} style={sx("width:28px;height:28px;border:1px solid #E2DDCF;background:#fff;border-radius:8px;cursor:pointer;color:#7c7563;font-size:14px;display:flex;align-items:center;justify-content:center;")}>✕</button>
        </div>
        <div style={sx("display:flex;gap:13px;align-items:flex-start;")}>
          <div style={sx("width:46px;height:46px;flex:none;border-radius:12px;background:#EEEAE0;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:21px;color:#1F4D3F;font-weight:600;")}>{sel.mono}</div>
          <div style={sx("min-width:0;")}>
            <div style={sx("font-family:Newsreader,serif;font-size:21px;color:#1c1a14;font-weight:500;line-height:1.18;")}>{sel.title}</div>
            <div style={sx("font-size:13px;color:#7c7563;margin-top:3px;")}>{sel.companyLine} · {sel.type}</div>
          </div>
        </div>

        <div style={sx("display:flex;align-items:center;gap:14px;margin-top:18px;padding:15px;background:#F1F4EF;border:1px solid #E0E8DE;border-radius:14px;")}>
          <FitRing score={sel.score} size={60} track="#DCE5D9" />
          <div>
            <div style={sx("font-size:14px;font-weight:600;color:#1F4D3F;")}>{sel.verdict}</div>
            <div style={sx("font-size:12.5px;color:#5f5949;line-height:1.45;margin-top:2px;")}>{sel.why}</div>
          </div>
        </div>

        <div style={sx(LABEL + "margin:22px 0 9px;")}>WHY YOU FIT</div>
        <div style={sx("display:flex;flex-direction:column;gap:9px;")}>
          {sel.reasons.map((r) => (
            <div key={r} style={sx("display:flex;gap:9px;align-items:flex-start;font-size:13.5px;line-height:1.45;color:#3a362c;")}>
              <span style={sx("color:#2F6B54;font-weight:700;flex:none;margin-top:1px;")}>✓</span> {r}
            </div>
          ))}
        </div>

        <div style={sx(LABEL + "margin:22px 0 9px;")}>WHAT THEY WANT</div>
        <div style={sx("display:flex;flex-direction:column;gap:9px;")}>
          {sel.wants.map((w) => (
            <div key={w} style={sx("display:flex;gap:9px;align-items:flex-start;font-size:13.5px;line-height:1.45;color:#3a362c;")}>
              <span style={sx("width:5px;height:5px;border-radius:50%;background:#b9b3a3;flex:none;margin-top:7px;")} /> {w}
            </div>
          ))}
        </div>
      </div>
      <div style={sx("padding:14px 22px 18px;border-top:1px solid #E6E1D4;display:flex;gap:10px;")}>
        <button onClick={onTailor} style={sx("flex:1;border:none;cursor:pointer;background:#1F4D3F;color:#F3F0E8;border-radius:12px;padding:13px;font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px;")}>Tailor Resume <span style={sx("font-size:15px;")}>→</span></button>
        <button style={sx("flex:none;border:1px solid #E2DDCF;background:#fff;color:#5f5949;border-radius:12px;padding:13px 16px;font-size:14px;font-weight:500;cursor:pointer;")}>Save</button>
      </div>
    </>
  );
}

function InstructionsPanel({ sel, instr, setInstr, presets, addPreset, onBack, onConfirm }) {
  return (
    <>
      <div className="scry" style={sx("flex:1;overflow-y:auto;padding:22px 24px 16px;")}>
        <div style={sx("display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;")}>
          <span style={sx(LABEL)}>TAILOR RESUME</span>
          <button onClick={onBack} style={sx("width:28px;height:28px;border:1px solid #E2DDCF;background:#fff;border-radius:8px;cursor:pointer;color:#7c7563;font-size:14px;display:flex;align-items:center;justify-content:center;")}>✕</button>
        </div>
        <div style={sx("display:flex;gap:11px;align-items:center;padding:12px 14px;background:#F1F4EF;border:1px solid #E0E8DE;border-radius:13px;")}>
          <div style={sx("width:36px;height:36px;flex:none;border-radius:10px;background:#fff;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:17px;color:#1F4D3F;font-weight:600;")}>{sel.mono}</div>
          <div style={sx("min-width:0;")}>
            <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;line-height:1.2;")}>{sel.title}</div>
            <div style={sx("font-size:12.5px;color:#7c7563;")}>{sel.companyLine}</div>
          </div>
        </div>

        <div style={sx("font-family:Newsreader,serif;font-size:19px;color:#1c1a14;font-weight:500;margin:22px 0 4px;")}>
          Add instructions <span style={sx("font-size:13px;color:#a8a294;font-weight:400;font-family:-apple-system,system-ui,sans-serif;")}>· optional</span>
        </div>
        <div style={sx("font-size:13px;line-height:1.5;color:#7c7563;margin-bottom:13px;")}>Tell Atlas what to emphasize — a specific achievement, the tone, or keywords to hit. Or skip and we&apos;ll optimize from your profile.</div>

        <textarea value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. Lead with the agentic NL-to-SQL system at Levo and quantify the impact…" style={sx("width:100%;min-height:104px;resize:none;border:1px solid #E2DDCF;background:#fff;border-radius:13px;padding:13px 14px;font-size:13.5px;line-height:1.5;color:#2a271f;")} />

        <div style={sx("font-size:11px;letter-spacing:0.08em;color:#a8a294;font-weight:700;margin:18px 0 9px;")}>QUICK ADD</div>
        <div style={sx("display:flex;flex-wrap:wrap;gap:7px;")}>
          {presets.map((p) => (
            <button key={p} onClick={() => addPreset(p)} style={sx("font-size:12.5px;color:#3a362c;background:#fff;border:1px solid #E2DDCF;border-radius:9px;padding:7px 12px;cursor:pointer;font-weight:500;")}>+ {p}</button>
          ))}
        </div>
      </div>
      <div style={sx("padding:14px 22px 18px;border-top:1px solid #E6E1D4;display:flex;gap:10px;")}>
        <button onClick={onConfirm} style={sx("flex:1;border:none;cursor:pointer;background:#1F4D3F;color:#F3F0E8;border-radius:12px;padding:13px;font-size:14px;font-weight:600;")}>Start tailoring</button>
        <button onClick={onConfirm} style={sx("flex:none;border:1px solid #E2DDCF;background:#fff;color:#5f5949;border-radius:12px;padding:13px 16px;font-size:14px;font-weight:500;cursor:pointer;")}>Skip</button>
      </div>
    </>
  );
}

function QueuePanel({ heading, queue, onNew, onView }) {
  return (
    <>
      <div style={sx("display:flex;align-items:center;justify-content:space-between;padding:20px 24px 14px;border-bottom:1px solid #E6E1D4;")}>
        <div>
          <div style={sx(LABEL)}>TAILORING</div>
          <div style={sx("font-family:Newsreader,serif;font-size:19px;color:#1c1a14;font-weight:500;margin-top:2px;")}>{heading}</div>
        </div>
        <button onClick={onNew} style={sx("border:1px solid #E2DDCF;background:#fff;color:#2F5A48;border-radius:10px;padding:8px 13px;font-size:12.5px;font-weight:600;cursor:pointer;white-space:nowrap;")}>＋ New</button>
      </div>
      <div className="scry" style={sx("flex:1;overflow-y:auto;padding:16px 24px 24px;display:flex;flex-direction:column;gap:13px;")}>
        {queue.map((item) => (
          <div key={item.uid} style={sx("background:#fff;border:1px solid #E6E1D4;border-radius:15px;padding:15px 16px;box-shadow:0 1px 2px rgba(40,36,24,0.04);")}>
            <div style={sx("display:flex;align-items:center;gap:11px;")}>
              <div style={sx("width:38px;height:38px;flex:none;border-radius:10px;background:#EEEAE0;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:17px;color:#1F4D3F;font-weight:600;")}>{item.mono}</div>
              <div style={sx("min-width:0;flex:1;")}>
                <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>{item.title}</div>
                <div style={sx("font-size:12.5px;color:#7c7563;")}>{item.company}</div>
              </div>
              <span style={{ ...sx("font-size:11.5px;font-weight:700;border-radius:7px;padding:4px 9px;white-space:nowrap;"), background: item.pillBg, color: item.pillColor }}>{item.pillText}</span>
            </div>

            <div style={sx("margin-top:13px;height:7px;border-radius:99px;background:#ECE7DA;overflow:hidden;")}>
              <div style={{ ...sx("height:100%;border-radius:99px;background:linear-gradient(90deg,#2F6B54,#3E9B7B);transition:width .42s ease;"), width: item.pct }} />
            </div>

            {item.active && (
              <div style={sx("display:flex;align-items:center;gap:8px;margin-top:11px;")}>
                <span style={sx("width:7px;height:7px;border-radius:50%;background:#2F6B54;animation:pulsedot 1s ease-in-out infinite;")} />
                <span style={sx("font-size:12.5px;color:#5f5949;")}>{item.stepLabel}</span>
                <span style={sx("margin-left:auto;font-size:12px;color:#a8a294;font-variant-numeric:tabular-nums;")}>{item.pctNum}%</span>
              </div>
            )}

            {item.done && (
              <div style={sx("margin-top:12px;")}>
                <div style={sx("display:flex;align-items:center;gap:8px;flex-wrap:wrap;")}>
                  <span style={sx("font-size:11.5px;font-weight:600;color:#2F5A48;background:#E7EEE7;border-radius:7px;padding:4px 9px;")}>ATS {item.baseAts} → {item.targetAts}</span>
                  <span style={sx("font-size:11.5px;font-weight:600;color:#7c7563;background:#F1EEE5;border-radius:7px;padding:4px 9px;")}>{item.changeCount} edits</span>
                </div>
                {item.hasInstr && (
                  <div style={sx("font-size:12.5px;color:#7c7563;font-style:italic;line-height:1.45;margin-top:10px;border-left:2px solid #D8E4D7;padding-left:10px;")}>“{item.instr}”</div>
                )}
                <div style={sx("display:flex;gap:9px;margin-top:13px;")}>
                  <button onClick={() => onView(item.uid)} style={sx("flex:1;border:none;cursor:pointer;background:#1F4D3F;color:#F3F0E8;border-radius:10px;padding:10px;font-size:13px;font-weight:600;")}>View resume</button>
                  <button onClick={() => item.tailorId && window.open(tailorPdfUrl(item.tailorId), "_blank")} title="Download PDF" style={sx("flex:none;border:1px solid #E2DDCF;background:#fff;color:#5f5949;border-radius:10px;padding:10px 14px;font-size:13px;font-weight:500;cursor:pointer;")}>↓</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function ResumePreview({ m, view, onSetPdf, onSetDocx, onClose, viewInstr, setViewInstr, onReoptimize }) {
  const r = view.resume;
  return (
    <div style={sx(m.previewBackdrop)}>
      <div style={sx(m.previewCard)}>
        <div style={sx("display:flex;align-items:center;gap:13px;padding:14px 18px;border-bottom:1px solid #E6E1D4;background:#fff;flex:none;")}>
          <div style={sx("width:34px;height:34px;flex:none;border-radius:9px;background:#EEEAE0;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:16px;color:#1F4D3F;font-weight:600;")}>{view.mono}</div>
          <div style={sx("min-width:0;")}>
            <div style={sx("font-size:15px;font-weight:600;color:#1c1a14;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>Tailored résumé · {view.title}</div>
            <div style={sx("font-size:12px;color:#8a8472;")}>{view.company} · ready to download</div>
          </div>
          <div style={sx("margin-left:auto;display:flex;background:#EDE9DD;border-radius:9px;padding:3px;flex:none;")}>
            <button onClick={onSetPdf} style={{ ...sx("border:none;cursor:pointer;border-radius:7px;padding:6px 15px;font-size:12.5px;font-weight:600;"), background: view.pdfBg, color: view.pdfColor }}>PDF</button>
            <button onClick={onSetDocx} style={{ ...sx("border:none;cursor:pointer;border-radius:7px;padding:6px 15px;font-size:12.5px;font-weight:600;"), background: view.docxBg, color: view.docxColor }}>Word</button>
          </div>
          <button onClick={onClose} style={sx("width:32px;height:32px;flex:none;border:1px solid #E2DDCF;background:#fff;border-radius:9px;cursor:pointer;color:#7c7563;font-size:15px;display:flex;align-items:center;justify-content:center;")}>✕</button>
        </div>

        <div style={sx(m.previewBody)}>
          {/* document */}
          <div style={sx(m.previewDoc)}>
            <div style={sx("flex:none;display:flex;align-items:center;gap:11px;padding:11px 22px;border-bottom:1px solid #D8D2C2;flex-wrap:wrap;")}>
              <span style={sx("font-size:11px;letter-spacing:0.1em;color:#8a8472;font-weight:700;")}>TEMPLATE</span>
              <div style={sx("display:flex;gap:6px;")}>
                {view.templates.map((t) => (
                  <button key={t.key} onClick={t.on} style={{ ...sx("border:1px solid #E2DDCF;cursor:pointer;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;"), background: t.bg, color: t.color }}>{t.label}</button>
                ))}
              </div>
              <span style={sx("width:1px;height:18px;background:#D8D2C2;")} />
              <span style={sx("font-size:11px;letter-spacing:0.1em;color:#8a8472;font-weight:700;")}>PAGE</span>
              <div style={sx("display:flex;gap:6px;")}>
                {view.sizes.map((s) => (
                  <button key={s.key} onClick={s.on} style={{ ...sx("border:1px solid #E2DDCF;cursor:pointer;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:600;"), background: s.bg, color: s.color }}>{s.label}</button>
                ))}
              </div>
              <span style={sx("margin-left:auto;font-size:11.5px;color:#a8a294;font-variant-numeric:tabular-nums;white-space:nowrap;")}>{view.sizeName} · {view.sizeDims}</span>
            </div>
            <div className="scry" style={sx("flex:1;overflow-y:auto;padding:28px 28px 36px;display:flex;justify-content:center;align-items:flex-start;")}>
              <ResumeDocument resume={r} company={view.company} template={view.template} pageW={parseInt(view.pageW, 10)} pageH={parseInt(view.pageH, 10)} />
            </div>
          </div>

          {/* controls */}
          <div style={sx(m.previewControls)}>
            <div className="scry" style={sx("flex:1;overflow-y:auto;padding:20px 22px;")}>
              <div style={sx("display:flex;align-items:center;gap:13px;padding:14px 15px;background:#F1F4EF;border:1px solid #E0E8DE;border-radius:14px;")}>
                <div style={sx("font-family:Newsreader,serif;font-size:30px;font-weight:600;color:#1F4D3F;line-height:1;")}>{view.targetAts}</div>
                <div style={sx("line-height:1.3;")}>
                  <div style={sx("font-size:13px;font-weight:600;color:#1c1a14;")}>ATS score</div>
                  <div style={sx("font-size:12px;color:#6b6557;")}>up from {view.baseAts} · {view.changeCount} edits</div>
                </div>
                <span style={sx("margin-left:auto;font-size:11.5px;font-weight:700;color:#2F5A48;background:#E7EEE7;border-radius:7px;padding:4px 9px;")}>Ready</span>
              </div>

              <div style={sx(LABEL + "margin:20px 0 10px;")}>WHAT WE TAILORED</div>
              <div style={sx("display:flex;flex-direction:column;gap:9px;")}>
                {view.changes.map((c) => (
                  <div key={c} style={sx("display:flex;gap:9px;align-items:flex-start;font-size:13px;line-height:1.45;color:#3a362c;")}>
                    <span style={sx("color:#2F6B54;font-weight:700;flex:none;margin-top:1px;")}>✓</span> {c}
                  </div>
                ))}
              </div>

              <div style={sx("height:1px;background:#E6E1D4;margin:20px 0;")} />
              <div style={sx("font-family:Newsreader,serif;font-size:18px;color:#1c1a14;font-weight:500;")}>Want another pass?</div>
              <div style={sx("font-size:13px;line-height:1.5;color:#7c7563;margin:4px 0 12px;")}>Not quite right? Tell Atlas what to adjust and we&apos;ll re-tailor this résumé.</div>
              <textarea value={viewInstr} onChange={(e) => setViewInstr(e.target.value)} placeholder="e.g. Make the summary punchier and add a metric to the RAIC Labs role…" style={sx("width:100%;min-height:84px;resize:none;border:1px solid #E2DDCF;background:#fff;border-radius:12px;padding:12px 13px;font-size:13px;line-height:1.5;color:#2a271f;")} />
              <div style={sx("display:flex;flex-wrap:wrap;gap:7px;margin-top:11px;")}>
                {view.presets.map((p) => (
                  <button key={p.label} onClick={p.on} style={sx("font-size:12px;color:#3a362c;background:#fff;border:1px solid #E2DDCF;border-radius:9px;padding:6px 11px;cursor:pointer;font-weight:500;")}>+ {p.label}</button>
                ))}
              </div>
            </div>
            <div style={sx("padding:14px 20px 16px;border-top:1px solid #E6E1D4;display:flex;flex-direction:column;gap:9px;flex:none;")}>
              <button onClick={onReoptimize} style={sx("width:100%;border:none;cursor:pointer;background:#1F4D3F;color:#F3F0E8;border-radius:12px;padding:13px;font-size:14px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:8px;")}>↻ Re-optimize résumé</button>
              <div style={sx("display:flex;gap:9px;")}>
                <button onClick={() => view.pdfUrl && window.open(view.pdfUrl, "_blank")} disabled={!view.pdfUrl} style={{ ...sx("flex:1;border:1px solid #D8E4D7;background:#EEF2EC;color:#1F4D3F;border-radius:12px;padding:11px;font-size:13px;font-weight:600;cursor:pointer;"), opacity: view.pdfUrl ? 1 : 0.5 }}>Download PDF</button>
                <button onClick={onClose} style={sx("flex:none;border:1px solid #E2DDCF;background:#fff;color:#7c7563;border-radius:12px;padding:11px 16px;font-size:13px;font-weight:500;cursor:pointer;")}>Done</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ m, nav, pane, keepInMind, setKeepInMind, onClose }) {
  const narrow = m.narrow;
  return (
    <div style={sx(m.settingsBackdrop)}>
      <div style={sx(m.settingsModal)}>
        {/* rail */}
        <div style={sx(m.settingsRail)}>
          {!narrow && <div style={sx("font-family:Newsreader,serif;font-size:24px;color:#1c1a14;font-weight:500;padding:0 8px 14px;")}>Settings</div>}
          {!narrow && (
            <div style={sx("display:flex;align-items:center;gap:9px;background:#fff;border:1px solid #E2DDCF;border-radius:11px;padding:9px 12px;margin-bottom:14px;")}>
              <span className="msym" style={{ fontSize: "18px", color: "#a8a294" }}>search</span>
              <input placeholder="Search settings" style={sx("border:none;outline:none;background:transparent;font-size:13.5px;color:#2a271f;width:100%;")} />
            </div>
          )}
          <div style={sx("display:flex;flex-direction:column;gap:2px;" + (narrow ? "width:100%;align-items:stretch;" : ""))}>
            {nav.map((n) => (
              <button key={n.key} onClick={n.on} title={n.label} style={{ ...sx("display:flex;align-items:center;gap:12px;width:100%;border:none;cursor:pointer;border-radius:10px;padding:10px 11px;font-size:14px;font-weight:500;text-align:left;" + (narrow ? "justify-content:center;" : "")), background: n.bg, color: n.color, boxShadow: n.shadow }}>
                <span className="msym" style={{ fontSize: "20px", color: n.iconColor }}>{n.icon}</span>
                {!narrow && n.label}
                {!narrow && n.badge && <span style={sx("margin-left:auto;min-width:20px;height:20px;padding:0 6px;border-radius:7px;background:#1F4D3F;color:#F3F0E8;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;")}>{n.badge}</span>}
              </button>
            ))}
          </div>
          <div style={sx("flex:1;")} />
          <button title="Sign out" style={{ ...sx("display:flex;align-items:center;gap:11px;width:100%;border:none;cursor:pointer;background:transparent;color:#B5462F;border-radius:10px;padding:10px 11px;font-size:14px;font-weight:600;text-align:left;" + (narrow ? "justify-content:center;" : "")) }}>
            <span className="msym" style={{ fontSize: "20px" }}>logout</span> {!narrow && "Sign out"}
          </button>
        </div>

        {/* content */}
        <div style={sx("flex:1;min-width:0;display:flex;flex-direction:column;")}>
          <div style={sx("display:flex;align-items:center;justify-content:space-between;padding:22px 28px 2px;flex:none;")}>
            <div style={sx("font-family:Newsreader,serif;font-size:28px;color:#1c1a14;font-weight:500;letter-spacing:-0.01em;")}>{pane.title}</div>
            <button onClick={onClose} style={sx("width:34px;height:34px;border:1px solid #E2DDCF;background:#fff;border-radius:10px;cursor:pointer;color:#7c7563;font-size:15px;display:flex;align-items:center;justify-content:center;")}>✕</button>
          </div>
          <div className="scry" style={sx("flex:1;overflow-y:auto;padding:14px 28px 28px;")}>
            {pane.rows.map((row, i) => (
              <SettingsRow key={i} r={row} keepInMind={keepInMind} setKeepInMind={setKeepInMind} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsRow({ r, keepInMind, setKeepInMind }) {
  if (r.isAvatar)
    return (
      <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:20px;padding:10px 0 18px;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;")}>Avatar</div>
        <div style={sx("display:flex;align-items:center;gap:14px;")}>
          <div style={sx("width:54px;height:54px;border-radius:50%;background:linear-gradient(150deg,#C98B5A,#9A5E36);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:700;color:#fff;")}>{r.initials}</div>
          <button style={sx("border:1px solid #E2DDCF;background:#fff;color:#3a362c;border-radius:10px;padding:9px 16px;font-size:13.5px;font-weight:600;cursor:pointer;")}>Change</button>
        </div>
      </div>
    );
  if (r.isField)
    return (
      <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:24px;padding:15px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;flex:none;")}>{r.label}</div>
        <div style={sx("flex:1;max-width:360px;border:1px solid #E2DDCF;background:#F4F1EA;border-radius:11px;padding:11px 14px;font-size:14px;color:#2a271f;")}>{r.value}</div>
      </div>
    );
  if (r.isSelect)
    return (
      <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:24px;padding:15px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;flex:none;")}>{r.label}</div>
        <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:210px;border:1px solid #E2DDCF;background:#F4F1EA;border-radius:11px;padding:11px 14px;font-size:14px;color:#2a271f;cursor:pointer;")}>{r.value} <span style={sx("color:#a8a294;font-size:11px;")}>▾</span></div>
      </div>
    );
  if (r.isToggle)
    return (
      <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:24px;padding:15px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("min-width:0;")}>
          <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;")}>{r.label}</div>
          <div style={sx("font-size:12.5px;color:#8a8472;margin-top:2px;")}>{r.sub}</div>
        </div>
        <button onClick={r.onToggle} style={{ ...sx("position:relative;width:40px;height:24px;border-radius:999px;border:none;cursor:pointer;flex:none;transition:background .2s;"), background: r.trackBg }}>
          <span style={{ ...sx("position:absolute;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,0.25);transition:left .2s;"), left: r.knobLeft }} />
        </button>
      </div>
    );
  if (r.isTextarea)
    return (
      <div style={sx("padding:18px 0 6px;")}>
        <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;")}>{r.label}</div>
        <div style={sx("font-size:12.5px;color:#8a8472;margin:3px 0 11px;")}>{r.sub}</div>
        <textarea value={keepInMind} onChange={(e) => setKeepInMind(e.target.value)} style={sx("width:100%;min-height:96px;resize:none;border:1px solid #E2DDCF;background:#F4F1EA;border-radius:12px;padding:13px 14px;font-size:13.5px;line-height:1.55;color:#2a271f;")} />
      </div>
    );
  if (r.isRow)
    return (
      <div style={sx("display:flex;align-items:center;justify-content:space-between;gap:24px;padding:15px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("min-width:0;")}>
          <div style={{ ...sx("font-size:14.5px;font-weight:600;"), color: r.labelColor }}>{r.label}</div>
          <div style={sx("font-size:12.5px;color:#8a8472;margin-top:2px;")}>{r.value}</div>
        </div>
        <button style={{ ...sx("background:#fff;border-radius:10px;padding:8px 15px;font-size:13px;font-weight:600;cursor:pointer;flex:none;"), border: "1px solid " + r.btnBorder, color: r.btnColor }}>{r.action}</button>
      </div>
    );
  if (r.isTheme)
    return (
      <div style={sx("padding:15px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;margin-bottom:11px;")}>{r.label}</div>
        <div style={sx("display:flex;gap:12px;")}>
          {r.options.map((o) => (
            <button key={o.key} onClick={o.on} style={{ ...sx("flex:1;background:#fff;border-radius:13px;padding:9px;cursor:pointer;display:flex;flex-direction:column;gap:8px;"), border: "2px solid " + o.ring }}>
              <div style={{ ...sx("height:46px;border-radius:8px;border:1px solid rgba(0,0,0,0.10);"), background: o.swatch }} />
              <span style={sx("font-size:13px;font-weight:600;color:#1c1a14;text-align:center;")}>{o.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  if (r.isRole)
    return (
      <div style={sx("display:flex;align-items:center;gap:13px;padding:13px 0;border-bottom:1px solid #ECE7DA;")}>
        <div style={sx("width:40px;height:40px;flex:none;border-radius:11px;background:#EEEAE0;border:1px solid #E2DDCF;display:flex;align-items:center;justify-content:center;font-family:Newsreader,serif;font-size:18px;color:#1F4D3F;font-weight:600;")}>{r.mono}</div>
        <div style={sx("min-width:0;flex:1;")}>
          <div style={sx("font-size:14.5px;color:#1c1a14;font-weight:600;")}>{r.title}</div>
          <div style={sx("font-size:12.5px;color:#8a8472;")}>{r.company}</div>
        </div>
        <span style={sx("font-size:12px;font-weight:700;color:#2F5A48;background:#E7EEE7;border-radius:7px;padding:4px 9px;")}>{r.score} fit</span>
        <button style={sx("border:1px solid #E2DDCF;background:#fff;color:#3a362c;border-radius:10px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer;")}>{r.action}</button>
      </div>
    );
  return null;
}

/* =========================================================================
   Résumé document — real multi-page pagination.
   Measures each content block once (hidden), then packs blocks into
   page-height sheets so nothing is split across a page boundary.
   ========================================================================= */

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

function rlabel(text) {
  return <div style={sx("font-size:10.5px;letter-spacing:0.13em;color:#1F4D3F;font-weight:700;margin:0 0 8px;")}>{text}</div>;
}

function buildAtlasBlocks(r, company) {
  const blocks = [];
  const blt = (b) => (<div style={sx("display:flex;gap:9px;font-size:12px;line-height:1.5;color:#37342b;padding-top:4px;")}><span style={sx("color:#2F6B54;flex:none;font-size:9px;margin-top:5px;")}>●</span> {b}</div>);
  blocks.push({ key: "header", el: (
    <div>
      <div style={sx("display:flex;align-items:flex-end;justify-content:space-between;gap:16px;border-bottom:2px solid #1F4D3F;padding-bottom:13px;")}>
        <div>
          <div style={sx("font-family:Newsreader,serif;font-size:31px;font-weight:600;color:#1c1a14;letter-spacing:-0.01em;line-height:1;")}>{r.name}</div>
          <div style={sx("font-size:14px;color:#1F4D3F;font-weight:600;margin-top:5px;")}>{r.role}</div>
        </div>
        <div style={sx("font-size:9.5px;letter-spacing:0.12em;color:#a8a294;font-weight:700;text-align:right;line-height:1.5;white-space:nowrap;")}>TAILORED FOR<br />{company}</div>
      </div>
      <div style={sx("font-size:11.5px;color:#6b6557;margin-top:10px;")}>{r.contact}</div>
    </div>
  ) });
  blocks.push({ key: "summary", el: (<div style={sx("padding-top:16px;")}>{rlabel("SUMMARY")}<div style={sx("font-size:12.5px;line-height:1.6;color:#37342b;")}>{r.summary}</div></div>) });
  r.experience.forEach((xp, i) => {
    const head = (
      <div style={sx("display:flex;align-items:baseline;justify-content:space-between;gap:12px;")}>
        <div style={sx("font-family:Newsreader,serif;font-size:15px;font-weight:600;color:#1c1a14;")}>{xp.role} — {xp.company}</div>
        <div style={sx("font-size:11px;color:#a8a294;white-space:nowrap;font-variant-numeric:tabular-nums;")}>{xp.period}</div>
      </div>
    );
    blocks.push({ key: "exp" + i, el: (
      <div style={sx("padding-top:" + (i === 0 ? "16px" : "12px") + ";")}>{i === 0 ? rlabel("EXPERIENCE") : null}{head}{xp.bullets[0] ? blt(xp.bullets[0]) : null}</div>
    ) });
    xp.bullets.slice(1).forEach((b, bi) => blocks.push({ key: "exp" + i + "-" + bi, el: blt(b) }));
  });
  blocks.push({ key: "skills", el: (<div style={sx("padding-top:16px;")}>{rlabel("SKILLS")}<div style={sx("display:flex;flex-wrap:wrap;gap:6px;")}>{r.skills.map((s) => (<span key={s} style={sx("font-size:11px;color:#2F5A48;background:#EEF2EC;border:1px solid #DCE6DA;border-radius:6px;padding:3px 9px;")}>{s}</span>))}</div></div>) });
  blocks.push({ key: "edu", el: (<div style={sx("padding-top:16px;")}>{rlabel("EDUCATION")}<div style={sx("font-size:12px;line-height:1.55;color:#37342b;")}>{r.education}</div></div>) });
  r.projects.forEach((p, i) => {
    const entry = (<div><div style={sx("font-family:Newsreader,serif;font-size:13.5px;font-weight:600;color:#1c1a14;")}>{p.name}</div><div style={sx("font-size:12px;line-height:1.5;color:#37342b;margin-top:2px;")}>{p.desc}</div></div>);
    blocks.push({ key: "proj" + i, el: (<div style={sx("padding-top:" + (i === 0 ? "16px" : "8px") + ";")}>{i === 0 ? rlabel("SELECTED PROJECTS") : null}{entry}</div>) });
  });
  blocks.push({ key: "certs", el: (<div style={sx("padding-top:16px;")}>{rlabel("CERTIFICATIONS")}<div style={sx("font-size:12px;line-height:1.55;color:#37342b;")}>{r.certifications}</div></div>) });
  return blocks;
}

const CLASSIC_FONT = "'Segoe UI', Calibri, Arial, Helvetica, sans-serif";

function chead(text) {
  return <div style={{ ...sx("font-size:11px;letter-spacing:0.08em;font-weight:700;color:#1F4D3F;border-bottom:1.5px solid #C9D3CC;padding-bottom:3px;margin:0 0 8px;"), fontFamily: CLASSIC_FONT }}>{text.toUpperCase()}</div>;
}

function buildClassicBlocks(R) {
  const F = { fontFamily: CLASSIC_FONT };
  const blocks = [];
  blocks.push({ key: "c-header", el: (
    <div style={{ ...F, textAlign: "center" }}>
      <div style={sx("font-size:24px;font-weight:700;color:#16130d;letter-spacing:0.01em;")}>{R.name}</div>
      <div style={sx("font-size:12px;color:#3a3730;font-weight:600;margin-top:3px;")}>{R.title} · {R.subtitle}</div>
      <div style={sx("font-size:11px;color:#5c574c;margin-top:4px;")}>{R.location}  ·  {R.email}  ·  {R.phone}</div>
      <div style={sx("font-size:11px;color:#1F4D3F;font-weight:600;margin-top:3px;")}>{R.links.join("   ·   ")}</div>
      <div style={sx("font-size:10.5px;color:#7a746a;font-style:italic;margin-top:3px;")}>{R.workAuth}</div>
    </div>
  ) });
  blocks.push({ key: "c-summary", el: (<div style={F}>{chead("Professional Summary")}<div style={sx("font-size:11.5px;line-height:1.55;color:#2f2c25;")}>{R.summary}</div></div>) });
  blocks.push({ key: "c-skills", el: (
    <div style={F}>{chead("Technical Skills")}
      <div style={sx("display:flex;flex-direction:column;gap:5px;")}>
        {R.skillGroups.map((g) => (
          <div key={g.label} style={sx("font-size:11px;line-height:1.5;color:#2f2c25;")}>
            <span style={sx("font-weight:700;color:#16130d;")}>{g.label}: </span>{g.items}
          </div>
        ))}
      </div>
    </div>
  ) });
  const cblt = (b) => (<div style={{ ...F, ...sx("display:flex;gap:8px;font-size:11px;line-height:1.5;color:#2f2c25;padding-top:4px;") }}><span style={sx("color:#1F4D3F;flex:none;margin-top:1px;")}>•</span> {b}</div>);
  R.experience.forEach((xp, i) => {
    const head = (
      <div style={sx("display:flex;align-items:baseline;justify-content:space-between;gap:12px;")}>
        <div style={sx("font-size:12.5px;font-weight:700;color:#16130d;")}>{xp.role}  |  {xp.company}  |  {xp.location}</div>
        <div style={sx("font-size:11px;color:#7a746a;white-space:nowrap;font-variant-numeric:tabular-nums;")}>{xp.period}</div>
      </div>
    );
    blocks.push({ key: "c-exp" + i, el: (<div style={{ ...F, ...sx("padding-top:" + (i === 0 ? "14px" : "11px") + ";") }}>{i === 0 ? chead("Professional Experience") : null}{head}{xp.bullets[0] ? cblt(xp.bullets[0]) : null}</div>) });
    xp.bullets.slice(1).forEach((b, bi) => blocks.push({ key: "c-exp" + i + "-" + bi, el: cblt(b) }));
  });
  R.projects.forEach((p, i) => {
    const entry = (<div style={sx("font-size:11px;line-height:1.5;color:#2f2c25;")}><span style={sx("font-weight:700;color:#16130d;")}>{p.name}: </span>{p.desc}</div>);
    blocks.push({ key: "c-proj" + i, el: (<div style={{ ...F, ...sx("padding-top:" + (i === 0 ? "14px" : "6px") + ";") }}>{i === 0 ? chead("Selected Research & Projects") : null}{entry}</div>) });
  });
  R.education.forEach((e, i) => {
    const entry = (
      <div>
        <div style={sx("display:flex;align-items:baseline;justify-content:space-between;gap:12px;")}>
          <div style={sx("font-size:12px;font-weight:700;color:#16130d;")}>{e.degree}  |  {e.school}</div>
          <div style={sx("font-size:11px;color:#7a746a;white-space:nowrap;")}>{e.period}</div>
        </div>
        {e.note ? <div style={sx("font-size:10.5px;color:#6b6558;font-style:italic;margin-top:2px;")}>{e.note}</div> : null}
      </div>
    );
    blocks.push({ key: "c-edu" + i, el: (<div style={{ ...F, ...sx("padding-top:" + (i === 0 ? "14px" : "6px") + ";") }}>{i === 0 ? chead("Education") : null}{entry}</div>) });
  });
  blocks.push({ key: "c-certs", el: (<div style={{ ...F, ...sx("padding-top:14px;") }}>{chead("Certifications")}<div style={sx("font-size:11px;line-height:1.5;color:#2f2c25;")}>{R.certifications}</div></div>) });
  return blocks;
}

function buildBlocksFor(template, resume, company) {
  return template === "classic" ? buildClassicBlocks(RESUME) : buildAtlasBlocks(resume, company);
}

function ResumeDocument({ resume, company, template, pageW, pageH }) {
  const blocks = buildBlocksFor(template, resume, company);
  const contentW = pageW - 100; // 50px left + 50px right padding
  const usableH = pageH - 96;   // 46px top + 50px bottom padding
  const measRefs = useRef([]);
  const [pages, setPages] = useState([blocks.map((_, i) => i)]);
  const sig = (template || "atlas") + "|" + resume.name + "|" + resume.role + "|" + pageW + "|" + pageH + "|" + blocks.length;

  useIsoLayoutEffect(() => {
    const heights = measRefs.current.map((el) => (el ? el.getBoundingClientRect().height : 0));
    const pg = [];
    let cur = [], curH = 0;
    blocks.forEach((b, i) => {
      const h = heights[i] || 0;
      if (cur.length && curH + h > usableH) { pg.push(cur); cur = []; curH = 0; }
      cur.push(i); curH += h;
    });
    if (cur.length) pg.push(cur);
    setPages(pg.length ? pg : [blocks.map((_, i) => i)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return (
    <div style={sx("display:flex;flex-direction:column;align-items:center;gap:22px;")}>
      {/* hidden measurer — one pass to learn each block's height */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-99999px", top: 0, width: contentW + "px", visibility: "hidden", pointerEvents: "none" }}>
        {blocks.map((b, i) => (<div key={b.key} ref={(el) => (measRefs.current[i] = el)}>{b.el}</div>))}
      </div>
      {pages.map((idxs, pi) => (
        <div key={pi} style={{ ...sx("flex:none;background:#fff;border-radius:4px;box-shadow:0 14px 44px rgba(0,0,0,0.20);padding:46px 50px 50px;display:flex;flex-direction:column;"), width: pageW + "px", minHeight: pageH + "px" }}>
          <div>
            {idxs.map((i) => (<div key={blocks[i].key}>{blocks[i].el}</div>))}
          </div>
          <div style={sx("margin-top:auto;padding-top:16px;display:flex;justify-content:flex-end;")}>
            <span style={sx("font-size:9px;letter-spacing:0.12em;color:#c2bcae;font-weight:700;")}>PAGE {pi + 1} OF {pages.length}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
