import crypto from "node:crypto";
import Papa from "papaparse";
import type { ActivityCategory, DurationSource, SourceKind } from "@/types/domain";
import { ValidationError } from "@/lib/errors";
import { sanitizeUntrustedText } from "@/modules/extraction/file-validator";

export interface NormalizedCandidateRecord {
  recordHash: string;
  occurredOn: string | null;
  endedOn: string | null;
  datePrecision: "timestamp" | "day" | "month" | "range" | "undated";
  category: ActivityCategory;
  durationMinutes: number | null;
  durationSource: DurationSource;
  rawExcerpt: string;
  normalizedText: string;
  mentionedPeople: string[];
  mentionedProjects: string[];
  sentimentScore: number | null;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  january: "01",
  feb: "02",
  february: "02",
  mar: "03",
  march: "03",
  apr: "04",
  april: "04",
  may: "05",
  jun: "06",
  june: "06",
  jul: "07",
  july: "07",
  aug: "08",
  august: "08",
  sep: "09",
  sept: "09",
  september: "09",
  oct: "10",
  october: "10",
  nov: "11",
  november: "11",
  dec: "12",
  december: "12",
};

const CATEGORY_KEYWORDS: Array<{ category: ActivityCategory; terms: RegExp }> = [
  {
    category: "fitness",
    terms: /\b(run|running|marathon|gym|workout|lifting|yoga|cycling|swim|hike|cardio|fitness|5k|10k|training)\b/i,
  },
  {
    category: "business",
    terms: /\b(startup|client|revenue|launch|launched|pitch|invoice|customer|saas|business|founder|marketing|sales)\b/i,
  },
  {
    category: "learning",
    terms: /\b(course|study|studied|learned|learning|book|tutorial|typescript|python|algorithm|lecture|degree|exam|certification)\b/i,
  },
  {
    category: "personal_projects",
    terms: /\b(side project|personal project|prototype|github|open source|built|shipped|app|portfolio|hackathon|indie)\b/i,
  },
  {
    category: "relationships",
    terms: /\b(family|dinner with|coffee with|friend|mentor|partner|mom|dad|sister|brother|helped me|caught up with|celebrated with)\b/i,
  },
  {
    category: "entertainment",
    terms: /\b(movie|concert|game night|gaming|vacation|netflix|festival|cinema|holiday|relaxing)\b/i,
  },
  {
    category: "work",
    terms: /\b(sprint|standup|meeting|deadline|deployment|office|manager|team|quarterly|production|ticket|on-call|work)\b/i,
  },
];

const POSITIVE_WORDS = [
  "proud",
  "happy",
  "excited",
  "grateful",
  "achieved",
  "completed",
  "launched",
  "shipped",
  "breakthrough",
  "great",
  "energized",
  "celebrated",
  "won",
  "milestone",
];

const NEGATIVE_WORDS = [
  "stressed",
  "stressful",
  "overwhelmed",
  "burnout",
  "exhausted",
  "failed",
  "abandoned",
  "postponed",
  "struggled",
  "anxious",
  "frustrated",
  "missed",
  "blocked",
  "hardest",
];

const STOPWORD_NAMES = new Set([
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
  "Project",
  "Goal",
  "Today",
  "Yesterday",
  "Morning",
  "Evening",
  "Team",
  "Work",
]);

function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export function extractDateFromText(text: string): {
  occurredOn: string | null;
  precision: NormalizedCandidateRecord["datePrecision"];
} {
  const isoMatch = text.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    if (isValidIsoDate(candidate)) {
      return { occurredOn: candidate, precision: "day" };
    }
  }

  const namedMatch = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2}),?\s+(20\d{2})\b/i,
  );
  if (namedMatch) {
    const mKey = namedMatch[1]?.toLowerCase() ?? "";
    const month = MONTH_MAP[mKey];
    const day = (namedMatch[2] ?? "1").padStart(2, "0");
    const year = namedMatch[3] ?? "2026";
    const candidate = `${year}-${month}-${day}`;
    if (month && isValidIsoDate(candidate)) {
      return { occurredOn: candidate, precision: "day" };
    }
  }

  const monthOnlyMatch = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(20\d{2})\b/i,
  );
  if (monthOnlyMatch) {
    const month = MONTH_MAP[monthOnlyMatch[1]?.toLowerCase() ?? ""];
    const year = monthOnlyMatch[2] ?? "2026";
    if (month) {
      return { occurredOn: `${year}-${month}-01`, precision: "month" };
    }
  }

  return { occurredOn: null, precision: "undated" };
}

