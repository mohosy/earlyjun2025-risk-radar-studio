const DEFAULT_TASKS = [
  { name: "Scope discovery", optimistic: 2, likely: 4, pessimistic: 8 },
  { name: "API implementation", optimistic: 4, likely: 7, pessimistic: 13 },
  { name: "Frontend integration", optimistic: 3, likely: 5, pessimistic: 10 },
  { name: "QA + fixes", optimistic: 2, likely: 4, pessimistic: 9 },
  { name: "Deployment hardening", optimistic: 1, likely: 3, pessimistic: 6 }
];

const taskBody = document.getElementById("taskBody");
const runBtn = document.getElementById("runBtn");
const resetBtn = document.getElementById("resetBtn");
const simCountInput = document.getElementById("simCount");
const riskList = document.getElementById("riskList");

const meanValueEl = document.getElementById("meanValue");
const p50ValueEl = document.getElementById("p50Value");
const p80ValueEl = document.getElementById("p80Value");
const p95ValueEl = document.getElementById("p95Value");
const minValueEl = document.getElementById("minValue");
const maxValueEl = document.getElementById("maxValue");

const canvas = document.getElementById("histogram");
const ctx = canvas.getContext("2d");

function buildRow(task, idx) {
  const tr = document.createElement("tr");
  tr.innerHTML = `
    <td><input data-field="name" data-idx="${idx}" value="${task.name}"></td>
    <td><input data-field="optimistic" data-idx="${idx}" type="number" min="0.5" step="0.5" value="${task.optimistic}"></td>
    <td><input data-field="likely" data-idx="${idx}" type="number" min="0.5" step="0.5" value="${task.likely}"></td>
    <td><input data-field="pessimistic" data-idx="${idx}" type="number" min="0.5" step="0.5" value="${task.pessimistic}"></td>
  `;
  return tr;
}

function renderTaskTable(tasks) {
  taskBody.innerHTML = "";
  tasks.forEach((task, idx) => {
    taskBody.appendChild(buildRow(task, idx));
  });
}

function getTasksFromForm() {
  const tasks = DEFAULT_TASKS.map((base, idx) => {
    const name = taskBody.querySelector(`input[data-field='name'][data-idx='${idx}']`).value.trim() || `Task ${idx + 1}`;
    const optimistic = Number(taskBody.querySelector(`input[data-field='optimistic'][data-idx='${idx}']`).value);
    const likely = Number(taskBody.querySelector(`input[data-field='likely'][data-idx='${idx}']`).value);
    const pessimistic = Number(taskBody.querySelector(`input[data-field='pessimistic'][data-idx='${idx}']`).value);

    const sorted = [optimistic, likely, pessimistic].sort((a, b) => a - b);
    return {
      name,
      optimistic: sorted[0],
      likely: sorted[1],
      pessimistic: sorted[2]
    };
  });

  return tasks;
}

