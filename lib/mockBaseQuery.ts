import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query";
import seed from "../db.json";

// In-browser mock of json-server: seeded from db.json, persisted in localStorage.
// Lets the deployed app (Vercel) work without any external API server.

type Row = { id: string; [key: string]: unknown };
type Db = Record<string, Row[]>;

const STORAGE_KEY = "easyshop-mock-db";

function loadDb(): Db {
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved) as Db;
    } catch {
      /* ignore and fall back to seed */
    }
  }
  return JSON.parse(JSON.stringify(seed)) as Db;
}

function saveDb(db: Db) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* storage full or blocked — keep working in memory */
  }
}

let db: Db | null = null;
const getDb = () => (db ??= loadDb());

const notFound = (msg = "Not found"): { error: FetchBaseQueryError } => ({
  error: { status: 404, data: msg },
});

export const mockBaseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args) => {
  const { url, method = "GET", body } =
    typeof args === "string" ? { url: args, method: "GET", body: undefined } : args;

  const [path, queryString = ""] = url.split("?");
  const [, collection, id] = path.split("/");
  const data = getDb();
  const rows = data[collection];
  if (!rows) return notFound(`Unknown resource: ${collection}`);

  // small delay so loading states still behave like a real API
  await new Promise((r) => setTimeout(r, 150));

  switch (method.toUpperCase()) {
    case "GET": {
      if (id) {
        const row = rows.find((r) => String(r.id) === id);
        return row ? { data: row } : notFound();
      }
      const params = new URLSearchParams(queryString);
      const filtered = rows.filter((r) =>
        [...params.entries()].every(([k, v]) => String(r[k] ?? "") === v)
      );
      return { data: filtered };
    }
    case "POST": {
      const row = { ...(body as Row), id: String((body as Row)?.id ?? Date.now()) };
      rows.push(row);
      saveDb(data);
      return { data: row };
    }
    case "PUT":
    case "PATCH": {
      const idx = rows.findIndex((r) => String(r.id) === id);
      if (idx === -1) return notFound();
      rows[idx] =
        method.toUpperCase() === "PUT"
          ? { ...(body as Row), id: rows[idx].id }
          : { ...rows[idx], ...(body as Row) };
      saveDb(data);
      return { data: rows[idx] };
    }
    case "DELETE": {
      const idx = rows.findIndex((r) => String(r.id) === id);
      if (idx === -1) return notFound();
      rows.splice(idx, 1);
      saveDb(data);
      return { data: {} };
    }
    default:
      return { error: { status: 405, data: `Method ${method} not supported` } };
  }
};
