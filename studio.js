"use strict";

const $ = (selector) => document.querySelector(selector);
const stage = $("#stage");
const canvas = $("#surface");
const studio = $(".studio");
const optionsToggle = $("#toggle-options");
const panel = $("#settings");
const panelContent = $("#panel-content");
const tabs = [...document.querySelectorAll("[data-tab]")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const defaultSettings = {
  frequency: 17, speed: 2.3, amplitude: 0.25, falloff: 0.32, thickness: 0.83,
  tempo: 0.6, rain: true, rate: 2, zoom: 1, light: 1.17, grain: 0.21, film: 0, shape: "plane",
};
const presets = [
  {
    label: "Apricot", hex: ["#cc4f3b", "#f68d58", "#ffe1b8"],
    options: { frequency: 11, speed: 1.83, amplitude: 0.14, thickness: 1.10,
      falloff: 0.27, light: 0.96, tempo: 0.50, grain: 0.37, rate: 1.2, film: 1 },
    seeds: [[.73, .43, .96, 4.6], [.22, .13, .67, 4.0], [.84, .69, .41, 4.1]],
  },
  {
    label: "Moonpool", titleStyle: "italic", hex: ["#0b1026", "#5751a9", "#d9c5ff"],
    seeds: [[.61, .48, .83, 4.6], [.87, .23, .48, 4.2], [.38, .33, .32, 4.5]],
  },
  {
    label: "Jade Tide", titleStyle: "sans", hex: ["#071c20", "#2b7a73", "#dcf6aa"],
    options: { frequency: 14, speed: 1.7, thickness: 1.04, falloff: .28, tempo: .5, grain: .15 },
    seeds: [[.59, .48, 1.14, 4.8], [.82, .64, .78, 4.5], [.67, .20, .44, 4.2]],
  },
  {
    label: "Silver Rain", titleStyle: "sans", hex: ["#101526", "#53677f", "#f1f4ff"],
    options: { shape: "orb", frequency: 19, speed: 1.6, thickness: .77, light: 1.32, zoom: .89 },
    seeds: [[.58, .56, .83, 4.2], [.68, .36, .53, 4.5], [.65, .68, .29, 4.5]],
  },
  {
    label: "Rose Quartz", titleStyle: "italic", hex: ["#7c2047", "#dc7e9c", "#ffe2cb"],
    options: { shape: "orb", film: 1, frequency: 16, speed: 1.4, amplitude: .18,
      falloff: .31, thickness: .93, tempo: .40, rate: 1.1, zoom: .83, light: 1.18, grain: .18 },
    seeds: [[.66, .46, .90, 4.7], [.56, .62, .60, 4.4], [.62, .30, .36, 4.5]],
  },
  {
    label: "Volt", titleStyle: "sans", hex: ["#101a06", "#528020", "#eaff87"],
    options: { frequency: 27, speed: 2.1, amplitude: .19, falloff: .39,
      thickness: .68, tempo: .80, rate: 2.4, light: 1.46, grain: .12 },
    seeds: [[.23, .37, .81, 4.5], [.64, .48, .57, 4.1], [.80, .68, .34, 4.6]],
  },
  {
    label: "Abyss", hex: ["#031421", "#12647b", "#b3f8ff"],
    options: { shape: "orb", frequency: 12, speed: 1.18, amplitude: .22, falloff: .23,
      thickness: 1.35, tempo: .40, rate: .9, zoom: .93, light: 1.45, grain: .09 },
    seeds: [[.61, .50, 1.29, 5.0], [.71, .36, .83, 4.8], [.52, .66, .51, 4.6]],
  },
  {
    label: "Ember", titleStyle: "sans", hex: ["#260911", "#a43625", "#ffc071"],
    options: { frequency: 20, speed: 2.45, amplitude: .27, falloff: .34,
      thickness: 1.18, tempo: .65, rate: 1.8, light: 1.52, grain: .46 },
    seeds: [[.33, .38, .94, 4.1], [.57, .28, .68, 4.5], [.82, .56, .48, 4.3]],
  },
];
const fields = {
  waves: [
    ["Frequency", "frequency", 5, 35, 1, 0], ["Wave speed", "speed", 0.3, 4, 0.01, 2],
    ["Amplitude", "amplitude", 0, 0.5, 0.01, 2], ["Falloff", "falloff", 0, 1.5, 0.01, 2],
    ["Ring width", "thickness", 0.2, 1.6, 0.01, 2],
  ],
  palette: [["Deep", "deep"], ["Water", "body"], ["Highlight", "crest"]],
  motion: [["Tempo", "tempo", .15, 2, .05, 2], ["Drops / sec", "rate", .5, 4, .1, 1]],
  view: [["Zoom", "zoom", .50, 2.50, .01, 2], ["Light", "light", 0, 1.7, .01, 2], ["Grain", "grain", 0, .75, .01, 2]],
};
const paletteNames = ["deep", "body", "crest"];
const waveKeys = fields.waves.map(([, key]) => key);
const manualWaveSpeed = 0.67;
const renderPixelBudget = 1_000_000;

let selected = 0;
let activeTab = null;
let paused = reducedMotion.matches;
let settings = presetSettings(0);
let waveValues = currentWaveValues();
let view = createView();
let viewWidth = canvas.clientWidth;
let viewHeight = canvas.clientHeight;
let renderScale = 1;
let frameAverage = 1 / 60;
let qualityWindow = 0;
let renderer;
let drops = [];
let time = 0;
let nextRain = 0;
let lastFrame = 0;
let frameId = 0;
const pointers = new Map();
let moved = false;
let toastTimeout;
let surfaceLost = false;

function toRGB(hex) {
  return hex.slice(1).match(/../g).map((channel) => parseInt(channel, 16) / 255);
}
function toHex(rgb) {
  return "#" + rgb.map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0")).join("");
}
function presetSettings(index) {
  const preset = presets[index];
  const colors = Object.fromEntries(paletteNames.map((name, color) => [name, toRGB(preset.hex[color])]));
  return { ...defaultSettings, ...preset.options, ...colors };
}

function currentWaveValues() {
  return Object.fromEntries(waveKeys.map((key) => [key, settings[key]]));
}
function aspectRatio() {
  return Math.max(1, viewWidth) / Math.max(1, viewHeight);
}
function renderSize(scale) {
  const width = Math.max(1, viewWidth);
  const height = Math.max(1, viewHeight);
  const density = Math.min(devicePixelRatio, 1.5, Math.sqrt(renderPixelBudget / (width * height))) * scale;
  return [Math.max(1, Math.round(width * density)), Math.max(1, Math.round(height * density))];
}
function seedDrops(index, config, aspect, now, camera) {
  return presets[index].seeds.flatMap(([x, y, age, life]) => {
    const position = surfacePoint(x, y, aspect, config.zoom, config.shape, camera);
    return position ? [{ position, born: now - age, life, radius: age * config.speed, manual: false }] : [];
  });
}
function reseed() {
  drops = seedDrops(selected, settings, aspectRatio(), time, view);
  if (!drops.length && settings.shape === "orb") {
    addDrop(.56, .50, .65, 4.5);
  }
  nextRain = time + .23;
}
function addDrop(x, y, age, life, manual = false) {
  const position = surfacePoint(x, y, aspectRatio(), settings.zoom, settings.shape, view);
  if (!position) return;
  if (drops.length >= DROP_LIMIT) {
    const weights = drops.map((drop) => dropPacket(drop, time - drop.born, waveValues.thickness)?.fade ?? 0);
    drops.splice(weights.indexOf(Math.min(...weights)), 1);
  }
  drops.push({ position, born: time - age, life, radius: age * waveValues.speed, manual });
}
function draw(scale = renderScale) {
  if (!renderer || surfaceLost) return;
  const [width, height] = renderSize(scale);
  renderer.draw({ ...settings, ...waveValues }, drops, time, width, height, view);
}
function requestFrame() {
  if (!frameId && renderer && !surfaceLost) frameId = requestAnimationFrame(frame);
}
function adaptResolution(seconds) {
  if (seconds <= 0 || seconds > 1) return;
  const sample = Math.min(seconds, 0.25);
  frameAverage += (sample - frameAverage) * 0.12;
  qualityWindow += sample;
  if (qualityWindow < 0.75) return;
  if (frameAverage > 0.022) {
    renderScale = Math.max(0.46, renderScale - 0.15);
    qualityWindow = 0;
  } else if (qualityWindow >= 1.5) {
    if (frameAverage < 0.0185) renderScale = Math.min(1, renderScale + 0.06);
    qualityWindow = 0;
  }
}
function frame(now) {
  frameId = 0;
  if (!paused) {
    const seconds = lastFrame ? (now - lastFrame) / 1000 : 0;
    adaptResolution(seconds);
    const delta = Math.min(seconds, 0.08);
    const response = 1 - Math.exp(-delta / 0.07);
    for (const key of waveKeys) waveValues[key] += (settings[key] - waveValues[key]) * response;
    const advance = delta * settings.tempo;
    time += advance;
    drops = drops.filter((drop) => time - drop.born < drop.life);
    for (const drop of drops) {
      const rate = drop.manual ? manualWaveSpeed : 1;
      drop.radius += waveValues.speed * rate * advance;
    }
    if (settings.rain && time >= nextRain) {
      if (drops.length < DROP_LIMIT - 2) {
        const orb = settings.shape === "orb";
        const x = orb ? .55 + Math.random() * .16 : .12 + Math.random() * .84;
        const y = orb ? .32 + Math.random() * .31 : .14 + Math.random() * .69;
        addDrop(x, y, 0, 3.1 + Math.random() * 1.5);
      }
      nextRain = time + settings.tempo / settings.rate * (.76 + Math.random() * .48);
    }
    lastFrame = now;
  } else waveValues = currentWaveValues();
  draw();
  if (!paused && (settings.rain || drops.length)) requestFrame();
  else lastFrame = 0;
}
function showPlayState() {
  stage.dataset.paused = String(paused);
  const label = paused ? "Play animation" : "Pause animation";
  $("#play").setAttribute("aria-label", label);
  $("#play").title = label;
}
function setPaused(value) {
  paused = value;
  lastFrame = 0;
  showPlayState();
  requestFrame();
}
function showToast(message) {
  const toast = $("#toast");
  clearTimeout(toastTimeout);
  toast.textContent = message;
  toast.classList.add("is-visible");
  toastTimeout = setTimeout(() => toast.classList.remove("is-visible"), 2100);
}

function selectPreset(index) {
  const preset = presets[index];
  selected = index;
  settings = presetSettings(index);
  waveValues = currentWaveValues();
  view = createView();
  reseed();
  stage.dataset.titleStyle = preset.titleStyle ?? "serif";
  $("#scene-title").textContent = preset.label;
  document.querySelectorAll(".preset").forEach((button, item) => {
    button.setAttribute("aria-pressed", String(item === index));
  });
  if (activeTab) renderControls(activeTab);
  requestFrame();
}

presets.forEach((preset, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "preset";
  button.setAttribute("aria-label", preset.label);
  button.title = preset.label;
  button.setAttribute("aria-pressed", String(index === selected));
  const thumb = document.createElement("canvas");
  thumb.className = "thumbnail";
  thumb.width = 164;
  thumb.height = 90;
  thumb.setAttribute("aria-hidden", "true");
  thumb.style.setProperty("--swatch", `radial-gradient(ellipse at 70% 65%, ${preset.hex[2]}, ${preset.hex[1]} 28%, ${preset.hex[0]} 77%)`);
  button.append(thumb);
  button.addEventListener("click", () => selectPreset(index));
  $("#presets").append(button);
});

function rangeField([label, key, min, max, step, decimals]) {
  const id = `field-${key}`;
  const fill = (settings[key] - min) / (max - min) * 100;
  return `<div class="field"><label for="${id}">${label}</label>
    <input id="${id}" data-key="${key}" data-decimals="${decimals}" type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}" style="--range-fill:${fill}%">
    <output for="${id}">${settings[key].toFixed(decimals)}</output></div>`;
}
function updateRange(input, value) {
  const min = Number(input.min);
  const max = Number(input.max);
  input.style.setProperty("--range-fill", `${(value - min) / (max - min) * 100}%`);
  panelContent.querySelector(`output[for="${input.id}"]`).value = value.toFixed(Number(input.dataset.decimals));
}
function colorField([label, key]) {
  const hex = toHex(settings[key]);
  return `<div class="field color-field"><label for="field-${key}">${label}</label>
    <output for="field-${key}">${hex.toUpperCase()}</output>
    <input id="field-${key}" data-key="${key}" type="color" value="${hex}"></div>`;
}
function switchField(label, key, variants) {
  const buttons = variants.map(([value, text]) =>
    `<button type="button" data-choice="${key}" data-value="${value}" aria-pressed="${String(settings[key]) === value}">${text}</button>`
  );
  return `<div class="field switch-field"><span>${label}</span><div class="segments" role="group" aria-label="${label}">${buttons.join("")}</div></div>`;
}
function renderControls(tab) {
  if (tab === "palette") {
    panelContent.innerHTML = fields.palette.map(colorField).join("");
    return;
  }
  const controls = fields[tab].map(rangeField);
  if (tab === "motion") controls.splice(1, 0, switchField("Auto rain", "rain", [["true", "On"], ["false", "Off"]]));
  if (tab === "view") controls.unshift(switchField("Surface", "shape", [["plane", "Plane"], ["orb", "Sphere"]]));
  panelContent.innerHTML = controls.join("");
}
function setPanel(tab) {
  activeTab = tab;
  if (tab) renderControls(tab);
  panel.classList.toggle("is-open", Boolean(tab));
  panel.inert = !tab || studio.classList.contains("options-hidden");
  tabs.forEach((button) => {
    button.setAttribute("aria-expanded", String(button.dataset.tab === tab));
  });
}
tabs.forEach((button) => button.addEventListener("click", () => {
  setPanel(button.dataset.tab === activeTab ? null : button.dataset.tab);
}));
optionsToggle.addEventListener("click", () => {
  const hidden = studio.classList.toggle("options-hidden");
  const label = hidden ? "Show options" : "Hide options";
  optionsToggle.setAttribute("aria-expanded", String(!hidden));
  optionsToggle.setAttribute("aria-label", label);
  optionsToggle.title = label;
  panel.inert = hidden || !activeTab;
  $("#option-tabs").inert = hidden;
  $(".theme-tools").inert = hidden;
  $(".top-actions").inert = hidden;
  for (const button of document.querySelectorAll(".dock-actions button:not(.toggle-options)")) {
    button.inert = hidden;
  }
});
panel.addEventListener("input", (event) => {
  const input = event.target;
  const key = input.dataset.key;
  if (!key) return;
  if (input.type === "color") {
    settings[key] = toRGB(input.value);
    panelContent.querySelector(`output[for="${input.id}"]`).value = input.value.toUpperCase();
  } else {
    settings[key] = Number(input.value);
    updateRange(input, settings[key]);
  }
  requestFrame();
});
panel.addEventListener("click", (event) => {
  const button = event.target.closest("[data-choice]");
  if (!button) return;
  const key = button.dataset.choice;
  const value = button.dataset.value;
  if (key === "rain") {
    settings.rain = value === "true";
    nextRain = time;
  }
  if (key === "shape" && settings.shape !== value) {
    settings.shape = value;
    view = createView();
    reseed();
  }
  button.closest(".segments").querySelectorAll("button").forEach((option) => {
    option.setAttribute("aria-pressed", String(option === button));
  });
  requestFrame();
});

function tapSurface(clientX, clientY) {
  const box = canvas.getBoundingClientRect();
  const x = (clientX - box.left) / box.width;
  const y = 1 - (clientY - box.top) / box.height;
  if (x < 0 || x > 1 || y < 0 || y > 1 || !box.width || !box.height) return;
  addDrop(x, y, 0, 4.3, true);
  requestFrame();
}

function dragView(dx, dy) {
  const height = Math.max(1, viewHeight);
  if (settings.shape === "plane") {
    const worldPerPixel = SURFACE_SPAN / (height * settings.zoom);
    view.pan[0] -= dx * worldPerPixel;
    view.pan[1] += dy * worldPerPixel;
  } else {
    rotateView(view, dx, dy, height);
  }
  requestFrame();
}

function zoomView(factor, clientX, clientY) {
  const [, , minZoom, maxZoom] = fields.view[0];
  const oldZoom = settings.zoom;
  const zoom = Math.max(minZoom, Math.min(maxZoom, oldZoom * factor));
  if (zoom === oldZoom) return;
  if (settings.shape === "plane" && Number.isFinite(clientX)) {
    const box = canvas.getBoundingClientRect();
    const anchorScale = SURFACE_SPAN / Math.max(1, box.height) * (1 / oldZoom - 1 / zoom);
    view.pan[0] += (clientX - box.left - box.width / 2) * anchorScale;
    view.pan[1] -= (clientY - box.top - box.height / 2) * anchorScale;
  }
  settings.zoom = zoom;
  const input = panelContent.querySelector("#field-zoom");
  if (input) {
    input.value = zoom.toFixed(2);
    updateRange(input, zoom);
  }
  requestFrame();
}

function pinchGeometry() {
  const [first, second] = pointers.values();
  return {
    x: (first.x + second.x) / 2,
    y: (first.y + second.y) / 2,
    distance: Math.hypot(first.x - second.x, first.y - second.y),
  };
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || pointers.size === 2) return;
  if (!pointers.size) moved = false;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  canvas.setPointerCapture(event.pointerId);
  if (pointers.size === 2) {
    moved = true;
    canvas.classList.add("is-dragging");
  }
});