function sampleTriangular(min, mode, max) {
  const u = Math.random();
  const c = (mode - min) / (max - min);
  if (u < c) {
    return min + Math.sqrt(u * (max - min) * (mode - min));
  }
  return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

function runMonteCarlo(tasks, count) {
  const totals = new Array(count);
  const contributions = tasks.map(() => []);

  for (let i = 0; i < count; i += 1) {
    let total = 0;
    for (let t = 0; t < tasks.length; t += 1) {
      const task = tasks[t];
      const sampled = sampleTriangular(task.optimistic, task.likely, task.pessimistic);
      total += sampled;
      contributions[t].push(sampled);
    }
    totals[i] = total;
  }

  totals.sort((a, b) => a - b);

  const mean = totals.reduce((acc, v) => acc + v, 0) / totals.length;

  const summary = {
    mean,
    p50: percentile(totals, 0.5),
    p80: percentile(totals, 0.8),
    p95: percentile(totals, 0.95),
    min: totals[0],
    max: totals[totals.length - 1]
  };

  const risks = contributions.map((values, idx) => {
    const localMean = values.reduce((acc, v) => acc + v, 0) / values.length;
    const variance = values.reduce((acc, v) => acc + (v - localMean) ** 2, 0) / values.length;
    const sd = Math.sqrt(variance);
    return {
      name: tasks[idx].name,
      volatility: sd,
      average: localMean
    };
  });

  risks.sort((a, b) => b.volatility - a.volatility);

  return { totals, summary, risks };
}

function drawHistogram(values, summary) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const margin = { top: 24, right: 24, bottom: 44, left: 52 };
  const width = canvas.width - margin.left - margin.right;
  const height = canvas.height - margin.top - margin.bottom;

  ctx.fillStyle = "#07160f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const bins = 28;
  const min = summary.min;
  const max = summary.max;
  const range = max - min || 1;

  const hist = new Array(bins).fill(0);
  for (const v of values) {
    const normalized = (v - min) / range;
    const bin = Math.min(bins - 1, Math.floor(normalized * bins));
    hist[bin] += 1;
  }

  const maxBin = Math.max(...hist);

  ctx.strokeStyle = "rgba(164, 198, 180, 0.25)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 5; i += 1) {
    const y = margin.top + (height / 5) * i;
    ctx.beginPath();
    ctx.moveTo(margin.left, y);
    ctx.lineTo(margin.left + width, y);
    ctx.stroke();
  }

  for (let i = 0; i < bins; i += 1) {
    const barW = width / bins;
    const barH = (hist[i] / maxBin) * height;
    const x = margin.left + i * barW + 1;
    const y = margin.top + height - barH;

    const gradient = ctx.createLinearGradient(x, y, x, y + barH);
    gradient.addColorStop(0, "rgba(244, 201, 93, 0.95)");
    gradient.addColorStop(1, "rgba(57, 169, 107, 0.92)");

    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, barW - 2, barH);
  }

  function drawMarker(value, label, color) {
    const x = margin.left + ((value - min) / range) * width;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, margin.top);
    ctx.lineTo(x, margin.top + height);
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = "12px Consolas, Monaco, monospace";
    ctx.fillText(label, x + 4, margin.top + 16);
  }

  drawMarker(summary.p50, "P50", "#d7f2e0");
  drawMarker(summary.p80, "P80", "#f4c95d");
  drawMarker(summary.p95, "P95", "#ff9f1c");

  ctx.fillStyle = "#a4c6b4";
  ctx.font = "12px Consolas, Monaco, monospace";
  ctx.fillText(`${min.toFixed(1)}d`, margin.left - 8, margin.top + height + 24);
  ctx.fillText(`${max.toFixed(1)}d`, margin.left + width - 40, margin.top + height + 24);
}

function renderSummary(summary) {
  meanValueEl.textContent = `${summary.mean.toFixed(1)} d`;
  p50ValueEl.textContent = `${summary.p50.toFixed(1)} d`;
  p80ValueEl.textContent = `${summary.p80.toFixed(1)} d`;
  p95ValueEl.textContent = `${summary.p95.toFixed(1)} d`;
  minValueEl.textContent = `${summary.min.toFixed(1)} d`;
  maxValueEl.textContent = `${summary.max.toFixed(1)} d`;
}

function renderRiskList(risks) {
  riskList.innerHTML = "";
  const maxVolatility = Math.max(...risks.map((r) => r.volatility), 1);

  risks.forEach((risk) => {
    const li = document.createElement("li");
    const ratio = (risk.volatility / maxVolatility) * 100;

    li.innerHTML = `
      <div class="risk-top">
        <strong>${risk.name}</strong>
        <span>sigma ${risk.volatility.toFixed(2)}d</span>
      </div>
      <div class="bar"><span style="width:${ratio.toFixed(1)}%"></span></div>
    `;
    riskList.appendChild(li);
  });
}

function executeForecast() {
  const tasks = getTasksFromForm();
  const count = Math.max(500, Math.min(25000, Number(simCountInput.value) || 6000));
  simCountInput.value = String(count);

  const result = runMonteCarlo(tasks, count);
  drawHistogram(result.totals, result.summary);
  renderSummary(result.summary);
  renderRiskList(result.risks);
}

runBtn.addEventListener("click", executeForecast);

resetBtn.addEventListener("click", () => {
  renderTaskTable(DEFAULT_TASKS);
  simCountInput.value = "6000";
  executeForecast();
});

renderTaskTable(DEFAULT_TASKS);
executeForecast();
