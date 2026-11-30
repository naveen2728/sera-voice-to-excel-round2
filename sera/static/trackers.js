"use strict";

const el = id => document.getElementById(id);
const phone = typeof SeraPhone === "undefined" ? null : SeraPhone;
const types = {text: "Text", number: "Number", date: "Date", money: "Amount (INR)"};
const templates = {
  tailoring: ["Tailoring orders", "Orders", [
    ["Customer", "text"], ["Garment", "text"], ["Measurements", "text"], ["Due date", "date"],
    ["Amount paid", "money"], ["Status", "text"],
  ]],
  beauty: ["Beauty parlour", "Appointments", [
    ["Client", "text"], ["Service", "text"], ["Appointment date", "date"], ["Time", "text"],
    ["Amount paid", "money"], ["Status", "text"],
  ]],
  retail: ["Goods and stock", "Stock", [
    ["Product", "text"], ["SKU", "text"], ["Quantity", "number"], ["Unit cost", "money"],
    ["Supplier", "text"], ["Stock date", "date"],
  ]],
  pharmacy: ["Pharmacy inventory", "Inventory", [
    ["Product", "text"], ["Batch", "text"], ["Quantity", "number"], ["Expiry date", "date"],
    ["Supplier", "text"], ["Unit cost", "money"],
  ]],
  blank: ["", "Entries", [["", "text"]]],
};
if (phone) templates.catering = ["Catering bookings", "Bookings", [
  ["Booking Date", "date"], ["Time", "text"], ["Location", "text"], ["Guest Count", "number"],
  ["Menu", "text"], ["Advance Paid", "money"],
]];
const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const hostedRecording = () => phone && !phone.demo && navigator.onLine && !phone.hasKey();
const recordButtons = [...document.querySelectorAll("[data-dictate]")];
const audioButtons = [...document.querySelectorAll("[data-audio-picker]")];
const money = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: 2});
const lastTrackerKey = "sera.lastTracker";
let catalog = [];
let ai = false;
let active;
let busy = false;
let recording;
let planRequest;
let pendingRow;
let browserRecording;

function status(message, error = false) {
  const bar = el("tracker-status");
  bar.textContent = message;
  bar.classList.toggle("error", error);
}

function controls() {
  const locked = busy || Boolean(recording || browserRecording);
  const controls = document.querySelectorAll("button, input, select, textarea");
  for (const control of controls) control.disabled = locked;
  if (recording) recording.button.disabled = false;
  if (browserRecording) browserRecording.button.disabled = false;
  el("suggest-tracker").disabled = locked || !ai;
  const providerRecording = ai && canRecord && (!phone || phone.hasKey() || hostedRecording());
  for (const button of recordButtons) button.hidden = !providerRecording && !phone?.hasSpeech;
  for (const button of audioButtons) button.hidden = phone ? !phone.hasKey() : !ai;
  el("add-column").disabled = locked || el("plan-columns").childElementCount >= 12;
  for (const button of el("plan-columns").querySelectorAll("button")) {
    button.disabled = locked || el("plan-columns").childElementCount <= 1;
  }
  if (pendingRow) {
    for (const control of document.querySelectorAll("#row-screen button, #row-screen input, #row-screen textarea, #tracker-list button, #tracker-picker, #new-tracker")) {
      control.disabled = true;
    }
    el("save-row").textContent = "Retry Excel save";
    el("save-row").disabled = busy;
  } else {
    el("save-row").textContent = "Save row to Excel";
  }
}

