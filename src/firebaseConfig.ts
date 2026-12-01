import type {
  Kelas,
  KelasAkademik,
  Mapel,
  Siswa,
  Guru,
  Pengawas,
  JadwalNgawas,
  Soal,
  JadwalUjian,
  TokenUjian,
  SesiSiswa,
  HasilUjian,
  KonfigurasiSekolah,
} from "./types";

// Safe payload cleaner: recurses and removes any undefined fields
export function cleanPayload<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanPayload(item)) as any;
  }
  if (typeof obj === "object" && !(obj instanceof Date)) {
    const cleaned: any = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v !== undefined) {
        cleaned[k] = cleanPayload(v);
      }
    }
    return cleaned;
  }
  return obj;
}

export const isFirebaseConfigured = false;

/**
 * Strict student identity matcher:
 * - If BOTH records carry non-empty NISN, match ONLY when NISNs are equal (never collide same-name students!).
 * - Fall back to nama (+ kelas when both exist) ONLY when at least one side has empty NISN.
 */
export function isSameStudentIdentity(
  a: { nisn?: string | null; nama?: string | null; kelas?: string | null },
  b: { nisn?: string | null; nama?: string | null; kelas?: string | null }
): boolean {
  const nisnA = (a.nisn || "").trim();
  const nisnB = (b.nisn || "").trim();
  if (nisnA && nisnB) {
    return nisnA === nisnB;
  }
  const namaA = (a.nama || "").trim().toLowerCase();
  const namaB = (b.nama || "").trim().toLowerCase();
  if (!namaA || !namaB || namaA !== namaB) return false;
  const kelasA = (a.kelas || "").trim().toLowerCase();
  const kelasB = (b.kelas || "").trim().toLowerCase();
  if (kelasA && kelasB) return kelasA === kelasB;
  return true;
}

// ------------------------------------------------------------------------
// REACTIVE IN-MEMORY + PERSISTENT CACHE & SUBSCRIBERS
// ------------------------------------------------------------------------

type Subscriber = () => void;
const subscribers = new Set<Subscriber>();
const memoryCache = new Map<string, any>();

export function notifySync() {
  subscribers.forEach((cb) => cb());
}

