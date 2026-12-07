// Two bundles share endpoints and peel apart through the middle of the trace.
// This static illustration is independent of the recorded execution below.
const signal = document.getElementById("signal");
const context = signal.getContext("2d");

function paintSignal() {
  const { width, height } = signal.getBoundingClientRect();
  if (!context || !width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  signal.width = Math.round(width * ratio);
  signal.height = Math.round(height * ratio);
  context.setTransform(signal.width / 640, 0, 0, signal.height / 380, 0, 0);

  for (let x = 16; x < 640; x += 20) {
    for (let y = 10; y < 380; y += 20) {
      context.fillStyle = "rgba(159,180,231,.22)";
      context.fillRect(x, y, 1, 1);
    }
  }
  const colors = [
    ["#3184ff", "#58d4ff", "#95ffec"],
    ["#9f5bff", "#c48dff", "#647fff"],
  ];
  for (const [band, stops] of colors.entries()) {
    const gradient = context.createLinearGradient(0, 280, 620, 100);
    stops.forEach((color, i) => gradient.addColorStop(i / 2, color));
    context.strokeStyle = gradient;
    for (let strand = 0; strand < 72; strand++) {
      const v = strand / 71;
      context.beginPath();
      for (let i = 0; i <= 220; i++) {
        const t = i / 220;
        const spread = Math.sin(Math.PI * t);
        const twist = 6.6 * t + (band ? 1.55 : -0.35);
        const angle = twist + v * 2.2;
        const x = -16 + 676 * t + 38 * Math.cos(angle) * spread;
        const y = 236 - 95 * t + 35 * Math.sin(2 * Math.PI * t)
          + spread * (70 * Math.sin(angle) + (band ? 75 : -65) * Math.sin(Math.PI * (t + 0.08)))
          + 45 * (v - 0.5);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.globalAlpha = 0.28 + 0.55 * Math.abs(Math.cos(v * Math.PI));
      context.lineWidth = strand % 12 === 0 ? 1.6 : 0.85;
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

if (context) new ResizeObserver(paintSignal).observe(signal);
