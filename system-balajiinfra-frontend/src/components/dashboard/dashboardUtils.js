import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export const CHART_COLORS = {
  blue: "#2563EB",
  navy: "#1E293B",
  green: "#059669",
  amber: "#D97706",
  red: "#E11D48",
  indigo: "#4F46E5",
  cyan: "#0891B2",
  slate: "#64748B",
};

export function formatINR(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatINRCompact(val) {
  const num = Number(val || 0);
  if (Math.abs(num) >= 1e7) return `₹${(num / 1e7).toFixed(2)} Cr`;
  if (Math.abs(num) >= 1e5) return `₹${(num / 1e5).toFixed(2)} L`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export const COMPACT_CHART_OPTIONS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: "bottom",
      labels: { boxWidth: 10, font: { size: 11 }, padding: 12 },
    },
    tooltip: {
      callbacks: {
        label: (ctx) => {
          const val = ctx.parsed?.y ?? ctx.parsed?.x ?? ctx.parsed ?? 0;
          const label = ctx.dataset?.label || ctx.label || "";
          return `${label}: ${typeof val === "number" && val >= 100 ? formatINR(val) : val}`;
        },
      },
    },
  },
  scales: {
    x: { grid: { display: false }, ticks: { font: { size: 10 } } },
    y: { grid: { color: "#F1F5F9" }, ticks: { font: { size: 10 } } },
  },
};
