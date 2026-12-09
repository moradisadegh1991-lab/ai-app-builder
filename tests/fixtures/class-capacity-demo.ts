export const CLASS_SCHEMA = `
CREATE TABLE classes (
  id integer PRIMARY KEY,
  title text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  enrolled integer NOT NULL DEFAULT 0 CHECK (enrolled BETWEEN 0 AND capacity)
);
CREATE TABLE registrations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id integer NOT NULL REFERENCES classes(id),
  name text NOT NULL,
  contact text NOT NULL,
  UNIQUE (class_id, contact)
);
INSERT INTO classes (id, title, capacity) VALUES (1, 'کارگاه طراحی وب', 1);
`;

// One statement atomically claims capacity and inserts the registration.
// PostgreSQL rechecks the UPDATE predicate under concurrent writers.
export const CLASS_BACKEND = `
type ClaimSeat = (id: number, name: string, contact: string) => Promise<readonly { id: string }[]>;
export function createEnrollment(claimSeat: ClaimSeat) {
  return async function enroll(id: number, name: string, contact: string) {
    name = typeof name === "string" ? name.trim() : "";
    contact = typeof contact === "string" ? contact.trim() : "";
    if (!Number.isSafeInteger(id) || id < 1 || !name || name.length > 120 || !/^09[0-9]{9}$/.test(contact)) {
      return { status: 400, body: { code: "INVALID_DETAILS" } } as const;
    }
    try {
      const rows = await claimSeat(id, name, contact);
      return rows[0]
        ? { status: 201, body: { code: "ENROLLED", id: rows[0].id } } as const
        : { status: 409, body: { code: "CLASS_FULL" } } as const;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
        return { status: 409, body: { code: "ALREADY_ENROLLED" } } as const;
      }
      throw error;
    }
  };
}
`;
export const CLASS_API = `
import { createApi } from "./base";
import { sql } from "./db";
import { createEnrollment } from "./enrollment";
export const app = createApi();
const enroll = createEnrollment(async (id, name, contact) =>
  sql<{ id: string }[]>\`WITH seat AS (
    UPDATE classes SET enrolled = enrolled + 1 WHERE id = \${id} AND enrolled < capacity RETURNING id
  )
  INSERT INTO registrations (class_id, name, contact) SELECT id, \${name}, \${contact} FROM seat RETURNING id::text\`);
app.get("/classes", async (c) => c.json(await sql\`SELECT id, title, capacity - enrolled AS remaining FROM classes ORDER BY id\`));
app.post("/classes/:id/enroll", async (c) => {
  const request = await c.req.json().catch(() => null);
  const result = await enroll(Number(c.req.param("id")), request?.name, request?.contact);
  return c.json(result.body, result.status);
});
`;
export const CLASS_UI = `
import { useState } from "react";
import { API_AVAILABLE, apiFetch } from "./lib/api";
export default function App() {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [result, setResult] = useState("");
  const [saving, setSaving] = useState(false);
  return <main dir="rtl" style={{ maxWidth: 560, margin: "40px auto", padding: 24 }}>
    <p>کلاس نمونهٔ ایده‌اپ</p>
    <h1>کارگاه طراحی وب</h1>
    <p>یک جای آزمایشی برای تمرین ثبت‌نام</p>
    {!API_AVAILABLE && <p>پیش‌نمایش ظاهری است؛ ثبت‌نام در این نما فعال نیست.</p>}
    <form onSubmit={async (event) => {
      event.preventDefault(); setSaving(true);
      try {
        const response = await apiFetch<{ id: string }>("/api/classes/1/enroll", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, contact }),
        });
        setResult("ثبت‌نام شد. شمارهٔ پیگیری: " + response.id);
      } catch {
        setResult("ثبت‌نام انجام نشد. ممکن است ظرفیت تکمیل شده باشد.");
      } finally { setSaving(false); }
    }}>
      <label>نام <input required value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label> شمارهٔ تماس آزمایشی <input required inputMode="tel" pattern="09[0-9]{9}" value={contact} onChange={(e) => setContact(e.target.value)} /></label>
      <button disabled={saving || !API_AVAILABLE} type="submit">ثبت‌نام</button>
    </form>
    <p role="status">{result}</p>
  </main>;
}
`;
