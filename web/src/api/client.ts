// All backend calls go through this file (PDR section 9).
import {
  mockGetCase,
  mockAdminLaws,
  mockAdminServices,
  mockGetAuditLog,
  mockGetCases,
  mockGetHandoffStatus,
  mockGetInsights,
  mockGetRights,
  mockGetServices,
  mockReportFailure,
  mockRevoke,
  mockSaveLaw,
  mockSaveService,
  mockSendMessage,
  mockShare,
  mockUpdateCase,
} from "./mock";

// Set NEXT_PUBLIC_API_BASE to override (for example http://localhost:8000).
// Default is the hosted Render API. Set NEXT_PUBLIC_API_BASE="" to force mocks.
import { getStaffSession } from "@/lib/staffAuth";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "https://her-voice-i3zg.onrender.com";
export const USE_MOCKS = API_BASE === "";

// Every backend call has a time limit, so a slow or stuck server never leaves her waiting with no answer.
// A request that runs out of time throws an error named "TimeoutError".
const DEFAULT_TIMEOUT_MS = 30_000;
const MESSAGE_TIMEOUT_MS = 60_000; // the chat reply is written by an AI model, and a sleeping server needs time to wake
function timedFetch(url: string, init: RequestInit = {}, ms = DEFAULT_TIMEOUT_MS): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
}
export const isTimeout = (e: unknown) => e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError");

export type DangerLevel = "low" | "medium" | "high";
export type ReplyOption = "know_rights" | "find_shelter" | "legal_volunteer" | "get_help";

export type Source = {
  title: string; // law name or service name
  article?: string;
  date?: string; // version date or last-verified date
};

// Shape agreed with the backend team for POST /message. Update both sides together.
export type MessageResponse = {
  session_id: string;
  reply: string; // empty string means the system is not sure
  level: DangerLevel;
  escalate: boolean; // true: show emergency numbers first
  sources: Source[];
  options: ReplyOption[];
};

export async function sendMessage(
  sessionId: string | null,
  text: string,
  lang: "en" | "am",
  deleteAfterHours: number,
): Promise<MessageResponse> {
  if (USE_MOCKS) return mockSendMessage(sessionId, text, lang);

  const res = await timedFetch(`${API_BASE}/message`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      text,
      channel: "web",
      language: lang,
      delete_after_hours: deleteAfterHours, // her choice in Settings (PDR FR-14)
    }),
  }, MESSAGE_TIMEOUT_MS);
  if (!res.ok) throw new Error(`POST /message failed: ${res.status}`);
  return res.json();
}

// ---- Services directory: GET /shelters and POST /referral-failure ----

export type ServiceType = "shelter" | "one_stop_center" | "police_gender_desk" | "health_facility" | "hotline";
export type ServiceStatus = "open" | "full" | "unknown";
export type Town = "addis_ababa" | "adama";
export type FailureReason = "full" | "closed" | "no_answer" | "too_far";

// One verified directory entry (PDR 11.3). The backend returns verified entries only.
export type Service = {
  entry_id: string;
  name: string;
  type: ServiceType;
  town: Town;
  address: string | null; // null for shelters: the address is given by phone for safety
  phone: string | null;
  hours: string;
  serves: string;
  status: ServiceStatus;
  verified_by: string;
  last_verified: string; // ISO date, for example 2026-11-12
  sample?: boolean; // true for demo entries that nobody has confirmed
};

export async function getServices(lang: "en" | "am"): Promise<Service[]> {
  if (USE_MOCKS) return mockGetServices(lang);
  const res = await timedFetch(`${API_BASE}/shelters?language=${lang}`);
  if (!res.ok) throw new Error(`GET /shelters failed: ${res.status}`);
  return (await res.json()).results;
}

// Logs an anonymous service-gap event: town, service type and reason only. No personal details.
// Returns the next option to show her, or null when there is none.
export async function reportReferralFailure(
  service: Service,
  reason: FailureReason,
  lang: "en" | "am",
): Promise<Service | null> {
  if (USE_MOCKS) return mockReportFailure(service, lang);
  const res = await timedFetch(`${API_BASE}/referral-failure`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ region: service.town, service_type: service.type, reason, language: lang }),
  });
  if (!res.ok) throw new Error(`POST /referral-failure failed: ${res.status}`);
  return (await res.json()).next ?? null;
}

// ---- Consent and handoff: POST /consent, POST /handoff (PDR 6.2) ----

export type ConsentField = "case_type" | "region" | "urgency" | "contact_method" | "help_wanted";
export type SharedFields = Partial<Record<ConsentField, string>>;
export type HandoffStatus = "sent" | "seen" | "accepted" | "declined" | "referred";
export type Handoff = { consent_id: string; case_id: string; status: HandoffStatus };