export function subscribeToDB(cb: Subscriber) {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

const DEFAULT_KELAS: Kelas[] = [
  { id: "k1", nama: "Ruang CBT 01", jurusan: "UMUM" },
  { id: "k2", nama: "Ruang CBT 02", jurusan: "UMUM" },
  { id: "k3", nama: "Ruang LAB-1", jurusan: "LAB" },
  { id: "k4", nama: "Ruang LAB-2", jurusan: "LAB" },
];

const DEFAULT_KELAS_AKADEMIK: KelasAkademik[] = [
  { id: "ka_vii_1", nama: "Kelas VII-1" },
  { id: "ka_vii_2", nama: "Kelas VII-2" },
  { id: "ka_vii_3", nama: "Kelas VII-3" },
  { id: "ka_viii_1", nama: "Kelas VIII-1" },
  { id: "ka_viii_2", nama: "Kelas VIII-2" },
  { id: "ka_viii_3", nama: "Kelas VIII-3" },
  { id: "ka_ix_1", nama: "Kelas IX-1" },
  { id: "ka_ix_2", nama: "Kelas IX-2" },
  { id: "ka_ix_3", nama: "Kelas IX-3" },
  { id: "ka_vii", nama: "Kelas VII" },
  { id: "ka_viii", nama: "Kelas VIII" },
  { id: "ka_ix", nama: "Kelas IX" },
];

const DEFAULT_MAPEL: Mapel[] = [
  { id: "m1", nama: "Matematika", kode: "MAT-MTs" },
  { id: "m2", nama: "Bahasa Inggris", kode: "ING-MTs" },
  { id: "m3", nama: "Ilmu Pengetahuan Alam (IPA)", kode: "IPA-MTs" },
  { id: "m4", nama: "Ilmu Pengetahuan Sosial (IPS)", kode: "IPS-MTs" },
];

const DEFAULT_GURU: Guru[] = [
  { id: "g1", nama: "H. Ahmad Fauzi, S.Pd.", nip: "19840112 201001 1 002", username: "guru1", password: "Password123", mapelIds: ["m1", "m3"] },
  { id: "g2", nama: "Dra. Siti Masithoh", nip: "19720815 199803 2 001", username: "guru2", password: "Password123", mapelIds: ["m2", "m4"] },
];

const DEFAULT_PENGAWAS: Pengawas[] = [
  { id: "p1", nama: "Drs. H. Mulyadi, M.Pd.", nip: "19760514 200212 1 003", username: "pengawas1", password: "Password123" },
  { id: "p2", nama: "Siti Rahmawati, S.Sos.", nip: "19831120 201101 2 004", username: "pengawas2", password: "Password123" },
];

const DEFAULT_JADWAL_NGAWAS: JadwalNgawas[] = [
  { id: "jn1", pengawasId: "p1", mapelId: "m1", ruangId: "k1", sesi: "Sesi I (07:30 - 09:30)", tanggal: "2026-06-08" },
  { id: "jn2", pengawasId: "p2", mapelId: "m2", ruangId: "k2", sesi: "Sesi I (07:30 - 09:30)", tanggal: "2026-06-08" },
];

const DEFAULT_SISWA: Siswa[] = [
  { id: "s1", nama: "Ahmad Dani", nisn: "0095432101", username: "siswa1", password: "Password123", kelasId: "k1", kelas: "Kelas IX-1", noPeserta: "26-04-01-0001" },
  { id: "s2", nama: "Budi Santoso", nisn: "0095432102", username: "siswa2", password: "Password123", kelasId: "k1", kelas: "Kelas IX-1", noPeserta: "26-04-01-0002" },
  { id: "s3", nama: "Citra Kirana", nisn: "0095432103", username: "siswa3", password: "Password123", kelasId: "k2", kelas: "Kelas IX-2", noPeserta: "26-04-02-0001" },
  { id: "s4", nama: "Dewi Lestari", nisn: "0115432104", username: "siswa4", password: "Password123", kelasId: "k3", kelas: "Kelas VII-1", noPeserta: "26-04-03-0001" },
  { id: "s5", nama: "Farhan Malik", nisn: "0105432105", username: "siswa5", password: "Password123", kelasId: "k4", kelas: "Kelas VIII-1", noPeserta: "26-04-04-0001" },
];

const DEFAULT_SOAL: Soal[] = [
  {
    id: "q1_1",
    mapelId: "m1",
    teks: "Hasil dari (-12) + 25 - (-8) adalah...",
    opsi: {
      A: "21",
      B: "5",
      C: "-29",
      D: "15",
      E: "25",
    },
    kunci: "A",
  },
  {
    id: "q1_2",
    mapelId: "m1",
    teks: "Jika 3x - 5 = 16, maka nilai dari x + 4 adalah...",
    opsi: {
      A: "7",
      B: "11",
      C: "9",
      D: "12",
      E: "10",
    },
    kunci: "B",
  },
  {
    id: "q1_3",
    mapelId: "m1",
    teks: "Sebuah segitiga siku-siku memiliki panjang sisi siku-siku 6 cm dan 8 cm. Panjang sisi miring (hipotenusa) segitiga tersebut adalah...",
    opsi: {
      A: "10 cm",
      B: "12 cm",
      C: "14 cm",
      D: "9 cm",
      E: "11 cm",
    },
    kunci: "A",
  },
  {
    id: "q1_4",
    mapelId: "m1",
    teks: "Keliling sebuah persegi panjang yang memiliki panjang 15 cm dan lebar 8 cm adalah...",
    opsi: {
      A: "46 cm",
      B: "23 cm",
      C: "120 cm",
      D: "38 cm",
      E: "60 cm",
    },
    kunci: "A",
  },
  {
    id: "q1_5",
    mapelId: "m1",
    teks: "Berapakah rata-rata (mean) dari data nilai ulangan berikut: 70, 75, 80, 85, 90?",
    opsi: {
      A: "75",
      B: "80",
      C: "82",
      D: "85",
      E: "78",
    },
    kunci: "B",
  },
  {
    id: "q2_1",
    mapelId: "m2",
    teks: "Choose the correct sentence to complete the dialogue:\nJohn: 'Would you like some tea?'\nMary: '________. I just drank water.'",
    opsi: {
      A: "Yes, please",
      B: "No, thank you",
      C: "I'd love to",
      D: "Sure, sounds great",
      E: "Of course",
    },
    kunci: "B",
  },
  {
    id: "q2_2",
    mapelId: "m2",
    teks: "Identify the passive form of: 'The teacher explains the lesson.'",
    opsi: {
      A: "The lesson is explained by the teacher.",
      B: "The lesson is explaining by the teacher.",
      C: "The lesson was explained by the teacher.",
      D: "The lesson has been explained by the teacher.",
      E: "The teacher is explaining the lesson.",
    },
    kunci: "A",
  },
];

const DEFAULT_JADWAL: JadwalUjian[] = [
  {
    id: "j1",
    mapelId: "m1",
    kelasIds: ["Kelas IX-1", "Kelas IX-2"],
    tanggal: new Date().toISOString().split("T")[0],
    jamMulai: "00:00",
    jamSelesai: "23:59",
    acakSoal: true,
    durasiMenit: 90,
  },
  {
    id: "j2",
    mapelId: "m2",
    kelasIds: ["Kelas VII-1", "Kelas VIII-1"],
    tanggal: new Date().toISOString().split("T")[0],
    jamMulai: "00:00",
    jamSelesai: "23:59",
    acakSoal: false,
    durasiMenit: 90,
  },
];

const DEFAULT_KONFIGURASI: KonfigurasiSekolah = {
  namaSekolah: "MTs. AL-MA'SUM II CIMUNCANG",
  alamatSekolah: "Cimuncang, Malausma, Majalengka, Jawa Barat",
  kodeRegistrasi: "MTS-ALMASUM2-CMC-2026",
  logoKiriUrl: "/assets/aistudio/MTS_AL-MA_SUM_II_7c7dea1b.png",
  logoKananUrl: "/assets/aistudio/MTS_AL-MA_SUM_II_7c7dea1b.png",
  bgUrl: "",
  ttdKepsekUrl: "",
  stempelSekolahUrl: "",
  namaKepsek: "Kepala MTs. Al-Ma'sum II Cimuncang",
  nipKepsek: "-",
  zonaWaktu: "WIB",
  batasPelanggaran: 3,
};

function persistLocalStorageSafe(key: string, serialized: string) {
  try {
    localStorage.setItem(`exambro_${key}`, serialized);
  } catch {
    console.warn(`LocalStorage cache penuh untuk '${key}', tetap memakai memori aktif.`);
  }
}

const storage = {
  has: (key: string): boolean => {
    if (memoryCache.has(key)) return true;
    try {
      return localStorage.getItem(`exambro_${key}`) !== null;
    } catch {
      return false;
    }
  },
  get: <T>(key: string, defaultValue: T): T => {
    if (memoryCache.has(key)) {
      return memoryCache.get(key) as T;
    }
    try {
      const data = localStorage.getItem(`exambro_${key}`);
      if (data !== null) {
        const parsed = JSON.parse(data) as T;
        memoryCache.set(key, parsed);
        return parsed;
      }
      return defaultValue;
    } catch {
      return defaultValue;
    }
  },
  set: <T>(key: string, val: T, shouldNotify = true): T => {
    memoryCache.set(key, val);
    try {
      persistLocalStorageSafe(key, JSON.stringify(val));
    } catch (e) {
      console.error(e);
    }
    if (shouldNotify) notifySync();
    return val;
  },
};

// ------------------------------------------------------------------------
// PURE SUPABASE SYNC STATUS & EGRESS METRICS
// ------------------------------------------------------------------------
export type BackendProvider = "supabase" | "unconfigured";
export type ProviderPreference = "supabase";
export type SyncMode = "portal-login" | "student-login" | "student" | "guru" | "pengawas" | "staff";

export function getPreferredProvider(): ProviderPreference {
  return "supabase";
}

export interface SyncStatus {
  pendingCount: number;
  lastSavedAt: number | null;
  lastError: string | null;
  cloudReady: boolean;
  quotaExceeded: boolean;
  provider?: BackendProvider;
}

const egressStats = {
  bytesReceived: 0,
  syncRequests: 0,
  unchangedHits: 0,
  writesDeduplicated: 0,
};

export function getEgressStats() {
  return {
    ...egressStats,
    kilobytesReceived: Math.round((egressStats.bytesReceived / 1024) * 10) / 10,
    syncMode,
  };
}

let activeProvider: BackendProvider = "unconfigured";
let activeSupabaseHost = "";
let supabaseErrorReason: string | null = null;
let syncMode: SyncMode = "portal-login";
let activeStudentNisn = "";
let serverClockOffsetMs = 0;

function updateServerClockOffset(serverNow?: number) {
  if (typeof serverNow === "number" && Number.isFinite(serverNow) && serverNow > 0) {
    serverClockOffsetMs = serverNow - Date.now();
  }
}

export function getServerNowMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function getActiveSupabaseHost(): string {
  return activeSupabaseHost;
}

let currentSyncStatus: SyncStatus = {
  pendingCount: 0,
  lastSavedAt: null,
  lastError: null,
  cloudReady: false,
  quotaExceeded: false,
  provider: "unconfigured",
};

type SyncStatusSubscriber = (status: SyncStatus) => void;
const syncStatusSubscribers = new Set<SyncStatusSubscriber>();

function notifySyncStatus() {
  syncStatusSubscribers.forEach((cb) => cb(currentSyncStatus));
}

function beginPendingWrite() {
  currentSyncStatus = {
    ...currentSyncStatus,
    pendingCount: currentSyncStatus.pendingCount + 1,
    lastError: null,
  };
  notifySyncStatus();
}

function endPendingWrite(opts: { error?: string | null; saved?: boolean } = {}) {
  currentSyncStatus = {
    ...currentSyncStatus,
    pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
    lastSavedAt: opts.saved ? Date.now() : currentSyncStatus.lastSavedAt,
    lastError: opts.error !== undefined ? opts.error : currentSyncStatus.lastError,
    quotaExceeded: false,
  };
  notifySyncStatus();
}

export function getBackendProvider(): BackendProvider {
  return activeProvider;
}

export function getSyncStatus(): SyncStatus {
  return currentSyncStatus;
}

export function subscribeToSyncStatus(cb: SyncStatusSubscriber) {
  syncStatusSubscribers.add(cb);
  return () => {
    syncStatusSubscribers.delete(cb);
  };
}

export function clearSyncError() {
  currentSyncStatus = { ...currentSyncStatus, lastError: null, quotaExceeded: false };
  notifySyncStatus();
}

const recentlyDeletedDocIds = new Set<string>();
const inFlightWriteTimestamps = new Map<string, number>();

function markDocWriteInFlight(path: string, id: string) {
  inFlightWriteTimestamps.set(`${path}::${id}`, Date.now());
}

function clearDocWriteInFlight(path: string, id: string) {
  const key = `${path}::${id}`;
  setTimeout(() => {
    const ts = inFlightWriteTimestamps.get(key);
    if (ts && Date.now() - ts >= 550) {
      inFlightWriteTimestamps.delete(key);
    }
  }, 600);
}

function isDocWriteProtected(path: string, id: string): boolean {
  const ts = inFlightWriteTimestamps.get(`${path}::${id}`);
  if (!ts) return false;
  if (Date.now() - ts > 18000) {
    inFlightWriteTimestamps.delete(`${path}::${id}`);
    return false;
  }
  return true;
}

export function markDocAsDeleted(id: string) {
  if (!id) return;
  recentlyDeletedDocIds.add(id);
  setTimeout(() => {
    recentlyDeletedDocIds.delete(id);
  }, 30000);
}

function stableStringify(val: any): string {
  if (val === null || val === undefined) return "null";
  if (typeof val !== "object") return JSON.stringify(val);
  if (Array.isArray(val)) return "[" + val.map(stableStringify).join(",") + "]";
  const keys = Object.keys(val).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(val[k])).join(",") + "}";
}

