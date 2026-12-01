"use client";
import { useWords } from "@/lib/LanguageContext";
import type { MessageKey } from "@/lib/messages/en";
import { FAULT_AREA_VALUES, LOCATION_VALUES, type FaultArea, type LocationType } from "@/lib/fault-location";
import { Field, selectCls } from "@/components/ui";

/**
 * "Where is it?" on the report form: at the resident's own bed, in the
 * whole room, or in a shared area of their dormitory, and if so in which.
 * The dormitory, the room and the bed are not asked: the server takes them
 * from where the resident lives today.
 *
 * `bedLetter` is the resident's bed as the server reported it, or null when
 * no bed is set. Without a bed "my bed area" cannot be chosen, and the form
 * says why.
 */
export function LocationChoice({
  name, location, area, bedLetter, onLocation, onArea,
}: {
  name: string;
  location: LocationType;
  area: FaultArea | "";
  bedLetter: string | null;
  onLocation: (value: LocationType) => void;
  onArea: (value: FaultArea | "") => void;
}) {
  const { t } = useWords();
  const label = (value: LocationType) => (value === "bed" && bedLetter ? t("report.where.bed.is", { letter: bedLetter }) : t(`report.where.${value}` as MessageKey));
  return (
    <fieldset>
      <legend className="text-sm font-medium text-ink">{t("report.where")} <span aria-hidden>*</span></legend>
      <div className="mt-2 grid gap-1">
        {LOCATION_VALUES.map((value) => {
          const off = value === "bed" && !bedLetter;
          return (
            <label key={value} className={off ? "flex min-h-11 items-center gap-2 text-sm text-muted" : "flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink"}>
              <input type="radio" name={name} required disabled={off} checked={location === value} onChange={() => onLocation(value)} className="h-4 w-4 accent-black" aria-describedby={off ? `${name}-bed-note` : undefined} />
              {label(value)}
            </label>
          );
        })}
      </div>
      {!bedLetter && <p id={`${name}-bed-note`} className="mt-1 text-xs text-muted">{t("report.where.bed.none")}</p>}
      {location === "shared" && (
        <div className="mt-3">
          <Field label={t("report.where.area")} required htmlFor={`${name}-area`} hint={t("report.where.area.hint")}>
            <select id={`${name}-area`} required value={area} onChange={(e) => onArea(e.target.value as FaultArea | "")} className={selectCls}>
              <option value="">{t("report.where.area.choose")}</option>
              {FAULT_AREA_VALUES.map((value) => <option key={value} value={value}>{t(`area.${value}` as MessageKey)}</option>)}
            </select>
          </Field>
        </div>
      )}
    </fieldset>
  );
}
