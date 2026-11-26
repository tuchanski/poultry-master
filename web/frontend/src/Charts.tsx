import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { number, time } from "./api";
import type { Detail } from "./types";

export function EvolutionChart({ analysis }: { analysis: Detail }) {
  const step = Math.max(1, Math.floor(analysis.frames.length / 60));
  const points = analysis.frames
    .filter((_, i) => i % step === 0 || i === analysis.frames.length - 1)
    .map((f) => ({
      timestamp: f.timestamp,
      detecções: f.detections,
      candidatos: f.candidates,
    }));
  return (
    <div className="chart-container">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart
          data={points}
          margin={{ top: 15, right: 12, bottom: 0, left: -22 }}
        >
          <defs>
            <linearGradient id="chartLime" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#bdf550" stopOpacity={0.55} />
              <stop offset="100%" stopColor="#bdf550" stopOpacity={0.07} />
            </linearGradient>
          </defs>
          <CartesianGrid
            stroke="#deddd3"
            strokeDasharray="3 4"
            vertical={false}
          />
          <XAxis
            dataKey="timestamp"
            tickFormatter={(v) => time(v).slice(0, 5)}
            tickLine={false}
            axisLine={false}
            minTickGap={50}
            tick={{ fontSize: 12, fill: "#76766e" }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "#76766e" }}
          />
          <Tooltip
            labelFormatter={(v) => time(String(v))}
            contentStyle={{
              border: "2px solid #171717",
              borderRadius: 0,
              fontSize: 14,
              boxShadow: "3px 3px 0 #171717",
            }}
          />
          <Area
            type="monotone"
            dataKey="detecções"
            stroke="#171717"
            fill="url(#chartLime)"
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Area
            type="stepAfter"
            dataKey="candidatos"
            name="Sinais de imobilidade"
            stroke="#ef4444"
            fill="#ef444420"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
export function Distribution({
  tracking,
  candidates,
  resting = 0,
}: {
  tracking: number;
  candidates: number;
  resting?: number;
}) {
  const total = tracking + candidates + resting;
  return (
    <div className="distribution">
      <div className="donut">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart>
            <Pie
              data={[
                { value: tracking, name: "Em acompanhamento" },
                { value: candidates, name: "Verificar" },
                { value: resting, name: "Descanso programado" },
              ]}
              dataKey="value"
              innerRadius="70%"
              outerRadius="92%"
              startAngle={90}
              endAngle={-270}
              stroke="#fffef9"
              strokeWidth={4}
              isAnimationActive={false}
            >
              <Cell fill="#bdf550" />
              <Cell fill="#ef4444" />
              <Cell fill="#a8d5fa" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <strong>{number(total)}</strong>
          <span>DETECÇÕES</span>
        </div>
      </div>
      <div className="distribution-legend">
        {resting > 0 && (
          <div>
            <span className="legend-square tracking" /> Descanso
            <strong>{resting}</strong>
          </div>
        )}
        <div>
          <span className="legend-square lime" />
          Em observação<strong>{tracking}</strong>
        </div>
        <div>
          <span className="legend-square candidate" />
          Verificar<strong>{candidates}</strong>
        </div>
      </div>
    </div>
  );
}