function movePointer(event) {
  const point = pointers.get(event.pointerId);
  if (!point) return;
  const dx = event.clientX - point.x;
  const dy = event.clientY - point.y;
  if (!moved && Math.hypot(dx, dy) < 6) return;
  const before = pointers.size === 2 ? pinchGeometry() : null;
  point.x = event.clientX;
  point.y = event.clientY;
  moved = true;
  canvas.classList.add("is-dragging");
  if (before) {
    const after = pinchGeometry();
    if (before.distance > 2 && after.distance > 2) {
      zoomView(after.distance / before.distance, before.x, before.y);
    }
    if (settings.shape === "plane") dragView(after.x - before.x, after.y - before.y);
  } else {
    dragView(dx, dy);
  }
}

function finishPointer(event) {
  if (!pointers.has(event.pointerId)) return;
  if (event.type === "pointerup") movePointer(event);
  pointers.delete(event.pointerId);
  if (pointers.size) return;
  canvas.classList.remove("is-dragging");
  if (!moved && event.type === "pointerup") tapSurface(event.clientX, event.clientY);
}
canvas.addEventListener("pointermove", movePointer);
canvas.addEventListener("pointerup", finishPointer);
canvas.addEventListener("pointercancel", finishPointer);
canvas.addEventListener("lostpointercapture", finishPointer);
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewHeight : 1;
  const amount = Math.max(-160, Math.min(160, event.deltaY * units));
  zoomView(Math.exp(-amount * 0.0035), event.clientX, event.clientY);
}, { passive: false });