export function classifyActivityCategory(text: string, declaredCategory?: string): ActivityCategory {
  if (declaredCategory) {
    const norm = declaredCategory.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const directMap: Record<string, ActivityCategory> = {
      work: "work",
      career: "work",
      job: "work",
      learning: "learning",
      education: "learning",
      study: "learning",
      business: "business",
      startup: "business",
      entrepreneurship: "business",
      personal_projects: "personal_projects",
      personal_project: "personal_projects",
      project: "personal_projects",
      coding: "personal_projects",
      fitness: "fitness",
      health: "fitness",
      exercise: "fitness",
      sport: "fitness",
      relationships: "relationships",
      social: "relationships",
      family: "relationships",
      friends: "relationships",
      entertainment: "entertainment",
      leisure: "entertainment",
      other: "other",
    };
    if (directMap[norm]) {
      return directMap[norm];
    }
  }

  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.terms.test(text)) {
      return rule.category;
    }
  }
  return "other";
}

/**
 * Extracts duration strictly distinguishing recorded vs estimated vs unavailable time (Section 4.3).
 */
export function extractDuration(
  text: string,
  explicitMinutes?: number | null,
): { durationMinutes: number | null; durationSource: DurationSource } {
  if (typeof explicitMinutes === "number" && Number.isFinite(explicitMinutes) && explicitMinutes > 0) {
    return {
      durationMinutes: Math.min(1440, Math.round(explicitMinutes)),
      durationSource: "recorded",
    };
  }

  const hoursAndMins = text.match(/\b(\d{1,2})\s*(?:h|hr|hrs|hours)\s*(\d{1,2})\s*(?:m|min|mins|minutes)\b/i);
  if (hoursAndMins) {
    const h = Number(hoursAndMins[1]);
    const m = Number(hoursAndMins[2]);
    const total = h * 60 + m;
    if (total > 0 && total <= 1440) {
      return { durationMinutes: total, durationSource: "recorded" };
    }
  }

  const decimalHours = text.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:hours|hour|hrs|hr)\b/i);
  if (decimalHours) {
    const total = Math.round(Number(decimalHours[1]) * 60);
    if (total > 0 && total <= 1440) {
      return { durationMinutes: total, durationSource: "recorded" };
    }
  }

  const minsMatch = text.match(/\b(\d{1,3})\s*(?:minutes|minute|mins|min)\b/i);
  if (minsMatch) {
    const total = Number(minsMatch[1]);
    if (total > 0 && total <= 1440) {
      return { durationMinutes: total, durationSource: "recorded" };
    }
  }

  if (/\b(all afternoon|half day|entire morning|whole evening)\b/i.test(text)) {
    return { durationMinutes: 180, durationSource: "estimated" };
  }

  return { durationMinutes: null, durationSource: "unavailable" };
}

export function extractMentionedPeople(text: string, explicitPeople?: string[]): string[] {
  const people = new Set<string>();
  if (explicitPeople) {
    for (const p of explicitPeople) {
      const cleaned = p.trim();
      if (cleaned.length >= 2 && cleaned.length <= 50) {
        people.add(cleaned);
      }
    }
  }

  const patterns = [
    /\b(?:with|helped by|mentor(?:ed by)?|thanks to|met with|paired with|supported by|called)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20})?)\b/g,
    /@([A-Z][a-zA-Z]{2,24})\b/g,
  ];

  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const candidate = match[1]?.trim();
      if (candidate && !STOPWORD_NAMES.has(candidate.split(" ")[0] ?? "")) {
        people.add(candidate);
      }
    }
  }

  return Array.from(people).slice(0, 8);
}