// Two steps on purpose: the consent record is written first, and a case can only be
// created with a valid consent_id. Only the fields she ticked are sent.
export async function shareWithVolunteer(sessionId: string | null, fields: SharedFields): Promise<Handoff> {
  if (USE_MOCKS) return mockShare(fields);
  const post = async (path: string, body: unknown) => {
    const res = await timedFetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`);
    return res.json();
  };
  const consent = await post("/consent", {
    session_id: sessionId,
    recipient_type: "legal_volunteer",
    fields_shared: Object.keys(fields),
  });
  const handoff = await post("/handoff", { session_id: sessionId, consent_id: consent.consent_id, fields });
  return { consent_id: consent.consent_id, case_id: handoff.case_id, status: handoff.status ?? "sent" };
}

// TODO(backend): these two endpoints are not in PDR section 9 yet. Agree the paths with the backend team.
export async function getHandoffStatus(caseId: string): Promise<HandoffStatus> {
  if (USE_MOCKS) return mockGetHandoffStatus(caseId);
  const res = await timedFetch(`${API_BASE}/handoff/${encodeURIComponent(caseId)}/status`);
  if (!res.ok) throw new Error(`GET handoff status failed: ${res.status}`);
  return (await res.json()).status;
}

export async function revokeConsent(consentId: string): Promise<void> {
  if (USE_MOCKS) return mockRevoke(consentId);
  const res = await timedFetch(`${API_BASE}/consent/${encodeURIComponent(consentId)}/revoke`, { method: "POST" });
  if (!res.ok) throw new Error(`POST consent revoke failed: ${res.status}`);
}

// ---- Delete now: POST /session/delete (used by Quick exit and "Delete everything now") ----
// keepalive lets the request finish even while the page is being left.
export function deleteSession(sessionId: string | null): void {
  if (USE_MOCKS || !sessionId) return;
  try {
    void fetch(`${API_BASE}/session/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* leaving the page must never be blocked by a network error */
  }
}

// ---- Responder portal: GET /cases (role-based on the backend, PDR FR-10) ----

export type CaseStatus = "waiting" | "accepted" | "referred" | "declined";

// A consented case. It holds only the fields she approved: never a name, never chat text.
export type Case = {
  case_id: string;
  level: DangerLevel;
  status: CaseStatus;
  created_at: string; // ISO time the case was created
  shared: SharedFields;
  consent: { consent_id: string; given_at: string; fields_shared: ConsentField[] };
  activity: CaseActivity[]; // newest last
};

export type CaseAction = "accept" | "decline" | "refer";
export type CaseActivity = {
  at: string;
  action: "consent_given" | "viewed" | "accepted" | "declined" | "referred";
  note?: string;
};

export async function getCases(): Promise<Case[]> {
  if (USE_MOCKS) return mockGetCases();
  const res = await timedFetch(`${API_BASE}/cases`, { headers: staffHeaders() });
  if (!res.ok) throw new Error(`GET /cases failed: ${res.status}`);
  return (await res.json()).cases;
}

// Opening a case is itself logged by the backend (PDR NFR-06). Returns null when it no longer exists.
export async function getCase(caseId: string): Promise<Case | null> {
  if (USE_MOCKS) return mockGetCase(caseId);
  const res = await timedFetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}`, { headers: staffHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET /cases/{id} failed: ${res.status}`);
  return res.json();
}

