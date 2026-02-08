"use client";

import { Card, CardContent } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

interface CalibrationBucket {
  predictedProb: number;
  actualWinRate: number;
  count: number;
}

interface ModelCalibrationChartProps {
  totalPredictions: number;
  correctPredictions: number;
  accuracy: number;
  calibration: CalibrationBucket[];
}

export function ModelCalibrationChart({
  totalPredictions,
  correctPredictions,
  accuracy,
  calibration,
}: ModelCalibrationChartProps) {
  if (totalPredictions === 0) {
    return (
      <Card padding="lg">
        <p className="text-sm text-[var(--text-tertiary)]">No model predictions to calibrate yet.</p>
      </Card>
    );
  }

  // Calculate Brier score from calibration data
  const brierScore = calibration.reduce((sum, b) => {
    const diff = b.predictedProb - b.actualWinRate;
    return sum + diff * diff * b.count;
  }, 0) / Math.max(1, calibration.reduce((sum, b) => sum + b.count, 0));

  return (
    <div className="space-y-4">
      {/* Summary Cards */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Predictions</p>
          <p className="text-lg font-semibold text-[var(--text-primary)]">{totalPredictions}</p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Correct</p>
          <p className="text-lg font-semibold text-[var(--accent-success)]">{correctPredictions}</p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Accuracy</p>
          <p className={`text-lg font-semibold ${
            accuracy > 0.55 ? "text-[var(--accent-success)]" :
            accuracy > 0.45 ? "text-[var(--text-primary)]" :
            "text-[var(--accent-error)]"
          }`}>
            {(accuracy * 100).toFixed(1)}%
          </p>
        </div>
        <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
          <p className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mb-1">Brier Score</p>
          <p className={`text-lg font-semibold ${
            brierScore < 0.2 ? "text-[var(--accent-success)]" :
            brierScore < 0.3 ? "text-[var(--text-primary)]" :
            "text-[var(--accent-error)]"
          }`}>
            {brierScore.toFixed(3)}
          </p>
        </div>
      </div>

      {/* Calibration Chart */}
      {calibration.length > 0 && (
        <Card>
          <CardContent>
            <p className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider mb-4">
              Calibration Plot (Predicted vs Actual)
            </p>

            {/* Chart area */}
            <div className="relative">
              {/* Grid and diagonal reference line */}
              <div className="aspect-square max-w-md mx-auto relative bg-[var(--bg-tertiary)] rounded-lg p-6">
                {/* Perfect calibration diagonal */}
                <div
                  className="absolute bg-[var(--text-tertiary)]/20"
                  style={{
                    left: "24px",
                    bottom: "24px",
                    width: "calc(100% - 48px)",
                    height: "2px",
                    transformOrigin: "left bottom",
                    transform: "rotate(-45deg) scaleX(1.414)",
                  }}
                />

                {/* Data points */}
                {calibration.map((b, i) => {
                  const x = b.predictedProb * 100;
                  const y = b.actualWinRate * 100;
                  const size = Math.max(8, Math.min(24, b.count / 2));
                  const deviation = Math.abs(b.predictedProb - b.actualWinRate);
                  const color = deviation < 0.05
                    ? "bg-[var(--accent-success)]"
                    : deviation < 0.1
                    ? "bg-[var(--accent-warning)]"
                    : "bg-[var(--accent-error)]";

                  return (
                    <div
                      key={i}
                      className={`absolute rounded-full ${color} opacity-80 hover:opacity-100 transition-opacity cursor-default`}
                      style={{
                        left: `calc(24px + ${x}% * (100% - 48px) / 100)`,
                        bottom: `calc(24px + ${y}% * (100% - 48px) / 100)`,
                        width: `${size}px`,
                        height: `${size}px`,
                        transform: "translate(-50%, 50%)",
                      }}
                      title={`Predicted: ${(b.predictedProb * 100).toFixed(0)}%, Actual: ${(b.actualWinRate * 100).toFixed(0)}%, n=${b.count}`}
                    />
                  );
                })}

                {/* Axis labels */}
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 text-[10px] text-[var(--text-tertiary)]">
                  Predicted Probability
                </span>
                <span className="absolute left-0 top-1/2 -translate-y-1/2 -rotate-90 text-[10px] text-[var(--text-tertiary)]">
                  Actual Win Rate
                </span>
              </div>
            </div>

            {/* Calibration Table */}
            <div className="mt-4 space-y-1.5">
              {calibration.map((b, i) => {
                const diff = b.actualWinRate - b.predictedProb;
                return (
                  <div key={i} className="flex items-center gap-3 text-xs">
                    <span className="text-[var(--text-tertiary)] w-20 flex-shrink-0 tabular-nums">
                      Pred: {(b.predictedProb * 100).toFixed(0)}%
                    </span>
                    <div className="flex-1 relative h-4 bg-[var(--bg-tertiary)] rounded overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 bg-[var(--accent-primary)]/25 rounded"
                        style={{ width: `${b.predictedProb * 100}%` }}
                      />
                      <div
                        className={`absolute inset-y-0 left-0 rounded ${
                          Math.abs(diff) < 0.05 ? "bg-[var(--accent-success)]" : "bg-[var(--accent-warning)]"
                        }`}
                        style={{ width: `${b.actualWinRate * 100}%`, opacity: 0.6 }}
                      />
                    </div>
                    <span className="text-[var(--text-secondary)] w-16 flex-shrink-0 text-right tabular-nums">
                      Act: {(b.actualWinRate * 100).toFixed(0)}%
                    </span>
                    <Badge
                      variant={Math.abs(diff) < 0.05 ? "success" : Math.abs(diff) < 0.1 ? "warning" : "error"}
                      size="sm"
                    >
                      n={b.count}
                    </Badge>
                  </div>
                );
              })}
            </div>

            <p className="text-[10px] text-[var(--text-tertiary)] mt-3">
              Perfect calibration means predicted probability matches actual win frequency.
              Brier score &lt; 0.2 indicates good calibration. Green dots = well calibrated, red = miscalibrated.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