async function api(path, body) {
  if (phone) return phone.api(path, body, templates);
  const post = body !== undefined;
  const options = post ? {method: "POST", body} : {};
  if (post && !(body instanceof FormData)) {
    options.headers = {"Content-Type": "application/json"};
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(typeof data.detail === "string" ? data.detail : "Sera could not complete the request. Check the entries and try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function run(message, action) {
  if (busy || recording || browserRecording) return;
  busy = true;
  controls();
  status(message);
  try {
    await action();
  } catch (error) {
    const fallback = phone ? "Sera could not finish the action on this phone. Try again."
      : "Sera could not reach the server. Check that it is running and try again.";
    status(error.status ? error.message : fallback, true);
  } finally {
    busy = false;
    controls();
  }
}

function view(name) {
  el("create-screen").hidden = name !== "create";
  el("row-screen").hidden = name !== "row";
}

function renderLibrary() {
  const picker = el("tracker-picker");
  if (phone) el("tracker-sidebar").hidden = !catalog.length;
  picker.replaceChildren(new Option("Choose a workbook", ""));
  el("tracker-picker-label").hidden = !catalog.length;
  el("library-empty").hidden = Boolean(catalog.length);
  el("library-empty").textContent = "Your workbooks will appear here.";
  el("tracker-list").replaceChildren();
  for (const tracker of catalog) {
    picker.add(new Option(`${tracker.title} · ${tracker.sheet}`, tracker.file));
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const name = document.createElement("span");
    name.className = "tracker-name";
    name.textContent = tracker.title;
    const sheet = document.createElement("span");
    sheet.className = "tracker-sheet";
    sheet.textContent = tracker.sheet;
    button.append(name, sheet);
    if (tracker.file === active?.file) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => {
      if (mayLeaveRow()) {
        run("Opening workbook…", () => openTracker(tracker.file));
      }
    });
    item.append(button);
    el("tracker-list").append(item);
  }
  picker.value = active?.file || "";
}

async function loadLibrary() {
  const data = await api("/api/trackers");
  catalog = data.trackers;
  ai = data.ai;
  if (!ai) el("describe-hint").textContent = "Add a Groq key to use AI, or start with a template or custom columns.";
  renderLibrary();
}

function mayLeaveRow() {
  const hasDraft = el("row-text").value.trim() || rowInputs().some(input => input.value.trim());
  return !active || !hasDraft || window.confirm("Leave this tracker and discard the unsaved row?");
}

function rememberTracker(file) {
  try {
    if (file) localStorage.setItem(lastTrackerKey, file);
    else localStorage.removeItem(lastTrackerKey);
  } catch { /* Tracking the open workbook is optional. */ }
}

function showCreate() {
  if (!mayLeaveRow()) return;
  active = null;
  rememberTracker();
  view("create");
  status("");
  renderLibrary();
  el("create-title").focus();
  controls();
}

function addColumn(name = "", kind = "text") {
  const item = document.createElement("div");
  item.className = "column-editor";
  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Column name";
  const input = document.createElement("input");
  input.name = "column-name";
  input.required = true;
  input.maxLength = 55;
  input.value = name;
  nameLabel.append(input);
  const typeLabel = document.createElement("label");
  typeLabel.textContent = "Type";
  const select = document.createElement("select");
  select.name = "column-kind";
  for (const [key, label] of Object.entries(types)) select.add(new Option(label, key));
  select.value = kind;
  typeLabel.append(select);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.className = "text-button";
  remove.setAttribute("aria-label", name ? "Remove " + name : "Remove column");
  remove.addEventListener("click", () => {
    item.remove();
    controls();
    el("add-column").focus();
  });
  item.append(nameLabel, typeLabel, remove);
  el("plan-columns").append(item);
  return input;
}

function showPlan(plan) {
  el("plan-title").value = plan.title;
  el("plan-sheet").value = plan.sheet;
  el("plan-columns").replaceChildren();
  for (const column of plan.columns) addColumn(column.name, column.kind);
  planRequest = null;
  el("plan-form").hidden = false;
  el("plan-heading").focus();
}

function rowInputs() {
  return [...el("row-values").querySelectorAll("input")];
}

function showRow(values = {}, uncertain = [], replace = false) {
  const current = replace ? {} : Object.fromEntries(rowInputs().map(input => [input.name, input.value]));
  el("row-values").replaceChildren();
  for (const [index, column] of active.plan.columns.entries()) {
    const key = String(index);
    const label = document.createElement("label");
    label.textContent = column.name;
    const input = document.createElement("input");
    input.name = key;
    input.maxLength = 500;
    input.value = uncertain.includes(key) ? "" : values[key] ?? current[key] ?? "";
    if (column.kind === "date") input.placeholder = "YYYY-MM-DD";
    if (column.kind === "number" || column.kind === "money") input.inputMode = "decimal";
    label.append(input);
    if (uncertain.includes(key)) {
      const hint = document.createElement("span");
      hint.textContent = "Check this value or leave it blank.";
      hint.className = "row-uncertain";
      label.append(hint);
    }
    el("row-values").append(label);
  }
  el("row-review").hidden = false;
  el("review-title").focus();
}

function resetRow() {
  el("row-text").value = "";
  el("row-review").hidden = true;
  el("row-values").replaceChildren();
}

function showHistory() {
  const header = document.createElement("tr");
  for (const column of active.plan.columns) {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = column.name;
    header.append(th);
  }
  el("tracker-thead").replaceChildren(header);
  const body = el("tracker-tbody");
  body.replaceChildren();
  for (const row of active.rows) {
    const tr = body.insertRow();
    row.values.forEach((value, index) => {
      const cell = tr.insertCell();
      cell.textContent = value == null ? "—" : active.plan.columns[index].kind === "money" && typeof value === "number"
        ? money.format(value) : String(value);
    });
  }
  el("tracker-no-rows").hidden = Boolean(active.rows.length);
  el("tracker-table").hidden = !active.rows.length;
  if (phone) {
    el("tracker-history").hidden = !active.rows.length;
    el("try-example").hidden = Boolean(active.rows.length) || !phone.example(active.plan);
  }
  el("history-count").textContent = active.rows.length ? String(active.rows.length) + " shown" : "";
}

const workbookPath = file => "/api/trackers/rows?" + new URLSearchParams({file});

async function openTracker(file, focusHeading = true) {
  active = await api(workbookPath(file));
  rememberTracker(file);
  resetRow();
  view("row");
  renderLibrary();
  el("active-title").textContent = active.plan.title;
  el("active-file").textContent = active.file + " · " + active.plan.sheet;
  const examples = {text: "your value", number: "12", date: "12 December 2026", money: "₹450"};
  const example = phone?.example(active.plan);
  el("row-text").placeholder = example || active.plan.columns.slice(0, 2)
    .map(column => column.name + ": " + examples[column.kind]).join("\n");
  el("tracker-download").href = phone ? await phone.prepareDownload(file)
    : "/api/download?" + new URLSearchParams({file});
  el("tracker-download").download = file;
  showHistory();
  status("");
  if (focusHeading) el("active-title").focus();
}

const planLanguage = () => el("plan-language")?.value || "auto";

function transcribe(audio, input, filename) {
  const useHosted = hostedRecording();
  const sizeLimit = useHosted ? phone.maxAudio : 5 * 1024 * 1024;
  if (!audio.size || audio.size > sizeLimit) {
    status("Choose a short recording and try again.", true);
    controls();
    return;
  }
  const design = phone && input.id === "tracker-description";
  run(design ? "Transcribing and designing your tracker…" : "Transcribing audio…", async () => {
    if (useHosted) {
      const result = await phone.voice(audio, filename, design ? "design" : "dictate", planLanguage());
      input.value = design ? result.text : [input.value.trim(), result.text].filter(Boolean).join("\n").slice(0, 2000);
      if (design) {
        if (result.plan) {
          renderDraftPlan(result.plan);
        } else {
          el("plan-form").hidden = true;
          status("");
          showPlanMessage(result.question || "Add a little more detail and try again.");
        }
      } else {
        await previewRow();
      }
      return;
    }
    const form = new FormData();
    form.append("audio", audio, filename);
    const result = await api("/api/dictation", form);
    input.value = [input.value.trim(), result.text].filter(Boolean).join("\n").slice(0, 6000);
    if (design) {
      await buildPlan();
      return;
    }
    if (phone && input.id === "row-text") {
      await previewRow();
      return;
    }
    status("Transcript ready. Review the text and continue.");
    input.disabled = false;
    input.focus();
  });
}

async function dictate(button) {
  if (browserRecording?.button === button) {
    browserRecording.recognition.stop();
    return;
  }
  if (phone && (!canRecord || (!phone.hasKey() && !hostedRecording()))) {
    try {
      const input = el(button.dataset.dictate);
      const recognition = phone.recognize(button, input, status, heard => {
        browserRecording = null;
        controls();
        if (heard && input.id === "row-text") reviewDraft();
        if (heard && input.id === "tracker-description") run("Designing your worksheet…", buildPlan);
      });
      browserRecording = {button, recognition};
      controls();
    } catch {
      status("Could not start the microphone. Check browser permission or use the keyboard mic.", true);
    }
    return;
  }
  if (recording?.button === button) {
    if (recording.recorder.state === "recording") recording.recorder.stop();
    return;
  }
  if (busy || recording) return;
  busy = true;
  controls();
  status("Requesting microphone access…");
  let stream;
  let timer;
  const buttonLabel = button.querySelector("#speak-plan-label") || button;
  const label = buttonLabel.textContent;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: true});
    const formats = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
    const mimeType = formats.find(type => MediaRecorder.isTypeSupported?.(type));
    const recorder = mimeType ? new MediaRecorder(stream, {mimeType}) : new MediaRecorder(stream);
    const chunks = [];
    timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 30000);
    recording = {button, recorder};
    buttonLabel.textContent = phone && button.dataset.dictate === "tracker-description" ? "Stop and build" : "Stop recording";
    button.setAttribute("aria-pressed", "true");
    recorder.addEventListener("error", () => {
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      buttonLabel.textContent = label;
      button.setAttribute("aria-pressed", "false");
      recording = null;
      controls();
      status("The recording stopped unexpectedly. Try again or use an audio file.", true);
    }, {once: true});
    recorder.addEventListener("dataavailable", event => { if (event.data.size) chunks.push(event.data); });
    recorder.addEventListener("stop", () => {
      if (recording?.recorder !== recorder) return;
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      buttonLabel.textContent = label;
      button.setAttribute("aria-pressed", "false");
      recording = null;
      if (!chunks.length) {
        status("No audio was captured. Try recording again.", true);
        controls();
        return;
      }
      const audio = new Blob(chunks, {type: recorder.mimeType || chunks[0].type || "audio/webm"});
      transcribe(audio, el(button.dataset.dictate), "dictation");
    }, {once: true});
    recorder.start();
    status("Listening…");
  } catch {
    clearTimeout(timer);
    stream?.getTracks().forEach(track => track.stop());
    recording = null;
    buttonLabel.textContent = label;
    button.setAttribute("aria-pressed", "false");
    status("Could not start the microphone. Check browser permission, upload audio, or type in the box.", true);
  } finally {
    busy = false;
    controls();
  }
}