// Per-collection sequential queue so rapid consecutive mutations never overtake each other
const collectionWriteQueues = new Map<string, Promise<any>>();

function enqueueCollectionWrite<T>(storageKey: string, task: () => Promise<T>): Promise<T> {
  const prev = collectionWriteQueues.get(storageKey) || Promise.resolve();
  const next = prev.then(task, task);
  collectionWriteQueues.set(
    storageKey,
    next.catch(() => {})
  );
  return next;
}

function mergeIncomingCollection(storageKey: string, remoteItems: any[]): boolean {
  const localCurrent = storage.has(storageKey) ? storage.get<any[]>(storageKey, []) : [];
  const localMap = new Map(
    (Array.isArray(localCurrent) ? localCurrent : [])
      .filter((i: any) => i && i.id)
      .map((i: any) => [i.id, i])
  );

  const merged: any[] = [];
  const seenIds = new Set<string>();

  for (const remoteItem of remoteItems || []) {
    if (!remoteItem || !remoteItem.id) continue;
    if (recentlyDeletedDocIds.has(remoteItem.id)) continue;
    seenIds.add(remoteItem.id);
    if (isDocWriteProtected(storageKey, remoteItem.id) && localMap.has(remoteItem.id)) {
      merged.push(localMap.get(remoteItem.id));
    } else {
      merged.push(remoteItem);
    }
  }

  localMap.forEach((item, id) => {
    if (!seenIds.has(id) && !recentlyDeletedDocIds.has(id) && isDocWriteProtected(storageKey, id)) {
      merged.push(item);
    }
  });

  const prevSerialized = storage.has(storageKey) ? stableStringify(localCurrent) : null;
  const nextSerialized = stableStringify(merged);
  if (prevSerialized !== nextSerialized) {
    storage.set(storageKey, merged, false);
    return true;
  }
  return false;
}

function mergeScopedStudentItems(storageKey: string, remoteItems: any[], matchFn: (item: any) => boolean): boolean {
  const current = storage.has(storageKey) ? storage.get<any[]>(storageKey, []) : [];
  const currentList = Array.isArray(current) ? current : [];
  const localMap = new Map(currentList.filter((i: any) => i && i.id).map((i: any) => [i.id, i]));

  const remoteMap = new Map<string, any>();
  for (const r of remoteItems || []) {
    if (!r || !r.id) continue;
    if (recentlyDeletedDocIds.has(r.id)) continue;
    if (isDocWriteProtected(storageKey, r.id) && localMap.has(r.id)) {
      remoteMap.set(r.id, localMap.get(r.id));
    } else {
      remoteMap.set(r.id, r);
    }
  }

  const keptOther = currentList.filter((item: any) => {
    if (!item || !item.id) return false;
    if (recentlyDeletedDocIds.has(item.id)) return false;
    if (remoteMap.has(item.id)) return false;
    if (matchFn(item)) {
      return isDocWriteProtected(storageKey, item.id);
    }
    return true;
  });

  const next = [...keptOther, ...Array.from(remoteMap.values())];
  if (stableStringify(currentList) !== stableStringify(next)) {
    storage.set(storageKey, next, false);
    return true;
  }
  return false;
}

// Safe in-memory + localStorage session cache update (used for instant answer persistence before cloud sync)
export function updateLocalSessionCache(session: SesiSiswa) {
  if (!session || !session.id) return;
  const cleaned = cleanPayload(session);
  markDocWriteInFlight("sessions", cleaned.id);
  const current = storage.get<SesiSiswa[]>("sessions", []);
  const next = [...current.filter((s) => s.id !== cleaned.id), cleaned];
  storage.set("sessions", next, true);
}

