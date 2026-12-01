import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TABLE_MAP: Record<string, string> = {
  kelas: "kelas",
  kelasAkademik: "kelas_akademik",
  mapel: "mapel",
  siswa: "siswa",
  guru: "guru",
  pengawas: "pengawas",
  jadwalNgawas: "jadwal_ngawas",
  soal: "soal",
  jadwal: "jadwal_ujian",
  jadwalUjian: "jadwal_ujian",
  tokens: "token_ujian",
  tokenUjian: "token_ujian",
  sessions: "sessions",
  hasil: "hasil_ujian",
  hasilUjian: "hasil_ujian",
  konfig: "konfigurasi",
  konfigurasi: "konfigurasi",
};

const ALL_COLLECTION_KEYS = [
  "kelas",
  "kelasAkademik",
  "mapel",
  "siswa",
  "guru",
  "pengawas",
  "jadwalNgawas",
  "soal",
  "jadwal",
  "tokens",
  "sessions",
  "hasil",
  "konfig",
] as const;

const CACHE_TTL_MS: Record<string, number> = {
  kelas: 5000,
  kelas_akademik: 5000,
  mapel: 5000,
  siswa: 5000,
  guru: 5000,
  pengawas: 5000,
  soal: 5000,
  konfigurasi: 5000,
  jadwal_ngawas: 2500,
  jadwal_ujian: 2500,
  token_ujian: 2000,
  sessions: 1500,
  hasil_ujian: 2000,
};

interface CacheEntry {
  rows: Array<{ id: string; payload: any }>;
  expiresAt: number;
}

interface VersionEntry {
  version: string;
  expiresAt: number;
}

const tableCache = new Map<string, CacheEntry>();
const versionCache = new Map<string, VersionEntry>();

function invalidateTableCache(table: string) {
  tableCache.delete(table);
  versionCache.delete(table);
}

function parseKnownVersions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "string") return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  const out: Record<string, string> = {};
  trimmed.split(",").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx > 0) {
      out[pair.slice(0, idx)] = pair.slice(idx + 1);
    }
  });
  return out;
}