canvas.addEventListener("keydown", (event) => {
  const movement = { ArrowLeft: [-28, 0], ArrowRight: [28, 0], ArrowUp: [0, -28], ArrowDown: [0, 28] };
  const delta = movement[event.key];
  if (delta) {
    event.preventDefault();
    dragView(...delta);
  } else if (event.key === "+" || event.key === "=" || event.key === "-") {
    event.preventDefault();
    zoomView(event.key === "-" ? 1 / 1.12 : 1.12);
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    addDrop(settings.shape === "orb" ? .58 : .50, .49, 0, 4.3, true);
    requestFrame();
  }
});

$("#play").addEventListener("click", () => setPaused(!paused));
reducedMotion.addEventListener("change", (event) => setPaused(event.matches));
$("#reset").addEventListener("click", () => {
  selectPreset(selected);
  showToast("Preset reset");
});
$("#expand").addEventListener("click", async () => {
  if (document.fullscreenElement === stage) {
    await document.exitFullscreen();
  } else if (stage.classList.contains("is-expanded")) {
    stage.classList.remove("is-expanded");
  } else {
    try {
      if (!stage.requestFullscreen) throw new Error("Fullscreen unavailable");
      await stage.requestFullscreen();
    } catch {
      stage.classList.add("is-expanded");
    }
  }
  showFullscreenState();
});
function showFullscreenState() {
  const expanded = document.fullscreenElement === stage || stage.classList.contains("is-expanded");
  const label = expanded ? "Exit fullscreen" : "Fullscreen";
  const button = $("#expand");
  button.setAttribute("aria-pressed", String(expanded));
  button.setAttribute("aria-label", label);
  button.title = label;
  requestFrame();
}
document.addEventListener("fullscreenchange", showFullscreenState);
document.addEventListener("visibilitychange", () => {
  lastFrame = 0;
  frameAverage = 1 / 60;
  qualityWindow = 0;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || $("#motion-notes").open) return;
  if (stage.classList.contains("is-expanded")) {
    stage.classList.remove("is-expanded");
    showFullscreenState();
  } else if (activeTab && !studio.classList.contains("options-hidden")) {
    const previous = tabs.find((button) => button.dataset.tab === activeTab);
    setPanel(null);
    previous.focus();
  }
});

