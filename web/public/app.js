"use strict";

const phases = {
  ready: [
    "Baseline established",
    "In sync",
    "Both tables agree on all three orders. Watch the payment for order 42.",
    "At rest",
  ],
  lag: [
    "Payment captured",
    "Healthy lag",
    "Order 42 is paid at the source. The sink is paused at an earlier checkpoint where pending is still correct.",
    "UPDATE · #42",
  ],
  drift: [
    "Payment delivery dropped",
    "Drift detected",
    "Order 43 reached the sink. Its checkpoint now includes the missing payment for order 42. The pending row is stale.",
    "DROP · #42",
  ],
  repair: [
    "Targeted repair applied",
    "Repair applied",
    "The repair rechecked order 42 and restored its paid status. Advance to see the independent verification.",
    "HEAL · #42",
  ],
  verified: [
    "Repair verified",
    "Match verified",
    "The exact comparison found zero mismatches. Repeating the repair changed nothing.",
    "Verified · #42",
  ],
  deleted: [
    "Deletion verified",
    "Delete verified",
    "Order 42 disappeared from both visible tables. The sink retained its deletion version to guard against stale updates.",
    "DELETE · #42",
  ],
};
const sequence = Object.keys(phases);
const el = (id) => document.getElementById(id);
const localHost = ["127.0.0.1", "localhost", "[::1]"].includes(
  location.hostname,
);
const live =
  localHost && new URLSearchParams(location.search).get("live") === "1";
let frames = [],
  index = 0,
  timer = null,
  lastFrame = "";

function page() {
  const route = location.hash.slice(1);
  if (["local", "about", "demo", "overview", "video", "installation-video", "sandbox-video"].includes(route)) return route;
  return live ? "demo" : "overview";
}

function pause() {
  clearTimeout(timer);
  timer = null;
  el("play").textContent = "Play";
}

function navigate() {
  pause();
  const route = page();
  el("overview").hidden = route !== "overview";
  el("library").hidden = route !== "overview";
  el("film-nav").hidden = !route.endsWith("video");
  for (const link of el("film-nav").children) {
    if (link.hash === "#" + route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const film of document.querySelectorAll("video")) {
    if (film.closest("section").id !== route) film.pause();
  }
  for (const id of ["demo", "local", "about", "video", "installation-video", "sandbox-video"]) {
    el(id).hidden = route !== id && !(route === "overview" && id === "demo");
  }
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#" + page()) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  window.scrollTo(0, 0);
}

function drawTable(id, rows) {
  el(id).replaceChildren(
    ...rows.map((row) => {
      const tr = document.createElement("tr");
      if (row.id === 42) tr.className = "focus";
      tr.insertCell().textContent = "#" + row.id;
      const badge = document.createElement("span");
      badge.className = "status";
      if (["pending", "paid"].includes(row.status))
        badge.classList.add(row.status);
      badge.textContent = row.status;
      tr.insertCell().append(badge);
      return tr;
    }),
  );
}

function render() {
  const f = frames[index];
  const [title, verdict, explanation, event] = phases[f.phase];
  el("head").textContent = f.head;
  el("checkpoint").textContent = f.checkpoint;
  drawTable("source", f.source);
  drawTable("sink", f.sink);
  el("verdict").textContent = verdict;
  el("explanation").textContent = explanation;
  el("event").textContent = event;
  el("naive").textContent = f.naive;
  el("aligned").textContent = f.aligned;
  el("heal").hidden = live || f.phase !== "drift";
  const ended = index === frames.length - 1;
  el("step").disabled = ended || f.phase === "drift";
  el("play").disabled = ended || f.phase === "drift";
  el("replay").disabled = index === 0 && timer === null;
  el("lane").className = "lane" + (f.phase === "drift" ? " lost" : "");
  if (index > 0) {
    void el("lane").offsetWidth;
    el("lane").classList.add("moving");
  }
  el("timeline").replaceChildren(
    ...sequence.map((key, i) => {
      const li = document.createElement("li");
      li.textContent = phases[key][0];
      if (key === f.phase) li.setAttribute("aria-current", "step");
      if (i < index) li.className = "past";
      return li;
    }),
  );
  el("lane").setAttribute("aria-label", title);
}

function advance() {
  if (index + 1 < frames.length) index++;
  render();
}

function play() {
  if (index >= frames.length - 1 || frames[index].phase === "drift") return;
  el("play").textContent = "Pause";
  el("replay").disabled = false;
  timer = setTimeout(
    () => {
      advance();
      if (frames[index].phase === "drift" || index === frames.length - 1)
        pause();
      else play();
    },
    Number(el("speed").value),
  );
}

function valid(frame, i) {
  return (
    frame?.phase === sequence[i] &&
    ["head", "checkpoint", "aligned", "naive"].every(
      (k) => Number.isSafeInteger(frame[k]) && frame[k] >= 0,
    ) &&
    frame.checkpoint <= frame.head &&
    ["source", "sink"].every(
      (k) =>
        Array.isArray(frame[k]) &&
        frame[k].every(
          (row) =>
            Number.isSafeInteger(row?.id) && typeof row.status === "string",
        ),
    )
  );
}

async function load() {
  try {
    const response = await fetch(live ? "live.json" : "trace.json", {
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Missing trace");
    const data = await response.json();
    if (
      !Array.isArray(data.frames) ||
      !data.frames.length ||
      data.frames.length > sequence.length ||
      (!live && data.frames.length !== sequence.length) ||
      !data.frames.every(valid)
    )
      throw new Error("Invalid trace");
    const key = data.started + ":" + data.frames.length;
    el("viewer").hidden = false;
    el("error").hidden = true;
    if (key !== lastFrame) {
      frames = data.frames;
      index = live ? frames.length - 1 : 0;
      lastFrame = key;
      render();
    }
  } catch {
    pause();
    el("viewer").hidden = true;
    el("error").textContent = live
      ? "Waiting for a local trace. Start the recording command in Run locally."
      : "The recorded trace could not be loaded. Reload this page to retry.";
    el("error").hidden = false;
  } finally {
    if (live) setTimeout(load, 1000);
  }
}

el("play").onclick = () => (timer === null ? play() : pause());
el("speed").onchange = () => {
  if (timer !== null) {
    pause();
    play();
  }
};
el("step").onclick = () => {
  pause();
  advance();
};
el("heal").onclick = () => {
  if (frames[index]?.phase === "drift") {
    pause();
    advance();
  }
};
el("replay").onclick = () => {
  pause();
  index = 0;
  render();
};
window.addEventListener("hashchange", navigate);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
if (live) {
  el("mode").textContent = "Live local run";
  document.querySelector(".transport").hidden = true;
}
navigate();
load();