function normalizeSupabaseUrl(raw: string): { url: string; error?: string } {
  const cleaned = raw.trim().replace(/^["']|["']$/g, "");
  if (!cleaned) return { url: "" };
  if (cleaned.startsWith("eyJ") || cleaned.startsWith("sb_")) {
    return {
      url: "",
      error: "Nilai SUPABASE_URL berisi API Key, bukan URL Project. Tukar agar SUPABASE_URL diisi https://xxxx.supabase.co.",
    };
  }
  let parsed: URL;
  try {
    parsed = new URL(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
  } catch {
    return { url: "", error: "Format SUPABASE_URL tidak valid. Contoh benar: https://abcdefgh.supabase.co" };
  }

  // Handle dashboard URL like https://supabase.com/dashboard/project/<ref>
  if (parsed.hostname === "supabase.com" || parsed.hostname === "app.supabase.com") {
    const match = parsed.pathname.match(/\/project\/([a-z0-9_-]+)/i);
    if (match?.[1]) {
      return { url: `https://${match[1]}.supabase.co` };
    }
    return {
      url: "",
      error:
        "URL yang dimasukkan adalah halaman dashboard supabase.com, bukan Project URL API. Ambil Project URL (format https://xxxx.supabase.co) dari Project Settings -> Data API.",
    };
  }

  // Strip any accidental extra path like /rest/v1 or /project/default
  return { url: parsed.origin };
}

function detectSupabaseKeyKind(key: string): "service_role" | "anon" | "sb_secret" | "sb_publishable" | "unknown" {
  if (key.startsWith("sb_secret_")) return "sb_secret";
  if (key.startsWith("sb_publishable_")) return "sb_publishable";
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
      const parsed = JSON.parse(payloadJson);
      if (parsed?.role === "service_role") return "service_role";
      if (parsed?.role === "anon") return "anon";
    } catch {
      // ignore decode error
    }
  }
  return "unknown";
}

function getSupabaseConfig(): { client: SupabaseClient | null; configError?: string; host?: string; keyKind?: string } {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const rawKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  )
    .trim()
    .replace(/^["']|["']$/g, "");

  if (!rawUrl || !rawKey || rawUrl.includes("YOUR_PROJECT_ID") || rawKey.includes("YOUR_SUPABASE")) {
    return { client: null };
  }
  if (rawKey.startsWith("http://") || rawKey.startsWith("https://")) {
    return {
      client: null,
      configError: "Nilai SUPABASE_SERVICE_ROLE_KEY berisi URL, bukan secret key.",
    };
  }

  const keyKind = detectSupabaseKeyKind(rawKey);
  if (keyKind === "anon" || keyKind === "sb_publishable") {
    return {
      client: null,
      keyKind,
      configError:
        "Kunci yang dimasukkan adalah anon/publishable key (kunci publik), bukan service_role / secret key. Ambil service_role key dari tab Legacy anon, service_role API keys (atau Secret key sb_secret_...) di Supabase Project Settings -> API Keys.",
    };
  }

  const normalized = normalizeSupabaseUrl(rawUrl);
  if (normalized.error || !normalized.url) {
    return { client: null, keyKind, configError: normalized.error || "SUPABASE_URL tidak valid." };
  }

  const fetchWithTimeout: typeof fetch = async (input, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(input, { ...init, signal: init?.signal ?? controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const client = createClient(normalized.url, rawKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fetchWithTimeout },
  });
  return { client, host: new URL(normalized.url).hostname, keyKind };
}

let cachedClient: SupabaseClient | null = null;
let cachedError: string | undefined;
let cachedHost: string | undefined;
let cachedKeyKind: string | undefined;
let cachedEnvSignature = "";

function getSupabaseState(): { client: SupabaseClient | null; configError?: string; host?: string; keyKind?: string } {
  const sig = `${process.env.SUPABASE_URL || ""}|${process.env.SUPABASE_SERVICE_ROLE_KEY || ""}|${process.env.SUPABASE_ANON_KEY || ""}`;
  if (sig !== cachedEnvSignature) {
    cachedEnvSignature = sig;
    const res = getSupabaseConfig();
    cachedClient = res.client;
    cachedError = res.configError;
    cachedHost = res.host;
    cachedKeyKind = res.keyKind;
  }
  return { client: cachedClient, configError: cachedError, host: cachedHost, keyKind: cachedKeyKind };
}

function supabase(): SupabaseClient | null {
  return getSupabaseState().client;
}

async function getTableVersion(
  client: SupabaseClient,
  table: string,
  forceFresh = false
): Promise<string> {
  const now = Date.now();
  if (!forceFresh) {
    const cached = versionCache.get(table);
    if (cached && cached.expiresAt > now) {
      return cached.version;
    }
  }

  // Ultra-tiny single query: fetches 0 payload JSONB bytes (count + latest updated_at in 1 roundtrip)
  const { data, count, error } = await client
    .from(table)
    .select("updated_at", { count: "exact" })
    .order("updated_at", { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(`${table} version: ${error.message}`);
  }

  const totalCount = count ?? 0;
  const latest = Array.isArray(data) && data[0] ? (data[0] as any).updated_at || "0" : "0";
  const version = `${totalCount}_${latest}`;
  const ttl = CACHE_TTL_MS[table] ?? 2000;
  versionCache.set(table, { version, expiresAt: Date.now() + ttl });
  return version;
}

async function fetchAllRows(
  client: SupabaseClient,
  table: string,
  forceFresh = false
): Promise<Array<{ id: string; payload: any }>> {
  const now = Date.now();
  if (!forceFresh) {
    const cached = tableCache.get(table);
    if (cached && cached.expiresAt > now) {
      return cached.rows;
    }
  }

  const pageSize = 1000;
  let from = 0;
  const allRows: Array<{ id: string; payload: any }> = [];

  while (true) {
    const { data, error } = await client
      .from(table)
      .select("id, payload")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      throw new Error(`${table}: ${error.message}`);
    }

    const batch = (data || []) as Array<{ id: string; payload: any }>;
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  const ttl = CACHE_TTL_MS[table] ?? 2000;
  tableCache.set(table, { rows: allRows, expiresAt: Date.now() + ttl });
  return allRows;
}

function extractItems(rows: Array<{ id: string; payload: any }>): any[] {
  return rows.map((r) => {
    const p = r.payload && typeof r.payload === "object" ? r.payload : {};
    return { id: r.id, ...p };
  });
}

async function upsertInChunks(
  client: SupabaseClient,
  table: string,
  items: Array<{ id: string; payload: any }>
): Promise<void> {
  const MAX_ITEMS = 25;
  const MAX_BYTES = 450_000;
  let batch: Array<{ id: string; payload: any; updated_at: string }> = [];
  let batchBytes = 0;

  const flush = async () => {
    if (batch.length === 0) return;
    const { error } = await client.from(table).upsert(batch, { onConflict: "id" });
    if (error) {
      throw new Error(`${table} upsert: ${error.message}`);
    }
    batch = [];
    batchBytes = 0;
  };

  for (const item of items) {
    const row = {
      id: item.id,
      payload: item.payload,
      updated_at: new Date().toISOString(),
    };
    const rowBytes = JSON.stringify(row).length;
    if (batch.length > 0 && (batch.length >= MAX_ITEMS || batchBytes + rowBytes > MAX_BYTES)) {
      await flush();
    }
    batch.push(row);
    batchBytes += rowBytes;
  }
  await flush();
}

async function deleteIdsInChunks(client: SupabaseClient, table: string, ids: string[]): Promise<void> {
  const cleanIds = ids.filter(Boolean);
  const chunkSize = 200;
  for (let i = 0; i < cleanIds.length; i += chunkSize) {
    const slice = cleanIds.slice(i, i + chunkSize);
    const { error } = await client.from(table).delete().in("id", slice);
    if (error) {
      throw new Error(`${table} delete: ${error.message}`);
    }
  }
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Health probe for Supabase database
  app.get("/api/db/health", async (_req, res) => {
    const { client, configError, host, keyKind } = getSupabaseState();
    if (configError) {
      return res.status(400).json({
        provider: "supabase",
        configured: true,
        ok: false,
        keyKind,
        message: configError,
      });
    }
    if (!client) {
      return res.json({
        provider: "supabase",
        configured: false,
        ok: false,
        message:
          "Tambahkan secret SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di panel Secrets AI Studio, lalu restart/refresh aplikasi.",
      });
    }

    try {
      const probeResult = await Promise.race([
        client.from("konfigurasi").select("id").limit(1),
        new Promise<{ error: { message: string } }>((resolve) =>
          setTimeout(() => resolve({ error: { message: "Timeout menghubungi server Supabase (>6.5s)" } }), 6500)
        ),
      ]);
      const error = probeResult?.error;
      if (error) {
        return res.status(500).json({
          provider: "supabase",
          configured: true,
          ok: false,
          host,
          keyKind,
          message: `Koneksi Supabase gagal (${error.message}). Pastikan Project Supabase tidak berstatus Paused/Restarting di dashboard supabase.com dan skrip SQL tabel sudah dijalankan.`,
        });
      }
      return res.json({
        provider: "supabase",
        configured: true,
        ok: true,
        host,
        keyKind,
      });
    } catch (err: any) {
      return res.status(500).json({
        provider: "supabase",
        configured: true,
        ok: false,
        host,
        message: err?.message || "Gagal menghubungi server Supabase.",
      });
    }
  });

  // Bulk delta bootstrap endpoint (only transfers tables whose version watermark actually changed)
  app.get("/api/db/bootstrap", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }

    const scope = String(req.query.scope || "staff");
    const nisn = String(req.query.nisn || "").trim();
    const forceFresh = String(req.query.fresh || "") === "1";
    const knownVersions = forceFresh ? {} : parseKnownVersions(req.query.v);

    try {
      if (scope === "student") {
        const [jadwalVer, tokenVer, hasilVer] = await Promise.all([
          getTableVersion(client, "jadwal_ujian", forceFresh),
          getTableVersion(client, "token_ujian", forceFresh),
          nisn ? getTableVersion(client, "hasil_ujian", forceFresh) : Promise.resolve("0"),
        ]);

        const [jadwalRows, tokenRows, hasilRows, sessionRes] = await Promise.all([
          knownVersions.jadwal === jadwalVer
            ? Promise.resolve(null)
            : fetchAllRows(client, "jadwal_ujian", forceFresh),
          knownVersions.tokens === tokenVer
            ? Promise.resolve(null)
            : fetchAllRows(client, "token_ujian", forceFresh),
          !nisn || knownVersions.hasil === hasilVer
            ? Promise.resolve(null)
            : client
                .from("hasil_ujian")
                .select("id, payload")
                .or(`id.ilike.h\\_${nisn}\\_%,payload->>siswaNisn.eq.${nisn}`),
          nisn
            ? client.from("sessions").select("id, payload").eq("id", nisn).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (sessionRes && "error" in sessionRes && sessionRes.error) {
          throw new Error(`sessions: ${sessionRes.error.message}`);
        }
        if (hasilRows && "error" in hasilRows && hasilRows.error) {
          throw new Error(`hasil_ujian: ${hasilRows.error.message}`);
        }

        const mySession =
          sessionRes && "data" in sessionRes && sessionRes.data
            ? { id: sessionRes.data.id, ...(sessionRes.data.payload || {}) }
            : null;

        const outData: Record<string, any> = { mySession };
        if (jadwalRows !== null) outData.jadwal = extractItems(jadwalRows);
        if (tokenRows !== null) outData.tokens = extractItems(tokenRows);
        if (hasilRows && "data" in hasilRows) {
          outData.myHasil = extractItems((hasilRows.data || []) as Array<{ id: string; payload: any }>);
        }

        return res.json({
          ok: true,
          serverNow: Date.now(),
          versions: {
            jadwal: jadwalVer,
            tokens: tokenVer,
            hasil: hasilVer,
          },
          data: outData,
        });
      }

      const omitSoal = String(req.query.omitSoal || "") === "1";
      const keysToLoad =
        scope === "portalLogin"
          ? ["guru", "pengawas", "konfig"]
          : scope === "studentLogin" || scope === "studentInit"
          ? ["kelas", "kelasAkademik", "mapel", "siswa", "jadwal", "tokens", "konfig"]
          : scope === "pengawas"
          ? ["kelas", "kelasAkademik", "mapel", "siswa", "pengawas", "jadwalNgawas", "jadwal", "tokens", "sessions", "hasil", "konfig"]
          : scope === "guru"
          ? ["kelas", "kelasAkademik", "mapel", "guru", "pengawas", "jadwalNgawas", "soal", "jadwal", "tokens", "hasil", "konfig"]
          : [...ALL_COLLECTION_KEYS];

      const versionsOut: Record<string, string> = {};
      const entries: Array<readonly [string, any] | null> = [];
      const BATCH_SIZE = 4;
      for (let i = 0; i < keysToLoad.length; i += BATCH_SIZE) {
        const batchKeys = keysToLoad.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batchKeys.map(async (key) => {
            const table = TABLE_MAP[key];
            const ver = await getTableVersion(client, table, forceFresh);
            versionsOut[key] = ver;

            if (omitSoal && key === "soal") {
              return null;
            }

            if (!forceFresh && knownVersions[key] && knownVersions[key] === ver) {
              return null;
            }

            const rows = await fetchAllRows(client, table, forceFresh);
            if (key === "konfig") {
              const docRow = rows.find((r) => r.id === "sekolah") || rows[0];
              return [key, docRow ? docRow.payload : null] as const;
            }
            return [key, extractItems(rows)] as const;
          })
        );
        entries.push(...batchResults);
      }

      const data = Object.fromEntries(entries.filter((e): e is readonly [string, any] => e !== null));
      return res.json({
        ok: true,
        serverNow: Date.now(),
        unchanged: Object.keys(data).length === 0,
        versions: versionsOut,
        data,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal memuat data Supabase." });
    }
  });

  // Get single collection (supports ?mapelId=xxx on soal and ?offset=0&limit=100 byte-safe pagination)
  app.get("/api/db/collection/:key", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const mapelIdFilter = String(req.query.mapelId || "").trim();
      if (table === "soal" && mapelIdFilter) {
        const { data, error } = await client
          .from("soal")
          .select("id, payload")
          .eq("payload->>mapelId", mapelIdFilter);
        if (error) {
          throw new Error(`soal?mapelId: ${error.message}`);
        }
        return res.json({ ok: true, items: extractItems((data || []) as Array<{ id: string; payload: any }>) });
      }

      if (req.query.limit !== undefined || req.query.offset !== undefined) {
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
        const offset = Math.max(0, Number(req.query.offset) || 0);
        const { data, error, count } = await client
          .from(table)
          .select("id, payload", { count: "exact" })
          .order("id", { ascending: true })
          .range(offset, offset + limit - 1);
        if (error) {
          throw new Error(`${table} page: ${error.message}`);
        }
        const rawItems = extractItems((data || []) as Array<{ id: string; payload: any }>);
        const MAX_PAGE_BYTES = 1_800_000;
        const pageItems: any[] = [];
        let pageBytes = 0;
        for (const item of rawItems) {
          const itemBytes = JSON.stringify(item).length;
          if (pageItems.length > 0 && pageBytes + itemBytes > MAX_PAGE_BYTES) {
            break;
          }
          pageItems.push(item);
          pageBytes += itemBytes;
        }
        const nextOffset = offset + pageItems.length;
        const total = count ?? null;
        const hasMore =
          total !== null ? nextOffset < total : rawItems.length === limit || pageItems.length < rawItems.length;
        return res.json({ ok: true, items: pageItems, nextOffset, hasMore, total });
      }

      const rows = await fetchAllRows(client, table);
      if (table === "konfigurasi") {
        const docRow = rows.find((r) => r.id === "sekolah") || rows[0];
        return res.json({ ok: true, data: docRow ? docRow.payload : null });
      }
      return res.json({ ok: true, items: extractItems(rows) });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal membaca koleksi." });
    }
  });

  // Get single document (e.g. sessions/:nisn)
  app.get("/api/db/doc/:key/:id", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const { data, error } = await client
        .from(table)
        .select("id, payload")
        .eq("id", req.params.id)
        .maybeSingle();
      if (error) {
        throw new Error(`${table}/${req.params.id}: ${error.message}`);
      }
      const item = data ? { id: data.id, ...(data.payload || {}) } : null;
      return res.json({ ok: true, item });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal membaca dokumen." });
    }
  });

  // Sync collection changes (supports targeted { upserts, deleteIds } or full { items })
  app.put("/api/db/collection/:key", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }

    try {
      const { upserts, deleteIds, items } = req.body || {};

      if (Array.isArray(upserts) || Array.isArray(deleteIds)) {
        const cleanDeletes = Array.isArray(deleteIds) ? deleteIds.map(String).filter(Boolean) : [];
        const cleanUpserts = Array.isArray(upserts)
          ? upserts
              .filter((item: any) => item && item.id)
              .map((item: any) => ({ id: String(item.id), payload: item }))
          : [];

        if (cleanDeletes.length > 0) {
          await deleteIdsInChunks(client, table, cleanDeletes);
        }
        if (cleanUpserts.length > 0) {
          await upsertInChunks(client, table, cleanUpserts);
        }
        invalidateTableCache(table);
        return res.json({ ok: true });
      }

      if (Array.isArray(items)) {
        const cleanItems = items
          .filter((item: any) => item && item.id)
          .map((item: any) => ({ id: String(item.id), payload: item }));

        const incomingIdSet = new Set(cleanItems.map((i) => i.id));
        const { data: existingRows, error: listErr } = await client.from(table).select("id");
        if (listErr) {
          throw new Error(`${table} list: ${listErr.message}`);
        }
        const idsToDelete = (existingRows || [])
          .map((r: any) => String(r.id))
          .filter((id: string) => !incomingIdSet.has(id));

        if (idsToDelete.length > 0) {
          await deleteIdsInChunks(client, table, idsToDelete);
        }
        if (cleanItems.length > 0) {
          await upsertInChunks(client, table, cleanItems);
        }
        invalidateTableCache(table);
        return res.json({ ok: true });
      }

      return res.status(400).json({ ok: false, error: "Payload sinkronisasi tidak valid." });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal menyimpan koleksi." });
    }
  });

  // Upsert single document (atomic, collision-free for concurrent student sessions & config)
  app.put("/api/db/doc/:key/:id", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const payload = req.body?.item ?? req.body?.data ?? req.body;
      if (!payload || typeof payload !== "object") {
        return res.status(400).json({ ok: false, error: "Payload dokumen kosong." });
      }
      const docId = String(req.params.id);
      const { error } = await client.from(table).upsert(
        {
          id: docId,
          payload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      if (error) {
        throw new Error(`${table}/${docId}: ${error.message}`);
      }
      invalidateTableCache(table);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal menyimpan dokumen." });
    }
  });

  // Batch delete documents
  app.post("/api/db/doc/:key/batch-delete", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean) : [];
      if (ids.length > 0) {
        await deleteIdsInChunks(client, table, ids);
        invalidateTableCache(table);
      }
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal menghapus data." });
    }
  });

  // Delete single document
  app.delete("/api/db/doc/:key/:id", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const docId = String(req.params.id);
      const { error } = await client.from(table).delete().eq("id", docId);
      if (error) {
        throw new Error(`${table}/${docId}: ${error.message}`);
      }
      invalidateTableCache(table);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal menghapus dokumen." });
    }
  });

  // Clear entire collection
  app.delete("/api/db/collection/:key", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }
    const table = TABLE_MAP[req.params.key];
    if (!table) {
      return res.status(400).json({ ok: false, error: `Koleksi tidak dikenal: ${req.params.key}` });
    }
    try {
      const { error } = await client.from(table).delete().neq("id", "__nonexistent_sentinel__");
      if (error) {
        throw new Error(`${table} clear: ${error.message}`);
      }
      invalidateTableCache(table);
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal mengosongkan tabel." });
    }
  });

  // Coordinated atomic token rotation endpoint (deduplicates mapelIds, prevents multi-tab overwrites, preserves 3m grace token)
  app.post("/api/db/tokens/rotate", async (req, res) => {
    const client = supabase();
    if (!client) {
      return res.status(503).json({ ok: false, error: "Supabase belum dikonfigurasi." });
    }

    const generateToken4L2N = (avoid?: string): string => {
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      const numbers = "0123456789";
      for (let attempt = 0; attempt < 10; attempt++) {
        let tok = "";
        for (let i = 0; i < 4; i++) tok += letters.charAt(Math.floor(Math.random() * letters.length));
        for (let i = 0; i < 2; i++) tok += numbers.charAt(Math.floor(Math.random() * numbers.length));
        if (!avoid || tok !== avoid) return tok;
      }
      return "EXAM26";
    };

    try {
      const force = Boolean(req.body?.force);
      const requestedMapelIds: string[] = Array.isArray(req.body?.mapelIds)
        ? req.body.mapelIds.map(String).filter(Boolean)
        : [];
      const requestedSet = new Set(requestedMapelIds);
      const now = Date.now();
      const TTL_MS = 10 * 60 * 1000;
      const GRACE_MS = 3 * 60 * 1000;

      const [jadwalRows, mapelRows, tokenRows] = await Promise.all([
        fetchAllRows(client, "jadwal_ujian", true),
        fetchAllRows(client, "mapel", true),
        fetchAllRows(client, "token_ujian", true),
      ]);

      const jadwals = extractItems(jadwalRows);
      const mapels = extractItems(mapelRows);
      const existingTokens = extractItems(tokenRows);

      const mapelById = new Map<string, any>(mapels.map((m: any) => [String(m.id), m]));
      const existingById = new Map<string, any>(existingTokens.map((t: any) => [String(t.id), t]));

      const activeMapelIds = new Set<string>();
      jadwals.forEach((j: any) => {
        if (j?.mapelId) activeMapelIds.add(String(j.mapelId));
      });
      requestedMapelIds.forEach((id) => activeMapelIds.add(id));

      const nextTokens: any[] = [];
      const changedUpserts: Array<{ id: string; payload: any }> = [];

      for (const mapelId of activeMapelIds) {
        const existing = existingById.get(mapelId);
        const matchMapel = mapelById.get(mapelId);
        const mapelNama = matchMapel?.nama || existing?.mapelNama || "Ujian CBT";

        const isTargetedForce = force && (requestedSet.size === 0 || requestedSet.has(mapelId));
        const isStillFresh =
          existing &&
          existing.token &&
          typeof existing.expiresAt === "number" &&
          existing.expiresAt > now + 5000;

        if (!isTargetedForce && isStillFresh) {
          if (existing.mapelNama !== mapelNama) {
            const updatedName = { ...existing, mapelNama };
            nextTokens.push(updatedName);
            changedUpserts.push({ id: mapelId, payload: updatedName });
          } else {
            nextTokens.push(existing);
          }
          continue;
        }

        const nextTokStr = generateToken4L2N(existing?.token);
        const keepPrevious = existing?.token && existing.token !== nextTokStr;
        const freshTokenObj: Record<string, any> = {
          id: mapelId,
          mapelNama,
          token: nextTokStr,
          createdAt: now,
          expiresAt: now + TTL_MS,
        };
        if (keepPrevious) {
          freshTokenObj.previousToken = existing.token;
          freshTokenObj.previousExpiresAt = now + GRACE_MS;
        }
        nextTokens.push(freshTokenObj);
        changedUpserts.push({ id: mapelId, payload: freshTokenObj });
      }

      const staleIds = existingTokens
        .map((t: any) => String(t.id))
        .filter((id: string) => id && !activeMapelIds.has(id));

      if (staleIds.length > 0) {
        await deleteIdsInChunks(client, "token_ujian", staleIds);
      }
      if (changedUpserts.length > 0) {
        await upsertInChunks(client, "token_ujian", changedUpserts);
      }
      if (staleIds.length > 0 || changedUpserts.length > 0) {
        invalidateTableCache("token_ujian");
      }

      return res.json({
        ok: true,
        serverNow: Date.now(),
        items: nextTokens,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Gagal merotasi token ujian." });
    }
  });

  // Vite middleware in development, static bundle in production
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Server CBT MTs. Al-Ma'sum II Cmc berjalan di port ${port}`);
  });
}

createApp().catch((err) => {
  console.error("Gagal menjalankan server Express:", err);
  process.exit(1);
});