const ALL_SYNC_KEYS = [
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

function getRequiredKeysForMode(mode: SyncMode): string[] {
  switch (mode) {
    case "portal-login":
      return ["guru", "pengawas", "konfig"];
    case "student-login":
      return ["kelas", "kelasAkademik", "mapel", "siswa", "jadwal", "tokens", "konfig"];
    case "student":
      return ["jadwal", "tokens", "sessions", "hasil"];
    case "guru":
      return ["kelas", "kelasAkademik", "mapel", "guru", "pengawas", "jadwalNgawas", "soal", "jadwal", "tokens", "hasil", "konfig"];
    case "pengawas":
      return ["kelas", "kelasAkademik", "mapel", "siswa", "pengawas", "jadwalNgawas", "jadwal", "tokens", "sessions", "hasil", "konfig"];
    case "staff":
    default:
      return [...ALL_SYNC_KEYS];
  }
}

// ------------------------------------------------------------------------
// SUPABASE SERVER PROXY TRANSPORT (/api/db/*) WITH DELTA VERSIONING
// ------------------------------------------------------------------------

const VERSIONS_CACHE_KEY = "exambro_table_versions";
let clientTableVersions: Record<string, string> = (() => {
  try {
    const raw = localStorage.getItem(VERSIONS_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
})();

function saveClientVersions() {
  try {
    localStorage.setItem(VERSIONS_CACHE_KEY, JSON.stringify(clientTableVersions));
  } catch {
    // ignore storage quota
  }
}

function buildVersionQueryParam(keys: string[]): string {
  const parts: string[] = [];
  for (const k of keys) {
    if (clientTableVersions[k] && storage.has(k)) {
      parts.push(`${k}=${clientTableVersions[k]}`);
    }
  }
  return parts.length > 0 ? `&v=${encodeURIComponent(parts.join(","))}` : "";
}

async function apiRequest<T = any>(
  url: string,
  options?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 18000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { timeoutMs: _ignored, ...fetchOpts } = options || {};
    const res = await fetch(url, {
      ...fetchOpts,
      headers: {
        "Content-Type": "application/json",
        ...(fetchOpts?.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    egressStats.syncRequests++;
    egressStats.bytesReceived += text.length;
    const json = text ? JSON.parse(text) : {};
    if (!res.ok || json?.ok === false) {
      throw new Error(json?.error || json?.message || `HTTP ${res.status}`);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

let pollInProgress = false;

async function fetchSupabaseBootstrap(initial = false, bypassServerCache = false) {
  if (activeProvider !== "supabase") return;
  if (pollInProgress && !bypassServerCache) return;
  if (!initial && !bypassServerCache && typeof document !== "undefined" && document.visibilityState === "hidden") {
    return;
  }

  pollInProgress = true;
  const freshParam = bypassServerCache ? "&fresh=1" : "";
  try {
    if (syncMode === "student" && activeStudentNisn) {
      const verParam = bypassServerCache ? "" : buildVersionQueryParam(["jadwal", "tokens", "hasil"]);
      const res = await apiRequest<{
        ok: boolean;
        serverNow?: number;
        versions?: Record<string, string>;
        data: { jadwal?: any[]; tokens?: any[]; mySession: any | null; myHasil?: any[] };
      }>(`/api/db/bootstrap?scope=student&nisn=${encodeURIComponent(activeStudentNisn)}${verParam}${freshParam}`);
      updateServerClockOffset(res.serverNow);
      let changed = false;
      if (Array.isArray(res.data?.jadwal)) {
        if (mergeIncomingCollection("jadwal", res.data.jadwal)) changed = true;
      }
      if (Array.isArray(res.data?.tokens)) {
        if (mergeIncomingCollection("tokens", res.data.tokens)) changed = true;
      }
      if (Array.isArray(res.data?.myHasil)) {
        if (
          mergeScopedStudentItems(
            "hasil",
            res.data.myHasil,
            (h) => (h.siswaNisn || "").trim() === activeStudentNisn
          )
        ) {
          changed = true;
        }
      }
      const remoteSes = res.data?.mySession;
      const remoteArr = remoteSes ? [remoteSes] : [];
      if (mergeScopedStudentItems("sessions", remoteArr, (s) => s.id === activeStudentNisn)) {
        changed = true;
      }
      if (res.versions) {
        clientTableVersions = { ...clientTableVersions, ...res.versions };
        saveClientVersions();
      }
      if (!changed && !res.data?.jadwal && !res.data?.tokens) {
        egressStats.unchangedHits++;
      }
      if (!currentSyncStatus.cloudReady || currentSyncStatus.lastError) {
        currentSyncStatus = {
          ...currentSyncStatus,
          cloudReady: true,
          lastError: null,
          quotaExceeded: false,
          provider: "supabase",
        };
        notifySyncStatus();
      }
      if (changed) notifySync();
    } else {
      const apiScope =
        syncMode === "portal-login"
          ? "portalLogin"
          : syncMode === "student-login"
          ? "studentLogin"
          : syncMode === "guru"
          ? "guru"
          : syncMode === "pengawas"
          ? "pengawas"
          : "staff";
      const useSeparatePagedSoal = apiScope === "staff" || apiScope === "guru";
      const requiredKeys = getRequiredKeysForMode(syncMode);
      const verParam = bypassServerCache ? "" : buildVersionQueryParam(requiredKeys);
      const omitSoalParam = useSeparatePagedSoal ? "&omitSoal=1" : "";
      const res = await apiRequest<{
        ok: boolean;
        serverNow?: number;
        unchanged?: boolean;
        versions?: Record<string, string>;
        data: Record<string, any>;
      }>(`/api/db/bootstrap?scope=${apiScope}${verParam}${omitSoalParam}${freshParam}`);
      updateServerClockOffset(res.serverNow);
      const data = res.data || {};
      let changed = false;

      const remoteSoalVersion = res.versions?.soal;
      const needsPagedSoal =
        useSeparatePagedSoal &&
        Boolean(remoteSoalVersion) &&
        (bypassServerCache || !storage.has("soal") || clientTableVersions.soal !== remoteSoalVersion);

      if (res.unchanged && !needsPagedSoal) {
        egressStats.unchangedHits++;
      }

      const arrayKeys = [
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
      ];

      const remoteHasAnyData =
        Boolean(data.konfig) ||
        Boolean(remoteSoalVersion && !remoteSoalVersion.startsWith("0_")) ||
        arrayKeys.some((k) => Array.isArray(data[k]) && data[k].length > 0);
      const localHasSchoolData =
        storage.has("konfig") ||
        storage.get<any[]>("siswa", []).length > 0 ||
        storage.get<any[]>("soal", []).length > 0 ||
        storage.get<any[]>("guru", []).length > 0;

      if (!remoteHasAnyData && localHasSchoolData && !res.unchanged) {
        if (!currentSyncStatus.cloudReady || currentSyncStatus.lastError) {
          currentSyncStatus = {
            ...currentSyncStatus,
            cloudReady: true,
            lastError: null,
            quotaExceeded: false,
            provider: "supabase",
          };
          notifySyncStatus();
        }
        return;
      }

      for (const k of arrayKeys) {
        if (Array.isArray(data[k])) {
          if (mergeIncomingCollection(k, data[k])) changed = true;
        }
      }

      if (data.konfig && !isDocWriteProtected("konfig", "sekolah")) {
        const prevK = storage.has("konfig") ? storage.get("konfig", DEFAULT_KONFIGURASI) : null;
        if (stableStringify(prevK) !== stableStringify(data.konfig)) {
          storage.set("konfig", data.konfig, false);
          changed = true;
        }
      }

      let soalSyncSucceeded = !needsPagedSoal;
      if (needsPagedSoal && remoteSoalVersion) {
        if (remoteSoalVersion.startsWith("0_")) {
          if (mergeIncomingCollection("soal", [])) changed = true;
          soalSyncSucceeded = true;
        } else {
          const pagedSoal: any[] = [];
          let offset = 0;
          let hasMore = true;
          while (hasMore) {
            const pageRes = await apiRequest<{
              ok: boolean;
              items: any[];
              nextOffset?: number;
              hasMore?: boolean;
            }>(`/api/db/collection/soal?offset=${offset}&limit=100`);
            const batch = Array.isArray(pageRes.items) ? pageRes.items : [];
            pagedSoal.push(...batch);
            hasMore = Boolean(pageRes.hasMore) && batch.length > 0;
            offset = pageRes.nextOffset ?? offset + batch.length;
          }
          if (mergeIncomingCollection("soal", pagedSoal)) changed = true;
          soalSyncSucceeded = true;
        }
      }

      if (res.versions) {
        const nextVersions = { ...clientTableVersions, ...res.versions };
        if (!soalSyncSucceeded && res.versions.soal) {
          if (clientTableVersions.soal) {
            nextVersions.soal = clientTableVersions.soal;
          } else {
            delete nextVersions.soal;
          }
        }
        clientTableVersions = nextVersions;
        saveClientVersions();
      }

      if (!currentSyncStatus.cloudReady || currentSyncStatus.lastError) {
        currentSyncStatus = {
          ...currentSyncStatus,
          cloudReady: true,
          lastError: null,
          quotaExceeded: false,
          provider: "supabase",
        };
        notifySyncStatus();
      }

      if (changed || initial) notifySync();
    }
  } catch (err: any) {
    console.warn("Sinkronisasi Supabase sementara tertunda:", err?.message || err);
    if (initial || bypassServerCache) {
      currentSyncStatus = {
        ...currentSyncStatus,
        cloudReady: true,
        lastError: `Gagal memuat data Supabase: ${err?.message || err}`,
        provider: "supabase",
      };
      notifySyncStatus();
    }
  } finally {
    pollInProgress = false;
  }
}

export function setSyncMode(mode: SyncMode, studentNisn?: string) {
  const nextNisn = mode === "student" && studentNisn ? studentNisn.trim() : "";
  const changed = syncMode !== mode || activeStudentNisn !== nextNisn;
  syncMode = mode;
  activeStudentNisn = nextNisn;
  if (!changed) return;

  if (activeProvider === "supabase") {
    // Bypass server/poll gate when entering student exam mode so mySession & myHasil always load promptly
    fetchSupabaseBootstrap(false, mode === "student");
  }
}

const loadedMapelSoalTimestamps = new Map<string, number>();

export async function loadSoalForMapel(mapelId: string, forceRefresh = false): Promise<Soal[]> {
  const cleanId = (mapelId || "").trim();
  if (!cleanId) return getDB.soal();

  const existingForMapel = getDB.soal().filter((s) => s.mapelId === cleanId);
  const lastLoaded = loadedMapelSoalTimestamps.get(cleanId) || 0;
  if (!forceRefresh && existingForMapel.length > 0 && Date.now() - lastLoaded < 600_000) {
    return existingForMapel;
  }

  try {
    if (activeProvider === "supabase") {
      const res = await apiRequest<{ ok: boolean; items: Soal[] }>(
        `/api/db/collection/soal?mapelId=${encodeURIComponent(cleanId)}`
      );
      if (Array.isArray(res.items)) {
        loadedMapelSoalTimestamps.set(cleanId, Date.now());
        if (mergeScopedStudentItems("soal", res.items, (s) => s.mapelId === cleanId)) {
          notifySync();
        }
        return res.items;
      }
    }
  } catch (err) {
    console.warn(`Gagal memuat soal khusus mapel ${cleanId}:`, err);
  }
  return existingForMapel;
}

export async function fetchSingleSessionFromServer(studentKey: string): Promise<SesiSiswa | null> {
  const cleanId = (studentKey || "").trim();
  if (!cleanId) return null;
  try {
    const res = await apiRequest<{ ok: boolean; item?: SesiSiswa | null }>(
      `/api/db/doc/sessions/${encodeURIComponent(cleanId)}`,
      { timeoutMs: 10000 }
    );
    if (res?.item && res.item.id) {
      if (mergeScopedStudentItems("sessions", [res.item], (s) => s.id === cleanId)) {
        notifySync();
      }
      return res.item;
    }
  } catch {
    // ignore network failure and fall back to local cache
  }
  return getDB.sessions().find((s) => s.id === cleanId) || null;
}

let inFlightTokenRotatePromise: Promise<TokenUjian[]> | null = null;

export async function rotateTokensOnServer(opts?: {
  force?: boolean;
  mapelIds?: string[];
}): Promise<TokenUjian[]> {
  const isForced = Boolean(opts?.force);
  if (!isForced && inFlightTokenRotatePromise) {
    return inFlightTokenRotatePromise;
  }

  const run = (async (): Promise<TokenUjian[]> => {
    try {
      const res = await apiRequest<{ ok: boolean; serverNow?: number; items?: TokenUjian[] }>(
        `/api/db/tokens/rotate`,
        {
          method: "POST",
          timeoutMs: 15000,
          body: JSON.stringify({
            force: isForced,
            mapelIds: Array.isArray(opts?.mapelIds) ? opts!.mapelIds : undefined,
          }),
        }
      );
      updateServerClockOffset(res.serverNow);
      if (Array.isArray(res.items)) {
        storage.set("tokens", res.items, true);
        return res.items;
      }
    } catch (err: any) {
      console.warn("Gagal koordinasi rotasi token server:", err?.message || err);
    }
    return getDB.tokens();
  })();

  if (!isForced) {
    inFlightTokenRotatePromise = run;
    run.finally(() => {
      if (inFlightTokenRotatePromise === run) {
        inFlightTokenRotatePromise = null;
      }
    });
  }
  return run;
}

export async function forceSyncNow(): Promise<boolean> {
  await flushPendingHasilQueue();
  if (supabaseErrorReason || activeProvider !== "supabase") {
    await probeBackendProvider(0);
    if (activeProvider === "supabase") {
      return !currentSyncStatus.lastError;
    }
  }
  if (activeProvider === "supabase") {
    await fetchSupabaseBootstrap(false, true);
    return !currentSyncStatus.lastError;
  }
  return false;
}

async function syncArrayToBackend(storageKey: string, newItems: any[], prevItems?: any[]) {
  if (activeProvider !== "supabase") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError:
        currentSyncStatus.lastError ||
        "Server Supabase belum terhubung untuk menulis data. Periksa koneksi database.",
      quotaExceeded: false,
    };
    notifySyncStatus();
    return;
  }

  return enqueueCollectionWrite(storageKey, async () => {
    beginPendingWrite();

    const cleanedItems = (newItems || [])
      .map((item) => cleanPayload(item))
      .filter((i: any) => Boolean(i && i.id));
    const incomingMap = new Map(cleanedItems.map((item) => [item.id, item]));

    const oldItems = (prevItems ?? storage.get<any[]>(storageKey, [])).map((item) => cleanPayload(item));
    const oldMap = new Map(
      oldItems.filter((i: any) => Boolean(i && i.id)).map((item: any) => [item.id, item])
    );

    const oldDeletedIds = oldItems
      .filter((item: any) => item && item.id && !incomingMap.has(item.id))
      .map((item: any) => item.id);

    oldDeletedIds.forEach((id: string) => markDocAsDeleted(id));

    let writeError: string | null = null;
    let didSave = false;

    try {
      if (cleanedItems.length === 0) {
        await apiRequest(`/api/db/collection/${storageKey}`, { method: "DELETE", timeoutMs: 25000 });
        didSave = true;
        return;
      }

      const changedItems = cleanedItems.filter((item: any) => {
        const prevDoc = oldMap.get(item.id);
        if (!prevDoc) return true;
        return stableStringify(prevDoc) !== stableStringify(item);
      });

      const itemsToWrite = oldItems.length === 0 && changedItems.length === 0 ? cleanedItems : changedItems;

      if (oldDeletedIds.length === 0 && itemsToWrite.length === 0) {
        didSave = true;
        return;
      }

      itemsToWrite.forEach((item: any) => markDocWriteInFlight(storageKey, item.id));
      try {
        await apiRequest(`/api/db/collection/${storageKey}`, {
          method: "PUT",
          timeoutMs: 30000,
          body: JSON.stringify({
            upserts: itemsToWrite,
            deleteIds: oldDeletedIds,
          }),
        });
        didSave = true;
      } finally {
        itemsToWrite.forEach((item: any) => clearDocWriteInFlight(storageKey, item.id));
      }
    } catch (err: any) {
      console.warn(`Gagal menyimpan '${storageKey}' ke Supabase:`, err?.message || err);
      writeError = `Gagal menyimpan ke server Supabase (${storageKey}): ${err?.message || err}`;
    } finally {
      endPendingWrite({ saved: didSave, error: writeError });
    }
  });
}

async function syncSingleDocToBackend(
  storageKey: string,
  docId: string,
  data: any,
  opts?: { keepalive?: boolean }
): Promise<boolean> {
  if (activeProvider !== "supabase") {
    // Allow fallback write attempt if browser has active page even before initial probe finished
    activeProvider = "supabase";
  }

  return enqueueCollectionWrite(`${storageKey}::${docId}`, async () => {
    beginPendingWrite();
    markDocWriteInFlight(storageKey, docId);

    const cleaned = cleanPayload(data);
    let writeError: string | null = null;
    let ok = false;

    try {
      await apiRequest(`/api/db/doc/${storageKey}/${encodeURIComponent(docId)}`, {
        method: "PUT",
        keepalive: Boolean(opts?.keepalive),
        timeoutMs: 18000,
        body: JSON.stringify({ item: cleaned }),
      });
      ok = true;
      return true;
    } catch (err: any) {
      console.warn(`Gagal menyimpan dokumen ${storageKey}/${docId} ke Supabase:`, err?.message || err);
      writeError = `Gagal menyimpan ke server Supabase (${storageKey}): ${err?.message || err}`;
      return false;
    } finally {
      clearDocWriteInFlight(storageKey, docId);
      endPendingWrite({ saved: ok, error: writeError });
    }
  });
}

const lastSyncedSessionHashes = new Map<string, string>();

// Atomic student session upsert: updates cache + single doc sessions/{nisn} without colliding with other students
export async function syncSingleSession(
  session: SesiSiswa,
  opts?: { force?: boolean; keepalive?: boolean }
): Promise<boolean> {
  if (!session || !session.id) return false;
  const cleaned = cleanPayload(session);
  updateLocalSessionCache(cleaned);

  if (!opts?.force) {
    const { lastUpdated: _ignoredTs, remainingSeconds: _ignoredRem, ...comparable } = cleaned as any;
    const comparableHash = stableStringify(comparable);
    if (lastSyncedSessionHashes.get(cleaned.id) === comparableHash) {
      egressStats.writesDeduplicated++;
      return true;
    }
    const ok = await syncSingleDocToBackend("sessions", cleaned.id, cleaned, opts);
    if (ok) {
      lastSyncedSessionHashes.set(cleaned.id, comparableHash);
    }
    return ok;
  }

  const ok = await syncSingleDocToBackend("sessions", cleaned.id, cleaned, opts);
  if (ok) {
    const { lastUpdated: _ignoredTs, remainingSeconds: _ignoredRem, ...comparable } = cleaned as any;
    lastSyncedSessionHashes.set(cleaned.id, stableStringify(comparable));
  }
  return ok;
}

const PENDING_HASIL_KEY = "exambro_pending_hasil";

function getPendingHasilQueue(): Array<{ record: HasilUjian; replaceIds: string[] }> {
  try {
    const raw = localStorage.getItem(PENDING_HASIL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingHasilQueue(items: Array<{ record: HasilUjian; replaceIds: string[] }>) {
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_HASIL_KEY);
    } else {
      localStorage.setItem(PENDING_HASIL_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota errors
  }
}

export async function flushPendingHasilQueue(): Promise<void> {
  const queue = getPendingHasilQueue();
  if (queue.length === 0) return;

  const remaining: Array<{ record: HasilUjian; replaceIds: string[] }> = [];
  for (const item of queue) {
    const ok = await syncSingleDocToBackend("hasil", item.record.id, cleanPayload(item.record), { keepalive: true });
    if (ok) {
      for (const oldId of item.replaceIds || []) {
        await deleteSingleDocFromBackend("hasil", oldId, true);
      }
    } else {
      remaining.push(item);
    }
  }
  savePendingHasilQueue(remaining);
}

// Atomic exam result upsert: strictly matches student NISN (never clobbering same-name students!)
async function upsertHasilRecord(
  record: HasilUjian,
  replaceIds: string[] = [],
  opts?: { keepalive?: boolean }
): Promise<boolean> {
  if (!record || !record.id) return false;
  const cleaned = cleanPayload(record);
  const replaceSet = new Set(replaceIds.filter((id) => id && id !== cleaned.id));

  const current = storage.get<HasilUjian[]>("hasil", []);
  const filtered = current.filter((h) => {
    if (!h || !h.id) return false;
    if (h.id === cleaned.id || replaceSet.has(h.id)) return false;

    const sameStudent = isSameStudentIdentity(
      { nisn: h.siswaNisn, nama: h.siswaNama, kelas: h.siswaKelas },
      { nisn: cleaned.siswaNisn, nama: cleaned.siswaNama, kelas: cleaned.siswaKelas }
    );

    const sameJadwal =
      h.jadwalId && cleaned.jadwalId ? h.jadwalId === cleaned.jadwalId : true;
    const sameMapel =
      (h.mapelId && cleaned.mapelId && h.mapelId === cleaned.mapelId) ||
      ((h.mapelNama || "").trim().toLowerCase() === (cleaned.mapelNama || "").trim().toLowerCase());

    if (sameStudent && sameMapel && sameJadwal) {
      replaceSet.add(h.id);
      return false;
    }
    return true;
  });

  replaceSet.forEach((id) => markDocAsDeleted(id));
  storage.set("hasil", [...filtered, cleaned], true);

  let ok = await syncSingleDocToBackend("hasil", cleaned.id, cleaned, opts);
  if (!ok) {
    // One quick retry on transient network hiccup so finished exam scores are never lost
    ok = await syncSingleDocToBackend("hasil", cleaned.id, cleaned, opts);
  }
  if (!ok) {
    const queue = getPendingHasilQueue().filter((q) => q.record?.id !== cleaned.id);
    queue.push({ record: cleaned, replaceIds: Array.from(replaceSet) });
    savePendingHasilQueue(queue);
    return false;
  }
  for (const oldId of replaceSet) {
    await deleteSingleDocFromBackend("hasil", oldId, true);
  }
  return true;
}

async function deleteSingleDocFromBackend(
  storageKey: string,
  id: string,
  skipLocalUpdate = false
): Promise<boolean> {
  markDocAsDeleted(id);
  if (!skipLocalUpdate) {
    const filtered = storage.get<any[]>(storageKey, []).filter((item) => item.id !== id);
    storage.set(storageKey, filtered);
  }

  if (activeProvider !== "supabase") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError: currentSyncStatus.lastError || "Supabase belum terhubung untuk menghapus dokumen.",
    };
    notifySyncStatus();
    return false;
  }

  beginPendingWrite();
  let writeError: string | null = null;
  let ok = false;

  try {
    await apiRequest(`/api/db/doc/${storageKey}/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    ok = true;
    return true;
  } catch (err: any) {
    console.warn(`Gagal menghapus ${storageKey}/${id} di Supabase:`, err?.message || err);
    writeError = `Gagal menghapus di server Supabase (${storageKey}): ${err?.message || err}`;
    return false;
  } finally {
    endPendingWrite({ saved: ok, error: writeError });
  }
}

async function deleteAllDocsFromBackend(storageKey: string): Promise<boolean> {
  const existing = storage.get<any[]>(storageKey, []);
  existing.forEach((item) => item?.id && markDocAsDeleted(item.id));
  storage.set(storageKey, []);

  if (activeProvider !== "supabase") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError: currentSyncStatus.lastError || "Supabase belum terhubung untuk menghapus data.",
    };
    notifySyncStatus();
    return false;
  }

  beginPendingWrite();
  let writeError: string | null = null;
  let ok = false;

  try {
    await apiRequest(`/api/db/collection/${storageKey}`, { method: "DELETE", timeoutMs: 25000 });
    ok = true;
    return true;
  } catch (err: any) {
    console.warn(`Gagal mengosongkan ${storageKey} di Supabase:`, err?.message || err);
    writeError = `Gagal menghapus data di server Supabase (${storageKey}): ${err?.message || err}`;
    return false;
  } finally {
    endPendingWrite({ saved: ok, error: writeError });
  }
}

// ------------------------------------------------------------------------
// PURE SUPABASE INITIAL PROBE & POLLING LOOP
// ------------------------------------------------------------------------

let supabasePollStarted = false;

function getPollDelayMs(): number {
  switch (syncMode) {
    case "portal-login":
    case "student-login":
      return 45000;
    case "student":
      return 25000;
    case "guru":
      return 30000;
    case "pengawas":
    case "staff":
    default:
      return 18000;
  }
}

function startSupabasePollingLoop() {
  if (supabasePollStarted) return;
  supabasePollStarted = true;
  const scheduleNextPoll = () => {
    setTimeout(async () => {
      if (activeProvider === "supabase") {
        await fetchSupabaseBootstrap(false);
      }
      scheduleNextPoll();
    }, getPollDelayMs());
  };
  scheduleNextPoll();
}

export async function setPreferredProvider(_pref?: string): Promise<void> {
  activeProvider = "unconfigured";
  currentSyncStatus = { ...currentSyncStatus, cloudReady: false, lastError: null, provider: "unconfigured" };
  notifySyncStatus();
  await probeBackendProvider(0);
}

export async function pushAllLocalDataToActiveBackend(): Promise<{
  ok: boolean;
  uploadedCollections: number;
  totalDocs: number;
  error?: string;
}> {
  if (activeProvider !== "supabase") {
    return {
      ok: false,
      uploadedCollections: 0,
      totalDocs: 0,
      error: "Database Supabase belum terhubung. Tunggu koneksi aktif terlebih dahulu.",
    };
  }

  const listEntries: Array<{ key: string; items: any[] }> = [
    { key: "kelas", items: getDB.kelas() },
    { key: "kelasAkademik", items: getDB.kelasAkademik() },
    { key: "mapel", items: getDB.mapel() },
    { key: "siswa", items: getDB.siswa() },
    { key: "guru", items: getDB.guru() },
    { key: "pengawas", items: getDB.pengawas() },
    { key: "jadwalNgawas", items: getDB.jadwalNgawas() },
    { key: "soal", items: getDB.soal() },
    { key: "jadwal", items: getDB.jadwal() },
    { key: "tokens", items: getDB.tokens() },
    { key: "sessions", items: getDB.sessions() },
    { key: "hasil", items: getDB.hasil() },
  ];

  let uploadedCollections = 0;
  let totalDocs = 0;

  beginPendingWrite();
  let writeError: string | null = null;
  let didSave = false;

  try {
    for (const entry of listEntries) {
      const cleaned = (entry.items || []).map((i) => cleanPayload(i)).filter((i) => Boolean(i && i.id));
      if (cleaned.length === 0) continue;

      await apiRequest(`/api/db/collection/${entry.key}`, {
        method: "PUT",
        timeoutMs: 30000,
        body: JSON.stringify({ upserts: cleaned, deleteIds: [] }),
      });
      uploadedCollections++;
      totalDocs += cleaned.length;
    }

    const konfig = cleanPayload(getDB.konfig());
    await apiRequest(`/api/db/doc/konfig/sekolah`, {
      method: "PUT",
      body: JSON.stringify({ item: konfig }),
    });
    uploadedCollections++;
    totalDocs++;

    didSave = true;
    return { ok: true, uploadedCollections, totalDocs };
  } catch (err: any) {
    writeError = err?.message || String(err);
    return { ok: false, uploadedCollections, totalDocs, error: writeError || undefined };
  } finally {
    endPendingWrite({ saved: didSave, error: writeError });
  }
}

async function probeBackendProvider(retryCount = 0): Promise<void> {
  if (typeof window === "undefined") return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8500);
    let res: Response;
    try {
      res = await fetch("/api/db/health", { cache: "no-store", signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      activeProvider = "supabase";
      supabaseErrorReason = "Endpoint /api/db/health tidak merespons JSON.";
      currentSyncStatus = {
        ...currentSyncStatus,
        cloudReady: true,
        provider: "supabase",
        quotaExceeded: false,
        lastError: "Endpoint server /api/db/health belum merespons JSON. Pastikan server berjalan normal lalu klik Sync.",
      };
      notifySyncStatus();
      return;
    }

    const health = (await res.json()) as {
      provider?: string;
      configured?: boolean;
      ok?: boolean;
      host?: string;
      message?: string;
    };

    if (health.host) {
      activeSupabaseHost = health.host;
    }

    if (health.configured && health.ok) {
      supabaseErrorReason = null;
      activeProvider = "supabase";
      currentSyncStatus = {
        ...currentSyncStatus,
        provider: "supabase",
        lastError: null,
        quotaExceeded: false,
      };
      notifySyncStatus();

      await fetchSupabaseBootstrap(true);
      startSupabasePollingLoop();
      return;
    }

    supabaseErrorReason = health.message || "Timeout menghubungi server Supabase";
    activeProvider = "supabase";
    currentSyncStatus = {
      ...currentSyncStatus,
      cloudReady: true,
      provider: "supabase",
      quotaExceeded: false,
      lastError: health.configured
        ? `Supabase${activeSupabaseHost ? ` (${activeSupabaseHost})` : ""} belum merespons (${supabaseErrorReason}). Klik Sync setelah Supabase siap.`
        : "Supabase belum terkonfigurasi. Tambahkan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Secrets/Vercel.",
    };
    notifySyncStatus();
    startSupabasePollingLoop();
  } catch {
    if (retryCount < 1) {
      setTimeout(() => {
        if (activeProvider === "unconfigured") {
          probeBackendProvider(retryCount + 1);
        }
      }, 1500);
      return;
    }
    supabaseErrorReason = "Server Supabase belum merespons.";
    activeProvider = "supabase";
    currentSyncStatus = {
      ...currentSyncStatus,
      cloudReady: true,
      provider: "supabase",
      quotaExceeded: false,
      lastError: "Server Supabase sementara belum merespons. Klik Sync untuk mencoba kembali.",
    };
    notifySyncStatus();
    startSupabasePollingLoop();
  }
}

probeBackendProvider(0);

// Auto-resync immediately when device comes back online or tab becomes active again
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    forceSyncNow();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && currentSyncStatus.cloudReady) {
      forceSyncNow();
    }
  });
}

export async function seedDefaultDataToFirebase() {
  const entries = [
    { key: "kelas", items: DEFAULT_KELAS },
    { key: "kelasAkademik", items: DEFAULT_KELAS_AKADEMIK },
    { key: "mapel", items: DEFAULT_MAPEL },
    { key: "siswa", items: DEFAULT_SISWA },
    { key: "guru", items: DEFAULT_GURU },
    { key: "pengawas", items: DEFAULT_PENGAWAS },
    { key: "jadwalNgawas", items: DEFAULT_JADWAL_NGAWAS },
    { key: "soal", items: DEFAULT_SOAL },
    { key: "jadwal", items: DEFAULT_JADWAL },
  ];

  for (const entry of entries) {
    storage.set(entry.key, entry.items);
    await apiRequest(`/api/db/collection/${entry.key}`, {
      method: "PUT",
      body: JSON.stringify({ items: cleanPayload(entry.items) }),
    });
  }

  storage.set("konfig", DEFAULT_KONFIGURASI);
  await apiRequest(`/api/db/doc/konfig/sekolah`, {
    method: "PUT",
    body: JSON.stringify({ item: cleanPayload(DEFAULT_KONFIGURASI) }),
  });
  return true;
}

// Unified Getters
export const getDB = {
  kelas: (): Kelas[] => storage.get<Kelas[]>("kelas", DEFAULT_KELAS),
  kelasAkademik: (): KelasAkademik[] => storage.get<KelasAkademik[]>("kelasAkademik", DEFAULT_KELAS_AKADEMIK),
  mapel: (): Mapel[] => storage.get<Mapel[]>("mapel", DEFAULT_MAPEL),
  siswa: (): Siswa[] => storage.get<Siswa[]>("siswa", DEFAULT_SISWA),
  guru: (): Guru[] => storage.get<Guru[]>("guru", DEFAULT_GURU),
  pengawas: (): Pengawas[] => storage.get<Pengawas[]>("pengawas", DEFAULT_PENGAWAS),
  jadwalNgawas: (): JadwalNgawas[] => storage.get<JadwalNgawas[]>("jadwalNgawas", DEFAULT_JADWAL_NGAWAS),
  soal: (): Soal[] => storage.get<Soal[]>("soal", DEFAULT_SOAL),
  jadwal: (): JadwalUjian[] => storage.get<JadwalUjian[]>("jadwal", DEFAULT_JADWAL),
  tokens: (): TokenUjian[] => storage.get<TokenUjian[]>("tokens", []),
  sessions: (): SesiSiswa[] => storage.get<SesiSiswa[]>("sessions", []),
  hasil: (): HasilUjian[] => storage.get<HasilUjian[]>("hasil", []),
  konfig: (): KonfigurasiSekolah => storage.get<KonfigurasiSekolah>("konfig", DEFAULT_KONFIGURASI),
};

// Unified Setters
export const setDB = {
  kelas: (val: any) => {
    const prev = storage.get<any[]>("kelas", []);
    const res = storage.set("kelas", val);
    syncArrayToBackend("kelas", val, prev);
    return res;
  },
  kelasAkademik: (val: any) => {
    const prev = storage.get<any[]>("kelasAkademik", []);
    const res = storage.set("kelasAkademik", val);
    syncArrayToBackend("kelasAkademik", val, prev);
    return res;
  },
  mapel: (val: any) => {
    const prev = storage.get<any[]>("mapel", []);
    const res = storage.set("mapel", val);
    syncArrayToBackend("mapel", val, prev);
    return res;
  },
  siswa: (val: any) => {
    const prev = storage.get<any[]>("siswa", []);
    const res = storage.set("siswa", val);
    syncArrayToBackend("siswa", val, prev);
    return res;
  },
  guru: (val: any) => {
    const prev = storage.get<any[]>("guru", []);
    const res = storage.set("guru", val);
    syncArrayToBackend("guru", val, prev);
    return res;
  },
  pengawas: (val: any) => {
    const prev = storage.get<any[]>("pengawas", []);
    const res = storage.set("pengawas", val);
    syncArrayToBackend("pengawas", val, prev);
    return res;
  },
  jadwalNgawas: (val: any) => {
    const prev = storage.get<any[]>("jadwalNgawas", []);
    const res = storage.set("jadwalNgawas", val);
    syncArrayToBackend("jadwalNgawas", val, prev);
    return res;
  },
  soal: (val: any) => {
    const prev = storage.get<any[]>("soal", []);
    const res = storage.set("soal", val);
    syncArrayToBackend("soal", val, prev);
    return res;
  },
  jadwal: (val: any) => {
    const prev = storage.get<any[]>("jadwal", []);
    const res = storage.set("jadwal", val);
    syncArrayToBackend("jadwal", val, prev);
    return res;
  },
  tokens: (val: any) => {
    const prev = storage.get<any[]>("tokens", []);
    const res = storage.set("tokens", val);
    syncArrayToBackend("tokens", val, prev);
    return res;
  },
  sessions: (val: any) => {
    const prev = storage.get<any[]>("sessions", []);
    const res = storage.set("sessions", val);
    syncArrayToBackend("sessions", val, prev);
    return res;
  },
  hasil: (val: any) => {
    const prev = storage.get<any[]>("hasil", []);
    const res = storage.set("hasil", val);
    syncArrayToBackend("hasil", val, prev);
    return res;
  },
  upsertHasil: (record: HasilUjian, replaceIds?: string[], opts?: { keepalive?: boolean }) =>
    upsertHasilRecord(record, replaceIds, opts),
  konfig: (val: any) => {
    const res = storage.set("konfig", val);
    syncSingleDocToBackend("konfig", "sekolah", val);
    return res;
  },

  deleteSession: (id: string) => {
    lastSyncedSessionHashes.delete(id);
    return deleteSingleDocFromBackend("sessions", id);
  },
  deleteKelas: (id: string) => deleteSingleDocFromBackend("kelas", id),
  deleteKelasAkademik: (id: string) => deleteSingleDocFromBackend("kelasAkademik", id),
  deleteMapel: (id: string) => deleteSingleDocFromBackend("mapel", id),
  deleteSiswa: (id: string) => deleteSingleDocFromBackend("siswa", id),
  deleteAllSiswa: () => deleteAllDocsFromBackend("siswa"),
  deleteGuru: (id: string) => deleteSingleDocFromBackend("guru", id),
  deleteAllGuru: () => deleteAllDocsFromBackend("guru"),
  deletePengawas: (id: string) => deleteSingleDocFromBackend("pengawas", id),
  deleteAllPengawas: async (): Promise<boolean> => {
    const okP = await deleteAllDocsFromBackend("pengawas");
    const okJ = await deleteAllDocsFromBackend("jadwalNgawas");
    return okP && okJ;
  },
  deleteJadwalNgawas: (id: string) => deleteSingleDocFromBackend("jadwalNgawas", id),
  deleteSoal: (id: string) => deleteSingleDocFromBackend("soal", id),
  deleteJadwal: (id: string) => deleteSingleDocFromBackend("jadwal", id),
  deleteHasil: (id: string, _currentHasil?: any[]) => deleteSingleDocFromBackend("hasil", id),
  deleteSelectedHasil: async (ids: string[], _currentHasil?: any[]): Promise<boolean> => {
    ids.forEach((id) => markDocAsDeleted(id));
    const current = storage.get<any[]>("hasil", []);
    const filtered = current.filter((h) => !ids.includes(h.id));
    storage.set("hasil", filtered);

    if (activeProvider !== "supabase") {
      currentSyncStatus = {
        ...currentSyncStatus,
        lastError: currentSyncStatus.lastError || "Supabase belum terhubung.",
      };
      notifySyncStatus();
      return false;
    }

    beginPendingWrite();
    let writeError: string | null = null;
    let ok = false;

    try {
      await apiRequest(`/api/db/doc/hasil/batch-delete`, {
        method: "POST",
        body: JSON.stringify({ ids }),
      });
      ok = true;
      return true;
    } catch (err: any) {
      writeError = `Gagal menghapus hasil di Supabase: ${err?.message || err}`;
      return false;
    } finally {
      endPendingWrite({ saved: ok, error: writeError });
    }
  },
  deleteAllHasil: () => deleteAllDocsFromBackend("hasil"),
};
