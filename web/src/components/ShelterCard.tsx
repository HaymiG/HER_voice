"use client";

import { useState } from "react";
import { Clock, MapPin, Phone, Users } from "lucide-react";
import { useLanguage, type TextKey } from "@/i18n/LanguageProvider";
import { reportReferralFailure, type FailureReason, type Service, type ServiceStatus } from "@/api/client";

const STATUS_STYLE: Record<ServiceStatus, string> = {
  open: "border-[#2e5a44] bg-[#e6f0ea] text-[#2e5a44]",
  full: "border-primary bg-[#fbece6] text-primary",
  unknown: "border-line bg-cream text-ink-soft",
};

const REASONS: FailureReason[] = ["full", "closed", "no_answer", "too_far"];

function formatDate(iso: string, lang: "en" | "am") {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

// A number is only offered for calling when the entry is confirmed. Sample entries and anything
// still marked VERIFY never become a "Tap to call" button: a survivor must not dial a placeholder (PDR 11.3).
const callable = (s: Service) => (!s.sample && s.phone && !/verify/i.test(s.phone) ? s.phone : null);

// One directory entry (PDR FR-07) with the one-tap failed-referral report (PDR FR-08).
export default function ShelterCard({ service }: { service: Service }) {
  const { t, lang } = useLanguage();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FailureReason | null>(null);
  const [next, setNext] = useState<Service | null | "loading" | "error">("loading");

  async function choose(r: FailureReason) {
    setReason(r);
    setNext("loading");
    try {
      setNext(await reportReferralFailure(service, r, lang));
    } catch {
      setNext("error");
    }
  }

  const row = "flex items-start gap-2.5 text-ink";
  const icon = "mt-1 shrink-0 text-gold";

  return (
    <article className="flex flex-col gap-4 rounded-lg border border-line bg-surface-card p-5 shadow-[0_6px_20px_-6px_rgba(48,35,31,0.08)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-gold">
            {t(`type_${service.type}` as TextKey)} · {t(`town_${service.town}` as TextKey)}
          </span>
          <h2 className="font-headline text-2xl font-semibold leading-tight text-ink">{service.name}</h2>
        </div>
        <span
          className={`shrink-0 rounded border px-2.5 py-1 text-sm font-semibold ${STATUS_STYLE[service.status]}`}
        >
          {t(`status_${service.status}` as TextKey)}
        </span>
      </div>

      <ul className="flex flex-col gap-2">
        <li className={row}>
          <MapPin size={20} aria-hidden="true" className={icon} />
          <span>{service.address ?? t("shelter_address_note")}</span>
        </li>
        <li className={row}>
          <Clock size={20} aria-hidden="true" className={icon} />
          <span>{service.hours}</span>
        </li>
        <li className={row}>
          <Users size={20} aria-hidden="true" className={icon} />
          <span>{service.serves}</span>
        </li>
      </ul>

      {callable(service) ? (
        <a
          href={`tel:${callable(service)}`}
          className="flex min-h-14 items-center justify-between gap-3 rounded bg-primary px-4 font-semibold text-on-primary transition-colors hover:bg-primary-hover"
        >
          <span className="flex items-center gap-2">
            <Phone size={20} aria-hidden="true" />
            {t("tap_to_call")}
          </span>
          <span className="text-lg tracking-wide">{callable(service)}</span>
        </a>
      ) : (
        <p className="flex min-h-14 items-center gap-2 rounded border border-dashed border-outline px-4 text-ink-soft">
          <Phone size={20} aria-hidden="true" />
          {t("phone_pending")}
        </p>
      )}

      <p className="text-sm text-ink-soft">
        {t("last_verified")}: {formatDate(service.last_verified, lang)} {t("verified_by")} {service.verified_by}
      </p>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 self-start text-[15px] font-semibold text-primary underline underline-offset-4"
      >
        {t("did_not_work")}
      </button>

      {open && (
        <div className="flex flex-col gap-3 rounded-md border border-line bg-surface-low p-4">
          <span className="font-semibold text-ink">{t("what_happened")}</span>
          <div className="grid grid-cols-2 gap-2">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={reason === r}
                onClick={() => choose(r)}
                className={`min-h-12 rounded border px-3 text-[15px] font-semibold transition-colors ${
                  reason === r
                    ? "border-primary bg-[#fbece6] text-primary"
                    : "border-line bg-surface-card text-ink hover:border-primary"
                }`}
              >
                {t(`reason_${r}` as TextKey)}
              </button>
            ))}
          </div>

          {reason && (
            <div aria-live="polite" className="flex flex-col gap-2 border-t border-line pt-3">
              {next === "loading" ? (
                <p className="text-sm text-ink-soft">{t("loading")}</p>
              ) : next === "error" ? (
                <p className="text-ink">{t("shelter_error")}</p>
              ) : (
                <>
                  <p className="text-sm text-ink-soft">{t("report_thanks")}</p>
                  <span className="font-semibold text-ink">{t("next_option")}</span>
                  {next ? (
                    <div className="rounded border border-line bg-surface-card p-3">
                      <p className="font-semibold text-ink">{next.name}</p>
                      <p className="text-sm text-ink-soft">
                        {t(`status_${next.status}` as TextKey)} · {next.hours} · {t(`town_${next.town}` as TextKey)}
                      </p>
                      {callable(next) && (
                        <a href={`tel:${callable(next)}`} className="mt-2 inline-flex items-center gap-2 font-semibold text-primary">
                          <Phone size={16} aria-hidden="true" />
                          {callable(next)}
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-ink">{t("next_none")}</p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