// PATCH /cases/{id}: accept, decline or refer. The backend writes the audit log entry.
export async function updateCase(caseId: string, action: CaseAction, note = ""): Promise<Case> {
  if (USE_MOCKS) return mockUpdateCase(caseId, action, note);
  const res = await timedFetch(`${API_BASE}/cases/${encodeURIComponent(caseId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...staffHeaders() },
    body: JSON.stringify({ action, note }),
  });
  if (!res.ok) throw new Error(`PATCH /cases/{id} failed: ${res.status}`);
  return res.json();
}

// ---- Dashboard: GET /insights (aggregated counts only, PDR FR-15) ----

export type InsightRegion = "addis_ababa" | "oromia" | "amhara" | "sidama" | "tigray";
export type InsightCaseType = "domestic_violence" | "sexual_violence" | "sextortion" | "other";

export type Insights = {
  synthetic: boolean;
  min_group: number;
  kpis: { cases: number; median_minutes_to_referral: number; failed_referral_share: number };
  by_region_type: { region: InsightRegion; case_type: InsightCaseType; count: number }[];
  failed_by_region: { region: InsightRegion; referrals: number; failed: number }[];
  referral_gaps: { region: InsightRegion; service_type: ServiceType; reason: FailureReason; count: number }[];
  legal_gap_flags: { flag_id: string; note: string; count: number }[];
};

export const MIN_GROUP = 5;

// Second guard (PDR NFR-08). The backend already drops small groups; the page never trusts that.
// A count under the minimum is removed here so it can never reach the screen.
export function applyMinGroup(data: Insights): Insights {
  const min = Math.max(MIN_GROUP, data.min_group || 0);
  return {
    ...data,
    min_group: min,
    by_region_type: data.by_region_type.filter((r) => r.count >= min),
    failed_by_region: data.failed_by_region.filter((r) => r.failed >= min && r.referrals >= min),
    referral_gaps: data.referral_gaps.filter((r) => r.count >= min),
    legal_gap_flags: data.legal_gap_flags.filter((r) => r.count >= min),
  };
}

export async function getInsights(lang: "en" | "am"): Promise<Insights> {
  if (USE_MOCKS) return applyMinGroup(await mockGetInsights(lang));
  const res = await timedFetch(`${API_BASE}/insights?language=${lang}`, { headers: staffHeaders() });
  if (!res.ok) throw new Error(`GET /insights failed: ${res.status}`);
  return applyMinGroup(await res.json());
}

// ---- Audit log (PDR NFR-06, NFR-07): read-only ----

export type AuditAction = "viewed" | "accepted" | "declined" | "referred" | "consent_given" | "consent_revoked";
export type AuditEntry = {
  log_id: string;
  at: string;
  actor: string | null; // staff member, or null when the survivor did it herself
  action: AuditAction;
  case_id: string;
};

// TODO(backend): this endpoint is not in PDR section 9 yet. Agree the path with the backend team.
export async function getAuditLog(): Promise<AuditEntry[]> {
  if (USE_MOCKS) return mockGetAuditLog();
  const res = await timedFetch(`${API_BASE}/audit-log`, { headers: staffHeaders() });
  if (!res.ok) throw new Error(`GET /audit-log failed: ${res.status}`);
  return (await res.json()).entries;
}

// ---- Admin: service directory and law library (PDR 12.2) ----
// TODO(backend): these admin endpoints are not in PDR section 9 yet. Agree the paths with the backend team.

// Admin view of a directory entry. `verified` false means survivors never see it (PDR 11.3).
export type AdminService = {
  entry_id: string; // empty string for a new entry
  name: string;
  type: ServiceType;
  town: Town;
  phone: string;
  hours: string;
  serves: string;
  status: ServiceStatus;
  verified: boolean;
  verified_by: string;
  last_verified: string; // ISO date or ""
};

// One article per entry (PDR 11.2). `reviewed` false means it is never used in an answer.
export type LawEntry = {
  entry_id: string; // empty string for a new entry
  law_name: string;
  article: string;
  version_date: string;
  summary_en: string;
  summary_am: string;
  reviewed: boolean;
  reviewer: string;
  review_date: string; // ISO date or ""
};

async function adminRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await timedFetch(`${API_BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...staffHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status}`);
  return res.json();
}

export const getAdminServices = (): Promise<AdminService[]> =>
  USE_MOCKS ? mockAdminServices() : adminRequest("/admin/services");
export const saveAdminService = (entry: AdminService): Promise<AdminService> =>
  USE_MOCKS ? mockSaveService(entry) : adminRequest("/admin/services", entry.entry_id ? "PUT" : "POST", entry);
export const getLawEntries = (): Promise<LawEntry[]> => (USE_MOCKS ? mockAdminLaws() : adminRequest("/admin/laws"));
export const saveLawEntry = (entry: LawEntry): Promise<LawEntry> =>
  USE_MOCKS ? mockSaveLaw(entry) : adminRequest("/admin/laws", entry.entry_id ? "PUT" : "POST", entry);

// ---- Know my rights: GET /rights (PDR FR-05, FR-06) ----

export type RightsTopic = "sexual_violence" | "domestic_violence" | "sextortion" | "other";
export type RightsAnswer = {
  found: boolean; // false: no clear provision. The backend logs a legal gap flag.
  is_crime: string;
  rights: string[];
  next_steps: string[];
  sources: Source[]; // every answer must name its law, article and version date
  sample?: boolean; // true for demo answers that are not real legal information
};

export async function getRights(topic: RightsTopic | null, text: string, lang: "en" | "am"): Promise<RightsAnswer> {
  if (USE_MOCKS) return mockGetRights(topic, lang);
  const query = new URLSearchParams({ language: lang, text });
  if (topic) query.set("case_type", topic);
  const res = await timedFetch(`${API_BASE}/rights?${query}`);
  if (!res.ok) throw new Error(`GET /rights failed: ${res.status}`);
  return res.json();
}

// ---- Staff login (PDR NFR-06: unique logins, role-based access) ----
// TODO(backend): the login endpoint is not in PDR section 9 yet. Agree the path with the backend team.

export type StaffSession = { token: string; name: string; role: "responder" | "admin" };

// Every staff request carries the responder's token so the backend can check the role and log the action.
function staffHeaders(): Record<string, string> {
  const session = getStaffSession();
  return session ? { Authorization: `Bearer ${session.token}` } : {};
}

export async function staffLogin(email: string, password: string): Promise<StaffSession> {
  // MOCK ONLY: accepts anything. There are no real accounts and no real data behind it.
  if (USE_MOCKS) return { token: "demo-token", name: "Demo responder", role: "admin" };
  const res = await timedFetch(`${API_BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`POST /auth/login failed: ${res.status}`);
  return res.json();
}