el("new-tracker").addEventListener("click", showCreate);
el("tracker-picker").addEventListener("change", event => {
  const picker = event.currentTarget;
  const file = picker.value;
  picker.value = active?.file || "";
  if (file && file !== picker.value && mayLeaveRow()) {
    run("Opening workbook…", () => openTracker(file));
  }
});
for (const button of recordButtons) button.addEventListener("click", () => dictate(button));
const audioPicker = el("audio-picker");
for (const button of audioButtons) {
  button.addEventListener("click", () => {
    audioPicker.dataset.target = button.dataset.audioPicker;
    audioPicker.click();
  });
}
audioPicker.addEventListener("change", () => {
  const file = audioPicker.files[0];
  audioPicker.value = "";
  if (file) transcribe(file, el(audioPicker.dataset.target), file.name);
});
el("starter-heading").closest("section").addEventListener("click", event => {
  const key = event.target.closest("[data-template]")?.dataset.template;
  if (!key || !Object.hasOwn(templates, key)) return;
  const [title, sheet, columns] = templates[key];
  const plan = {title, sheet, columns: columns.map(([name, kind]) => ({name, kind}))};
  if (phone && key !== "blank") {
    run("Opening " + title + "…", () => createTracker(plan, crypto.randomUUID(), true));
    return;
  }
  showPlan(plan);
  status("");
  controls();
});
el("add-column").addEventListener("click", () => {
  addColumn().focus();
  controls();
});
function showPlanMessage(message) {
  if (phone) el("plan-feedback").textContent = message;
  else status(message);
}