export function extractMentionedProjects(text: string, explicitProject?: string): string[] {
  const projects = new Set<string>();
  if (explicitProject && explicitProject.trim().length >= 2) {
    projects.add(explicitProject.trim().slice(0, 60));
  }

  const projectPatterns = [
    /\bProject[:\s]+([A-Z][A-Za-z0-9_-]{1,35}(?:\s+[A-Z][A-Za-z0-9_-]{1,25})?)/g,
    /#project-([a-z0-9-]{2,35})/gi,
  ];

  for (const regex of projectPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const name = match[1]?.trim();
      if (name) {
        projects.add(name);
      }
    }
  }

  return Array.from(projects).slice(0, 6);
}

export function scoreSentiment(text: string): number | null {
  const lower = text.toLowerCase();
  let pos = 0;
  let neg = 0;
  for (const word of POSITIVE_WORDS) {
    if (lower.includes(word)) pos += 1;
  }
  for (const word of NEGATIVE_WORDS) {
    if (lower.includes(word)) neg += 1;
  }
  if (pos === 0 && neg === 0) return null;
  const raw = (pos - neg) / Math.max(2, pos + neg);
  return Number(Math.max(-1, Math.min(1, raw)).toFixed(2));
}

export function computeRecordHash(
  occurredOn: string | null,
  category: ActivityCategory,
  normalizedText: string,
  durationMinutes: number | null,
): string {
  const canonical = `${occurredOn ?? "undated"}|${category}|${durationMinutes ?? "none"}|${normalizedText
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()}`;
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

function buildRecord(params: {
  occurredOn: string | null;
  endedOn?: string | null;
  datePrecision: NormalizedCandidateRecord["datePrecision"];
  rawExcerpt: string;
  normalizedText: string;
  declaredCategory?: string;
  explicitMinutes?: number | null;
  explicitPeople?: string[];
  explicitProject?: string;
}): NormalizedCandidateRecord | null {
  const cleanRaw = sanitizeUntrustedText(params.rawExcerpt).slice(0, 2000);
  const cleanNorm = sanitizeUntrustedText(params.normalizedText).replace(/\s+/g, " ").trim().slice(0, 1500);
  if (cleanNorm.length < 3) return null;

  const category = classifyActivityCategory(cleanNorm, params.declaredCategory);
  const duration = extractDuration(cleanNorm, params.explicitMinutes);
  const mentionedPeople = extractMentionedPeople(cleanNorm, params.explicitPeople);
  const mentionedProjects = extractMentionedProjects(cleanNorm, params.explicitProject);
  const sentimentScore = scoreSentiment(cleanNorm);
  const recordHash = computeRecordHash(params.occurredOn, category, cleanNorm, duration.durationMinutes);

  return {
    recordHash,
    occurredOn: params.occurredOn,
    endedOn: params.endedOn ?? null,
    datePrecision: params.datePrecision,
    category,
    durationMinutes: duration.durationMinutes,
    durationSource: duration.durationSource,
    rawExcerpt: cleanRaw,
    normalizedText: cleanNorm,
    mentionedPeople,
    mentionedProjects,
    sentimentScore,
  };
}

function parseJournalOrMarkdown(text: string): NormalizedCandidateRecord[] {
  const lines = text.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];

  const isHeaderOrDatedStart = (line: string): boolean =>
    /^#{1,4}\s+/.test(line) ||
    /^\s*[-*]?\s*20\d{2}-\d{2}-\d{2}\b/.test(line) ||
    /^\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+20\d{2}/i.test(line);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.length > 0) {
        blocks.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    if (isHeaderOrDatedStart(trimmed) && current.length > 0) {
      blocks.push(current.join("\n"));
      current = [trimmed];
    } else {
      current.push(trimmed);
    }
  }
  if (current.length > 0) {
    blocks.push(current.join("\n"));
  }

  const results: NormalizedCandidateRecord[] = [];
  let lastSeenDate: string | null = null;
  let lastPrecision: NormalizedCandidateRecord["datePrecision"] = "undated";

  for (const block of blocks) {
    const extractedDate = extractDateFromText(block);
    const occurredOn = extractedDate.occurredOn ?? lastSeenDate;
    const precision = extractedDate.occurredOn ? extractedDate.precision : lastPrecision;
    if (extractedDate.occurredOn) {
      lastSeenDate = extractedDate.occurredOn;
      lastPrecision = extractedDate.precision;
    }

    const strippedHeading = block.replace(/^#{1,4}\s*/, "").trim();
    const rec = buildRecord({
      occurredOn,
      datePrecision: precision,
      rawExcerpt: block,
      normalizedText: strippedHeading,
    });
    if (rec) {
      results.push(rec);
    }
  }

  return results;
}

