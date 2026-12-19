import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

// Runs the real Apps Script (Code.gs) in a sandbox with stubbed Google services.
const source = readFileSync(
  fileURLToPath(new URL("../integrations/leads-sheet/Code.gs", import.meta.url)),
  "utf8",
);

type Row = unknown[];

function load() {
  const rows: Row[] = [];
  const sheet = {
    getLastRow: () => rows.length,
    appendRow: (row: Row) => rows.push(row),
    setFrozenRows: () => {},
  };
  const ctx = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: () => sheet,
        insertSheet: () => sheet,
      }),
    },
    LockService: {
      getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }),
    },
    console: { error: () => {} },
  });
  vm.runInContext(source, ctx);
  const post = (body: unknown) => {
    const out = ctx.doPost({ postData: { contents: JSON.stringify(body) } }) as { text: string };
    return JSON.parse(out.text) as { ok: boolean; error?: string };
  };
  return { ctx, rows, post };
}

describe("leads Apps Script", () => {
  let app: ReturnType<typeof load>;
  beforeEach(() => {
    app = load();
  });

  it("appends header then a lead row", () => {
    const res = app.post({ name: " דנה ", contact: "050-123-4567", message: "היי", source: "home" });
    expect(res).toEqual({ ok: true });
    expect(app.rows[0]).toEqual(["timestamp", "name", "contact", "message", "source"]);
    const [ts, ...rest] = app.rows[1];
    expect(Object.prototype.toString.call(ts)).toBe("[object Date]");
    expect(rest).toEqual(["דנה", "050-123-4567", "היי", "home"]);
  });

  it("accepts an email and defaults source", () => {
    expect(app.post({ name: "A", contact: "a@b.co" })).toEqual({ ok: true });
    expect(app.rows[1].slice(1)).toEqual(["A", "a@b.co", "", "website"]);
  });

  it.each([
    [{ contact: "a@b.co" }, "name_required"],
    [{ name: "A" }, "contact_required"],
    [{ name: "A", contact: "hello" }, "contact_invalid"],
    [{ name: "A", contact: "12345" }, "contact_invalid"],
    [{ name: "x".repeat(101), contact: "a@b.co" }, "name_too_long"],
    [{ name: "A", contact: "a@b.co", message: "x".repeat(2001) }, "message_too_long"],
  ])("rejects %j with %s and writes nothing", (body, error) => {
    expect(app.post(body)).toEqual({ ok: false, error });
    expect(app.rows).toHaveLength(0);
  });

  it("silently drops honeypot submissions", () => {
    expect(app.post({ name: "Bot", contact: "a@b.co", website: "spam" })).toEqual({ ok: true });
    expect(app.rows).toHaveLength(0);
  });

  it("stores formula-like values as text", () => {
    app.post({ name: "=HYPERLINK(\"x\")", contact: "+972501234567" });
    expect(app.rows[1].slice(1, 3)).toEqual(["'=HYPERLINK(\"x\")", "'+972501234567"]);
  });

  it("accepts form-encoded fields when body is not JSON", () => {
    const out = app.ctx.doPost({ parameter: { name: "A", contact: "a@b.co" } }) as { text: string };
    expect(JSON.parse(out.text)).toEqual({ ok: true });
  });
});