$("#export").addEventListener("click", () => {
  if (!renderer || surfaceLost) return;
  const filename = `ripple-${presets[selected].label.toLowerCase().replaceAll(" ", "-")}.png`;
  draw(1);
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast("PNG export failed");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast("PNG exported");
  }, "image/png");
  requestFrame();
});

const notes = $("#motion-notes");
const demoDuration = $("#demo-duration");
let demos = [];
$("#learn").addEventListener("click", () => notes.showModal());
demoDuration.addEventListener("input", () => { $("#duration-value").value = `${demoDuration.value} ms`; });
$("#demo-play").addEventListener("click", () => {
  demos.forEach((animation) => animation.cancel());
  demos = [...notes.querySelectorAll(".demo-icon")].map((icon, index) => {
    const travel = icon.parentElement.clientWidth - icon.offsetWidth - icon.offsetLeft * 2;
    return icon.animate([{ transform: "translateX(0)" }, { transform: `translateX(${travel}px)` }], {
      duration: Number(demoDuration.value),
      easing: index === 0 ? "linear" : "cubic-bezier(.22, 1, .36, 1)",
      fill: "forwards",
    });
  });
});
notes.addEventListener("close", () => demos.forEach((animation) => animation.cancel()));

function renderingUnavailable(message) {
  surfaceLost = true;
  $("#render-error").textContent = message;
  $("#render-error").hidden = false;
  $("#export").disabled = true;
  $("#play").disabled = true;
}
canvas.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  renderingUnavailable("WebGL was interrupted. Waiting for the surface to recover.");
});
canvas.addEventListener("webglcontextrestored", () => startSurface());
function startSurface() {
  try {
    renderer = createSurface(canvas);
    const thumbnailView = createView();
    document.querySelectorAll(".thumbnail").forEach((thumb, index) => {
      const config = presetSettings(index);
      const seeded = seedDrops(index, config, thumb.width / thumb.height, 0, thumbnailView);
      renderer.draw(config, seeded, 0, thumb.width, thumb.height, thumbnailView);
      thumb.getContext("2d").drawImage(canvas, 0, 0);
    });
    surfaceLost = false;
    $("#render-error").hidden = true;
    $("#export").disabled = false;
    $("#play").disabled = false;
    reseed();
    requestFrame();
  } catch (error) {
    console.error(error);
    renderingUnavailable("This browser could not start the WebGL 2 surface.");
  }
}
new ResizeObserver(([entry]) => {
  viewWidth = entry.contentRect.width;
  viewHeight = entry.contentRect.height;
  requestFrame();
}).observe(canvas);
showPlayState();
startSurface();