function renderDraftPlan(plan) {
  showPlan(plan);
  if (phone) status("");
  showPlanMessage("Review the workbook name, worksheet name, and columns before creating it.");
}

async function buildPlan() {
  const body = {text: el("tracker-description").value.trim()};
  if (phone) {
    body.outputLanguage = planLanguage();
    el("plan-feedback").textContent = "";
    el("plan-form").hidden = true;
  }
  try {
    renderDraftPlan(await api("/api/trackers/suggest", body));
  } catch (error) {
    if (phone && error.status) el("plan-feedback").textContent = error.message;
    throw error;
  }
}

el("describe-form").addEventListener("submit", event => {
  event.preventDefault();
  run("Designing your worksheet…", buildPlan);
});
async function createTracker(plan, id, template = false) {
  const body = {plan, request_id: id};
  if (template) body.template = true;
  const saved = await api("/api/trackers", body);
  await loadLibrary();
  await openTracker(saved.file);
  el("plan-form").hidden = true;
  el("tracker-description").value = "";
  if (phone) el("plan-feedback").textContent = "";
  if (!phone) status("Workbook created. Add your first row.");
}

el("plan-form").addEventListener("submit", event => {
  event.preventDefault();
  const names = [...el("plan-columns").querySelectorAll("input")];
  const kinds = [...el("plan-columns").querySelectorAll("select")];
  const plan = {
    title: el("plan-title").value.trim(),
    sheet: el("plan-sheet").value.trim(),
    columns: names.map((input, index) => ({name: input.value.trim(), kind: kinds[index].value})),
  };
  const fingerprint = JSON.stringify(plan);
  if (planRequest?.fingerprint !== fingerprint) planRequest = {fingerprint, id: crypto.randomUUID()};
  run("Creating the Excel workbook…", () => createTracker(plan, planRequest.id));
});

