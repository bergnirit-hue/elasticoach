/**
 * EC-27 / EC-7 — onboarding legal texts and their versions.
 *
 * ⚠️ DRAFT TEXTS. The consent and health-declaration texts below are DRAFTS
 * written for the MVP (decision 2026-11-29: "draft consent now, clearly marked
 * and versioned") and are NOT legal-reviewed. They must be replaced after the
 * lawyer review (EC-5); the health-declaration items must also be reviewed by
 * the coach. The UI shows DRAFT_NOTICE wherever these texts appear.
 *
 * Versioning: the DB stores only the version string a user accepted/signed
 * (public.consents / public.health_declarations, migration 0014). Changing any
 * text here MUST bump the matching version constant — every user is then routed
 * back through the wizard to accept/sign the new version. Never edit a text
 * without bumping its version, or old records would point at words the user
 * never saw.
 */

/** Whether these texts are still drafts (flip to false only with the lawyer-approved text). */
export const TEXTS_ARE_DRAFT = true;

export const DRAFT_NOTICE = "נוסח טיוטה — יעודכן לאחר ייעוץ משפטי";

// ---------------------------------------------------------------------------
// Health-data consent (EC-7)
// ---------------------------------------------------------------------------

export const HEALTH_CONSENT_TYPE = "health_data" as const;
export const HEALTH_CONSENT_VERSION = "health-data-draft-2026-11-29";

export const HEALTH_CONSENT_TITLE = "הסכמה לאיסוף מידע בריאותי";

/** Paragraphs, shown in order. Plain, short, gender-inclusive Hebrew. */
export const HEALTH_CONSENT_BODY: readonly string[] = [
  "כדי ללוות אותך, האפליקציה שומרת מידע שנחשב לפי החוק מידע בעל רגישות מיוחדת: משקל ומדידות, תמונות התקדמות, יומן אכילה ושתייה, אימונים, והצהרת הבריאות שלך.",
  "המידע משמש רק למעקב שלך ולליווי על ידי מאמן/ת. מאמן/ת יכול/ה לראות את המידע רק אחרי שאישרת את הליווי, ותמונות ה״לפני״ נשמרות פרטיות ונראות רק לך.",
  "המסירה של המידע היא מרצונך. אפשר לבקש לעיין במידע, לקבל עותק שלו או למחוק אותו, ואפשר לחזור בך מההסכמה בכל עת.",
  "האפליקציה והמאמן/ת אינם תחליף לייעוץ רפואי או לייעוץ תזונתי מקצועי.",
];

export const HEALTH_CONSENT_CHECKBOX =
  "קראתי ואני מסכים/ה לאיסוף ולשמירה של המידע הבריאותי שלי לצורך המעקב והליווי.";

// ---------------------------------------------------------------------------
// Health declaration
// ---------------------------------------------------------------------------

export const HEALTH_DECLARATION_VERSION = "health-declaration-draft-2026-11-29";

export const HEALTH_DECLARATION_TITLE = "הצהרת בריאות";

export const HEALTH_DECLARATION_INTRO =
  "כמה שאלות קצרות לפני שמתחילים. התשובות נשמרות אצלך, ומאמן/ת שאישרת יוכל/תוכל לראות אותן.";

/**
 * Yes/no items. DRAFT — the list must be reviewed by the coach and the lawyer.
 * `key` is stored in health_declarations.answers; never reuse a key for a
 * different question (bump the version and use a new key instead).
 */
export const HEALTH_DECLARATION_ITEMS: readonly { key: string; text: string }[] = [
  {
    key: "heart_or_bp",
    text: "רופא/ה אמר/ה לי שיש לי בעיה בלב או בלחץ הדם.",
  },
  {
    key: "chest_pain_dizziness",
    text: "יש לי כאבים בחזה, סחרחורות או עילפון בזמן מאמץ.",
  },
  {
    key: "chronic_condition",
    text: "יש לי מחלה כרונית (למשל סוכרת) או מצב רפואי שמטופל כרגע.",
  },
  {
    key: "regular_medication",
    text: "אני נוטל/ת תרופות באופן קבוע.",
  },
  {
    key: "pregnancy",
    text: "אני בהיריון, או שילדתי בשנה האחרונה.",
  },
  {
    key: "injury_limitation",
    text: "יש לי פציעה או בעיה בגב או במפרקים שמגבילה פעילות.",
  },
  {
    key: "eating_difficulty",
    text: "אובחנתי בעבר בהפרעת אכילה, או שאני מתמודד/ת כרגע עם קושי סביב אכילה.",
  },
];

/** Shown always: the app gives no medical advice. */
export const HEALTH_DECLARATION_DOCTOR_NOTE =
  "לפני שמתחילים תוכנית תזונה או אימונים מומלץ להתייעץ עם רופא/ה, ובמיוחד אם סימנת ״כן״ באחת השאלות.";

/** Shown when at least one answer is "yes". Not advice — a referral. */
export const HEALTH_DECLARATION_YES_NOTE =
  "סימנת ״כן״ באחת השאלות. מומלץ להתייעץ עם רופא/ה לפני שמתחילים, ולעדכן את המאמן/ת.";

export const HEALTH_DECLARATION_STATEMENT =
  "אני מצהיר/ה שהתשובות נכונות, ושאעדכן את המאמן/ת אם משהו ישתנה. ידוע לי שהאפליקציה אינה ייעוץ רפואי.";

export const HEALTH_DECLARATION_SIGNATURE_LABEL = "חתימה: שם מלא";