function parseCsvRecords(text: string): NormalizedCandidateRecord[] {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new ValidationError(`Malformed CSV upload: ${parsed.errors[0]?.message ?? "Unable to parse rows."}`);
  }

  const results: NormalizedCandidateRecord[] = [];
  for (const row of parsed.data) {
    const dateField = row.date ?? row.timestamp ?? row.day ?? row.occurred_on ?? row.start_date ?? "";
    const textField =
      row.description ?? row.notes ?? row.note ?? row.summary ?? row.activity ?? row.title ?? row.entry ?? "";
    const titleField = row.title && row.title !== textField ? `${row.title}: ${textField}` : textField;
    const categoryField = row.category ?? row.type ?? row.domain;
    const projectField = row.project ?? row.project_name;
    const peopleField = row.people ?? row.collaborators ?? row.with;

    let explicitMinutes: number | null = null;
    if (row.minutes && !Number.isNaN(Number(row.minutes))) {
      explicitMinutes = Number(row.minutes);
    } else if (row.duration_minutes && !Number.isNaN(Number(row.duration_minutes))) {
      explicitMinutes = Number(row.duration_minutes);
    } else if (row.hours && !Number.isNaN(Number(row.hours))) {
      explicitMinutes = Math.round(Number(row.hours) * 60);
    }

    const dateRes = extractDateFromText(dateField || titleField);
    const combined = titleField.trim() || Object.values(row).filter(Boolean).join(" — ");

    const rec = buildRecord({
      occurredOn: dateRes.occurredOn,
      datePrecision: dateRes.precision,
      rawExcerpt: JSON.stringify(row),
      normalizedText: combined,
      declaredCategory: categoryField,
      explicitMinutes,
      explicitPeople: peopleField ? peopleField.split(/[,;]/).map((s) => s.trim()) : undefined,
      explicitProject: projectField,
    });
    if (rec) {
      results.push(rec);
    }
  }
  return results;
}

function parseIcsTimestamp(rawVal: string): { dateIso: string | null; epochMs: number | null } {
  const clean = rawVal.trim().replace(/^.*:/, "");
  const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?/);
  if (!m) return { dateIso: null, epochMs: null };
  const dateIso = `${m[1]}-${m[2]}-${m[3]}`;
  if (!isValidIsoDate(dateIso)) return { dateIso: null, epochMs: null };
  if (m[4] && m[5]) {
    const dt = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? "0"));
    return { dateIso, epochMs: dt };
  }
  return { dateIso, epochMs: null };
}