async function previewRow() {
  try {
    const result = await api("/api/trackers/interpret", {file: active.file, text: el("row-text").value.trim()});
    showRow(result.values, result.uncertain, Boolean(phone));
    const filled = Object.keys(result.values).length > 0;
    if (phone) status(filled ? "" : "Fill in the fields below to save this row.");
    else status(filled ? "Check the extracted values before saving."
      : "Add a value by column or give more detail.", !filled);
  } catch (error) {
    if (phone) showRow();
    throw error;
  }
}

function reviewDraft() {
  return run("Reading your row…", previewRow);
}

el("row-form").addEventListener("submit", event => {
  event.preventDefault();
  reviewDraft();
});
el("edit-row").addEventListener("click", () => showRow());
el("clear-row").addEventListener("click", () => {
  resetRow();
  status("");
  el("row-text").focus();
});
el("row-review").addEventListener("submit", event => {
  event.preventDefault();
  const values = Object.fromEntries(rowInputs().map(input => [input.name, input.value.trim()]).filter(([, value]) => value));
  if (!pendingRow && !Object.keys(values).length) {
    status("Enter at least one value before saving.", true);
    return;
  }
  pendingRow ??= {file: active.file, request_id: crypto.randomUUID(), version: active.version, values};
  run("Saving to Excel…", async () => {
    let saved;
    try {
      saved = await api("/api/trackers/rows", pendingRow);
    } catch (error) {
      if (error.status && error.status < 500) pendingRow = null;
      throw error;
    }
    pendingRow = null;
    const message = "Saved to " + active.file + " · row " + saved.row;
    resetRow();
    try {
      active = await api(workbookPath(active.file));
      if (phone) el("tracker-download").href = await phone.prepareDownload(active.file);
      showHistory();
      status(message);
    } catch {
      status(message + ". Reopen the tracker to refresh the list.");
    }
    el("row-text").disabled = false;
    el("row-text").focus();
  });
});

if (phone) {
  el("try-telugu-plan").addEventListener("click", () => {
    const input = el("tracker-description");
    if (input.value.trim() && !window.confirm("Replace this description with the Telugu example?")) return;
    input.value = "నా టైలరింగ్ షాప్ కోసం ఒక Excel tracker తయారు చెయ్యండి. కస్టమర్ పేరు, దుస్తుల రకం, delivery date, advance మరియు బాకీ మొత్తం కాలమ్స్ కావాలి.";
    if (phone.demo) {
      run("Building your tracker…", buildPlan);
      return;
    }
    input.focus();
  });
  el("try-example").addEventListener("click", () => {
    const input = el("row-text");
    if (input.value.trim() || rowInputs().some(field => field.value.trim())) {
      if (!window.confirm("Replace your draft with the example?")) return;
    }
    input.value = phone.example(active.plan) || "";
    reviewDraft();
  });
  const settings = el("voice-settings");
  const key = el("groq-key");
  const keyStatus = el("key-status");
  el("voice-settings-open").addEventListener("click", () => settings.showModal());
  el("voice-settings-form").addEventListener("submit", event => {
    event.preventDefault();
    if (key.value.trim()) phone.setKey(key.value);
    key.value = "";
    keyStatus.textContent = phone.hasKey() ? "Groq key set for this session." : "Phone dictation is selected.";
    settings.close();
    controls();
  });
  el("remove-groq-key").addEventListener("click", () => {
    phone.setKey("");
    key.value = "";
    keyStatus.textContent = "Phone dictation is selected.";
    controls();
  });
}

run("Loading your trackers…", async () => {
  await loadLibrary();
  let previous;
  try { previous = localStorage.getItem(lastTrackerKey); } catch { /* The workspace can start without storage. */ }
  if (catalog.some(tracker => tracker.file === previous)) await openTracker(previous, false);
  else status("");
});
