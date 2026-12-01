"use client";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import { STEP_COUNT, reportSteps, stepLabelKey, stepNumber, type StepState, type Stepped } from "@/lib/report-steps";
import { Icon, cx } from "@/components/ui";

/** The circle of one step. Shape and weight carry the meaning, not colour: filled with a tick, a heavy ring with a dot, a light ring, a dashed ring. */
const CIRCLE: Record<StepState, string> = {
  done: "border-2 border-ink bg-ink text-on-brand",
  now: "border-[3px] border-ink bg-surface text-ink",
  todo: "border border-line-strong bg-surface text-muted",
  skipped: "border border-dashed border-line-strong bg-surface text-muted",
};

/**
 * The steps of one report in a row, with the present step marked. The rule
 * is in lib/report-steps.ts. A reader who does not see the row hears each
 * step with its state ("Sent, done"; "Technician assigned, now").
 */
export function ReportSteps({ report }: { report: Stepped }) {
  const { t } = useWords();
  const steps = reportSteps(report);
  return (
    <ol aria-label={t("steps.label")} className="flex items-start">
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === "now" ? "step" : undefined} className="relative flex min-w-0 flex-1 flex-col items-center px-0.5 text-center">
          {/* The line to the step before: heavy when that part of the way was really walked, so not after a step that did not happen. */}
          {index > 0 && <span aria-hidden className={cx("absolute right-1/2 top-[13px] h-0.5 w-full", steps[index - 1].state === "done" && (step.state === "done" || step.state === "now") ? "bg-ink" : "bg-line")} />}
          <span aria-hidden className={cx("relative z-[1] grid h-7 w-7 place-items-center rounded-full", CIRCLE[step.state])}>
            {step.state === "done" && <Icon.Check width={14} height={14} strokeWidth={3} />}
            {step.state === "now" && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
          </span>
          <span className={cx("mt-1.5 break-words text-[11px] leading-tight sm:text-xs", step.state === "now" ? "font-bold text-ink" : step.state === "done" ? "font-medium text-ink" : "text-ink-2")}>
            {t(stepLabelKey(step.key, report))}
            <span className="sr-only">, {t(`steps.state.${step.state}` as MessageKey)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The same in one line for a list: five short bars and "Step 2 of 5: Technician assigned". */
export function StepsLine({ report }: { report: Stepped }) {
  const { t } = useWords();
  const steps = reportSteps(report);
  const now = steps.find((step) => step.state === "now") ?? steps[0];
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <span aria-hidden className="flex gap-1">
        {steps.map((step) => (
          <span key={step.key} className={cx("h-1.5 w-5 rounded-full", step.state === "done" || step.state === "now" ? "bg-ink" : step.state === "skipped" ? "border border-dashed border-line-strong" : "bg-line")} />
        ))}
      </span>
      <span className="text-xs text-ink-2">{t("steps.line", { number: stepNumber(report.status), count: STEP_COUNT, step: t(stepLabelKey(now.key, report)) })}</span>
    </div>
  );
}