function parseIcsCalendar(text: string): NormalizedCandidateRecord[] {
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new ValidationError("Malformed ICS calendar file: missing BEGIN:VCALENDAR header.");
  }

  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const eventChunks = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const results: NormalizedCandidateRecord[] = [];

  for (const chunk of eventChunks) {
    const body = chunk.split(/END:VEVENT/i)[0] ?? "";
    const lines = body.split(/\r?\n/);
    let dtStartRaw = "";
    let dtEndRaw = "";
    let summary = "";
    let description = "";
    const attendees: string[] = [];

    for (const line of lines) {
      if (/^DTSTART/i.test(line)) dtStartRaw = line;
      else if (/^DTEND/i.test(line)) dtEndRaw = line;
      else if (/^SUMMARY:/i.test(line)) summary = line.replace(/^SUMMARY:/i, "").trim();
      else if (/^DESCRIPTION:/i.test(line)) {
        description = line.replace(/^DESCRIPTION:/i, "").replace(/\\n/g, " ").trim();
      } else if (/^ATTENDEE/i.test(line)) {
        const cnMatch = line.match(/CN=([^;:]+)/i);
        if (cnMatch?.[1]) attendees.push(cnMatch[1].trim());
      }
    }

    const startParsed = parseIcsTimestamp(dtStartRaw);
    const endParsed = parseIcsTimestamp(dtEndRaw);
    let explicitMinutes: number | null = null;
    if (startParsed.epochMs !== null && endParsed.epochMs !== null && endParsed.epochMs > startParsed.epochMs) {
      const diffMins = Math.round((endParsed.epochMs - startParsed.epochMs) / 60000);
      if (diffMins > 0 && diffMins <= 1440) {
        explicitMinutes = diffMins;
      }
    }

    const combinedText = [summary, description].filter(Boolean).join(" — ");
    const rec = buildRecord({
      occurredOn: startParsed.dateIso,
      endedOn: endParsed.dateIso,
      datePrecision: startParsed.epochMs !== null ? "timestamp" : startParsed.dateIso ? "day" : "undated",
      rawExcerpt: body.trim(),
      normalizedText: combinedText,
      explicitMinutes,
      explicitPeople: attendees,
    });
    if (rec) {
      results.push(rec);
    }
  }
  return results;
}

function parseJsonDocument(text: string): NormalizedCandidateRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationError("Malformed JSON document: invalid JSON syntax.");
  }

  const items: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { records?: unknown[] }).records)
      ? ((parsed as { records: unknown[] }).records ?? [])
      : typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { entries?: unknown[] }).entries)
        ? ((parsed as { entries: unknown[] }).entries ?? [])
        : [parsed];

  const results: NormalizedCandidateRecord[] = [];
  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item as Record<string, unknown>;
    const rawDate = String(obj.date ?? obj.occurredOn ?? obj.timestamp ?? "");
    const rawText = String(obj.text ?? obj.summary ?? obj.description ?? obj.title ?? obj.note ?? "");
    const category = typeof obj.category === "string" ? obj.category : undefined;
    const minutes =
      typeof obj.durationMinutes === "number"
        ? obj.durationMinutes
        : typeof obj.hours === "number"
          ? Math.round(obj.hours * 60)
          : null;
    const people = Array.isArray(obj.people) ? obj.people.map(String) : undefined;
    const project = typeof obj.project === "string" ? obj.project : undefined;

    const dateRes = extractDateFromText(rawDate || rawText);
    const rec = buildRecord({
      occurredOn: dateRes.occurredOn,
      datePrecision: dateRes.precision,
      rawExcerpt: JSON.stringify(obj),
      normalizedText: rawText || JSON.stringify(obj),
      declaredCategory: category,
      explicitMinutes: minutes,
      explicitPeople: people,
      explicitProject: project,
    });
    if (rec) {
      results.push(rec);
    }
  }
  return results;
}

export function extractAndDeduplicateRecords(
  extension: string,
  _sourceKind: SourceKind,
  utf8Text: string,
  existingHashes: Set<string> = new Set(),
): {
  uniqueRecords: NormalizedCandidateRecord[];
  duplicatesSkipped: number;
} {
  let rawCandidates: NormalizedCandidateRecord[];
  switch (extension.toLowerCase()) {
    case ".csv":
      rawCandidates = parseCsvRecords(utf8Text);
      break;
    case ".ics":
      rawCandidates = parseIcsCalendar(utf8Text);
      break;
    case ".json":
      rawCandidates = parseJsonDocument(utf8Text);
      break;
    default:
      rawCandidates = parseJournalOrMarkdown(utf8Text);
      break;
  }

  const seen = new Set(existingHashes);
  const uniqueRecords: NormalizedCandidateRecord[] = [];
  let duplicatesSkipped = 0;

  for (const candidate of rawCandidates) {
    if (seen.has(candidate.recordHash)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(candidate.recordHash);
    uniqueRecords.push(candidate);
  }

  return { uniqueRecords, duplicatesSkipped };
}
