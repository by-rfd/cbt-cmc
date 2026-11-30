import { initializeApp, getApps } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  collection,
  query,
  where,
  onSnapshot,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  deleteDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import firebaseConfig from "./firebase-applet-config.json";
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

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  firebaseConfig.apiKey !== "YOUR_API_KEY_PLACEHOLDER" &&
  !firebaseConfig.apiKey.startsWith("YOUR_");

export let db: any = null;
export let auth: any = null;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
) {
  const currentUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid || null,
      email: currentUser?.email || null,
      emailVerified: currentUser?.emailVerified || null,
      isAnonymous: currentUser?.isAnonymous || null,
      tenantId: currentUser?.tenantId || null,
      providerInfo:
        currentUser?.providerData?.map((provider: any) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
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
  } catch (e) {
    // Browser localStorage ~5MB quota reached (e.g. many base64 images); memoryCache stays authoritative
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
// SYNC STATUS & BACKEND PROVIDER MANAGEMENT
// ------------------------------------------------------------------------
export type BackendProvider = "supabase" | "firestore" | "firestore-readonly" | "unconfigured";
export type ProviderPreference = "auto" | "firestore" | "supabase";
export type SyncMode = "portal-login" | "student-login" | "student" | "guru" | "staff";

const PREFERRED_PROVIDER_STORAGE_KEY = "exambro_preferred_db_provider";

export function getPreferredProvider(): ProviderPreference {
  try {
    const saved = localStorage.getItem(PREFERRED_PROVIDER_STORAGE_KEY);
    if (saved === "firestore" || saved === "supabase" || saved === "auto") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  const envPref = ((import.meta as any)?.env?.VITE_DB_PROVIDER || "").toString().trim().toLowerCase();
  if (envPref === "firestore" || envPref === "supabase" || envPref === "auto") {
    return envPref;
  }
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

function recordEgressPayload(data: unknown) {
  try {
    egressStats.bytesReceived += JSON.stringify(data)?.length || 0;
  } catch {
    // ignore serialization error
  }
}

export function getEgressStats() {
  return {
    ...egressStats,
    kilobytesReceived: Math.round((egressStats.bytesReceived / 1024) * 10) / 10,
    syncMode,
  };
}

let activeProvider: BackendProvider = "unconfigured";
let activeSupabaseHost = "";
let supabaseFallbackReason: string | null = null;
let syncMode: SyncMode = "portal-login";
let activeStudentNisn = "";

export function getActiveSupabaseHost(): string {
  return activeSupabaseHost;
}

function getFirestoreQuotaMessage(): string {
  if (supabaseFallbackReason) {
    return `Koneksi Supabase${activeSupabaseHost ? ` (${activeSupabaseHost})` : ""} sedang timeout/tidak aktif, dan database cadangan Firestore harian juga sedang penuh. Periksa status Supabase Anda di supabase.com lalu klik Sinkronkan Ulang.`;
  }
  return "Kuota baca/tulis harian Firestore terlampaui.";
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

  // Keep unrelated items (e.g. if another student previously used the device) unless replaced or write-protected
  const keptOther = currentList.filter((item: any) => {
    if (!item || !item.id) return false;
    if (recentlyDeletedDocIds.has(item.id)) return false;
    if (remoteMap.has(item.id)) return false;
    if (matchFn(item)) {
      // Belongs to current student: keep only if write-protected (in-flight local write)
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

// Safe in-memory + localStorage session cache update (used for instant answer persistence before debounced cloud sync)
export function updateLocalSessionCache(session: SesiSiswa) {
  if (!session || !session.id) return;
  const cleaned = cleanPayload(session);
  markDocWriteInFlight("sessions", cleaned.id);
  const current = storage.get<SesiSiswa[]>("sessions", []);
  const next = [...current.filter((s) => s.id !== cleaned.id), cleaned];
  storage.set("sessions", next, true);
}

// ------------------------------------------------------------------------
// FIRESTORE REAL-TIME READ + WRITE ENGINE
// ------------------------------------------------------------------------

const FIRESTORE_PATHS: Record<string, string> = {
  kelas: "kelas",
  kelasAkademik: "kelasAkademik",
  mapel: "mapel",
  siswa: "siswa",
  guru: "guru",
  pengawas: "pengawas",
  jadwalNgawas: "jadwalNgawas",
  soal: "soal",
  jadwal: "jadwalUjian",
  tokens: "tokenUjian",
  sessions: "sessions",
  hasil: "hasilUjian",
  konfig: "konfigurasi",
};

const ALL_COLLECTION_DEFS: Array<{ key: string; path: string }> = [
  { key: "kelas", path: "kelas" },
  { key: "kelasAkademik", path: "kelasAkademik" },
  { key: "mapel", path: "mapel" },
  { key: "siswa", path: "siswa" },
  { key: "guru", path: "guru" },
  { key: "pengawas", path: "pengawas" },
  { key: "jadwalNgawas", path: "jadwalNgawas" },
  { key: "soal", path: "soal" },
  { key: "jadwal", path: "jadwalUjian" },
  { key: "tokens", path: "tokenUjian" },
];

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
      // Notice: 'soal' is fetched once on demand per mapelId, never streamed globally!
      return ["jadwal", "tokens", "sessions", "hasil"];
    case "guru":
      return ["kelas", "kelasAkademik", "mapel", "guru", "pengawas", "jadwalNgawas", "soal", "jadwal", "tokens", "hasil", "konfig"];
    case "staff":
    default:
      return [...ALL_SYNC_KEYS];
  }
}

let firestoreStarted = false;
let firestoreReadOnlyMode = false;
const activeFirestoreUnsubs = new Map<string, Unsubscribe>();
const firestoreLoadedKeys = new Set<string>();

function detachAllFirestoreListeners() {
  activeFirestoreUnsubs.forEach((unsub) => {
    try {
      unsub();
    } catch {
      // ignore unsubscribe error
    }
  });
  activeFirestoreUnsubs.clear();
}

function isQuotaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code = (err as any)?.code ? String((err as any).code).toLowerCase() : "";
  return (
    code.includes("resource-exhausted") ||
    msg.includes("quota exceeded") ||
    msg.includes("resource-exhausted") ||
    msg.includes("resource exhausted")
  );
}

function isPermissionError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code = (err as any)?.code ? String((err as any).code).toLowerCase() : "";
  return (
    code.includes("permission-denied") ||
    msg.includes("missing or insufficient permissions") ||
    msg.includes("permission_denied")
  );
}

function ensureFirestoreInitialized(): boolean {
  if (!isFirebaseConfigured) return false;
  if (db) return true;
  try {
    const firebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    try {
      db = initializeFirestore(
        firebaseApp,
        {
          ignoreUndefinedProperties: true,
          localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      try {
        db = initializeFirestore(
          firebaseApp,
          { ignoreUndefinedProperties: true },
          firebaseConfig.firestoreDatabaseId
        );
      } catch {
        db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
      }
    }
    auth = getAuth(firebaseApp);

    // Startup Firestore connection validation
    getDocFromServer(doc(db, "test", "connection")).catch((error) => {
      if (error instanceof Error && error.message.includes("the client is offline")) {
        console.error("Please check your Firebase configuration.");
      }
    });
    return true;
  } catch (err) {
    console.warn("Gagal menginisialisasi Firebase SDK:", err);
    return false;
  }
}

function markFirestoreKeyLoaded(key: string) {
  firestoreLoadedKeys.add(key);
  const required = getRequiredKeysForMode(syncMode);
  const allRequiredReady = required.every((k) => firestoreLoadedKeys.has(k));
  if (!currentSyncStatus.cloudReady && allRequiredReady) {
    currentSyncStatus = { ...currentSyncStatus, cloudReady: true };
    notifySyncStatus();
  }
}

function subscribeCollectionListener(key: string, path: string) {
  if (!db || activeFirestoreUnsubs.has(key)) return;
  const unsub = onSnapshot(
    collection(db, path),
    (snapshot) => {
      if (activeProvider === "supabase") return;
      const fromCache = Boolean(snapshot.metadata?.fromCache);
      const items: any[] = [];
      snapshot.forEach((docSnap) => {
        if (!recentlyDeletedDocIds.has(docSnap.id)) {
          items.push({ id: docSnap.id, ...docSnap.data() });
        }
      });
      if (!fromCache) {
        egressStats.syncRequests++;
        recordEgressPayload(items);
      }
      // Never wipe local cache with empty offline cache while waiting for server snapshot
      if (fromCache && items.length === 0 && storage.get<any[]>(key, []).length > 0) {
        markFirestoreKeyLoaded(key);
        return;
      }
      if (mergeIncomingCollection(key, items)) {
        notifySync();
      }
      markFirestoreKeyLoaded(key);
    },
    (error) => {
      markFirestoreKeyLoaded(key);
      if (isQuotaError(error)) {
        currentSyncStatus = {
          ...currentSyncStatus,
          quotaExceeded: true,
          lastError: getFirestoreQuotaMessage(),
        };
        notifySyncStatus();
        return;
      }
      if (isPermissionError(error)) {
        currentSyncStatus = {
          ...currentSyncStatus,
          lastError: `Izin akses Firestore ditolak pada koleksi ${path}.`,
        };
        notifySyncStatus();
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
  activeFirestoreUnsubs.set(key, unsub);
}

function subscribeKonfigListener() {
  if (!db || activeFirestoreUnsubs.has("konfig")) return;
  const unsub = onSnapshot(
    doc(db, "konfigurasi", "sekolah"),
    (snapshot) => {
      if (activeProvider === "supabase") return;
      if (!snapshot.metadata?.fromCache && snapshot.exists()) {
        egressStats.syncRequests++;
        recordEgressPayload(snapshot.data());
      }
      if (snapshot.exists() && !isDocWriteProtected("konfig", "sekolah")) {
        const nextData = snapshot.data();
        const prevData = storage.has("konfig") ? storage.get("konfig", DEFAULT_KONFIGURASI) : null;
        if (stableStringify(prevData) !== stableStringify(nextData)) {
          storage.set("konfig", nextData, true);
        }
      }
      markFirestoreKeyLoaded("konfig");
    },
    (error) => {
      markFirestoreKeyLoaded("konfig");
      if (isQuotaError(error)) {
        currentSyncStatus = {
          ...currentSyncStatus,
          quotaExceeded: true,
          lastError: getFirestoreQuotaMessage(),
        };
        notifySyncStatus();
        return;
      }
      if (isPermissionError(error)) {
        currentSyncStatus = {
          ...currentSyncStatus,
          lastError: "Izin akses Firestore ditolak pada konfigurasi/sekolah.",
        };
        notifySyncStatus();
        handleFirestoreError(error, OperationType.GET, "konfigurasi/sekolah");
      }
    }
  );
  activeFirestoreUnsubs.set("konfig", unsub);
}

function attachScopedFirestoreListeners() {
  if (!db || activeProvider === "supabase") return;

  const desiredKeys = new Set(getRequiredKeysForMode(syncMode));

  // Always detach student-scoped listeners when rebinding (activeStudentNisn may change)
  for (const scopedKey of ["sessions", "hasil"]) {
    const existing = activeFirestoreUnsubs.get(scopedKey);
    if (existing) {
      existing();
      activeFirestoreUnsubs.delete(scopedKey);
    }
  }

  // Detach any collection listeners not needed by the current syncMode (drastically cuts egress!)
  Array.from(activeFirestoreUnsubs.keys()).forEach((k) => {
    if (!desiredKeys.has(k)) {
      activeFirestoreUnsubs.get(k)?.();
      activeFirestoreUnsubs.delete(k);
    }
  });

  // Attach master/config listeners needed in current syncMode
  for (const { key, path } of ALL_COLLECTION_DEFS) {
    if (desiredKeys.has(key)) {
      subscribeCollectionListener(key, path);
    }
  }
  if (desiredKeys.has("konfig")) {
    subscribeKonfigListener();
  }

  if (syncMode === "student" && activeStudentNisn) {
    const targetNisn = activeStudentNisn;
    const unsubSes = onSnapshot(
      doc(db, "sessions", targetNisn),
      (docSnap) => {
        if (activeProvider === "supabase") return;
        const fromCache = Boolean(docSnap.metadata?.fromCache);
        const existing = storage.get<SesiSiswa[]>("sessions", []).filter((s) => s.id === targetNisn);
        if (!fromCache && docSnap.exists()) {
          egressStats.syncRequests++;
          recordEgressPayload(docSnap.data());
        }
        if (fromCache && !docSnap.exists() && existing.length > 0) {
          markFirestoreKeyLoaded("sessions");
          return;
        }
        const remoteItems =
          docSnap.exists() && !recentlyDeletedDocIds.has(docSnap.id)
            ? [{ id: docSnap.id, ...docSnap.data() }]
            : [];
        if (mergeScopedStudentItems("sessions", remoteItems, (s) => s.id === targetNisn)) {
          notifySync();
        }
        markFirestoreKeyLoaded("sessions");
      },
      (error) => {
        markFirestoreKeyLoaded("sessions");
        if (isQuotaError(error)) {
          currentSyncStatus = {
            ...currentSyncStatus,
            quotaExceeded: true,
            lastError: getFirestoreQuotaMessage(),
          };
          notifySyncStatus();
          return;
        }
        if (isPermissionError(error)) {
          currentSyncStatus = {
            ...currentSyncStatus,
            lastError: `Izin akses Firestore ditolak pada sessions/${targetNisn}.`,
          };
          notifySyncStatus();
          handleFirestoreError(error, OperationType.GET, `sessions/${targetNisn}`);
        }
      }
    );
    activeFirestoreUnsubs.set("sessions", unsubSes);

    const unsubHas = onSnapshot(
      query(collection(db, "hasilUjian"), where("siswaNisn", "==", targetNisn)),
      (snapshot) => {
        if (activeProvider === "supabase") return;
        const fromCache = Boolean(snapshot.metadata?.fromCache);
        const items: any[] = [];
        snapshot.forEach((docSnap) => {
          if (!recentlyDeletedDocIds.has(docSnap.id)) {
            items.push({ id: docSnap.id, ...docSnap.data() });
          }
        });
        if (!fromCache) {
          egressStats.syncRequests++;
          recordEgressPayload(items);
        }
        const existingMine = storage.get<any[]>("hasil", []).filter((h) => h.siswaNisn === targetNisn);
        if (fromCache && items.length === 0 && existingMine.length > 0) {
          markFirestoreKeyLoaded("hasil");
          return;
        }
        if (mergeScopedStudentItems("hasil", items, (h) => h.siswaNisn === targetNisn)) {
          notifySync();
        }
        markFirestoreKeyLoaded("hasil");
      },
      (error) => {
        markFirestoreKeyLoaded("hasil");
        if (isQuotaError(error)) {
          currentSyncStatus = {
            ...currentSyncStatus,
            quotaExceeded: true,
            lastError: getFirestoreQuotaMessage(),
          };
          notifySyncStatus();
          return;
        }
        if (isPermissionError(error)) {
          currentSyncStatus = {
            ...currentSyncStatus,
            lastError: "Izin akses Firestore ditolak pada hasilUjian.",
          };
          notifySyncStatus();
          handleFirestoreError(error, OperationType.GET, "hasilUjian");
        }
      }
    );
    activeFirestoreUnsubs.set("hasil", unsubHas);
    return;
  }

  if (desiredKeys.has("sessions")) {
    subscribeCollectionListener("sessions", "sessions");
  }
  if (desiredKeys.has("hasil")) {
    subscribeCollectionListener("hasil", "hasilUjian");
  }
}

function startFirestoreEngine(options?: { readOnly?: boolean; reasonMessage?: string | null }) {
  if (getPreferredProvider() === "supabase" || activeProvider === "supabase") return;
  const readOnly = Boolean(options?.readOnly);
  firestoreReadOnlyMode = readOnly;
  activeProvider = readOnly ? "firestore-readonly" : "firestore";
  currentSyncStatus = {
    ...currentSyncStatus,
    provider: activeProvider,
    lastError: options?.reasonMessage ?? null,
    quotaExceeded: false,
  };
  notifySyncStatus();

  if (firestoreStarted) {
    attachScopedFirestoreListeners();
    return;
  }
  firestoreStarted = true;

  if (!ensureFirestoreInitialized()) {
    currentSyncStatus = { ...currentSyncStatus, cloudReady: true };
    notifySyncStatus();
    return;
  }

  try {
    attachScopedFirestoreListeners();
  } catch (err) {
    console.warn("Firestore sync init error:", err);
    currentSyncStatus = { ...currentSyncStatus, cloudReady: true };
    notifySyncStatus();
  }
}

async function writeFirestoreBatchOps(
  colPath: string,
  upserts: any[],
  deleteIds: string[]
): Promise<void> {
  if (!db) throw new Error("Firestore belum siap.");
  type BatchOp = { kind: "set"; id: string; data: any } | { kind: "delete"; id: string };
  const ops: BatchOp[] = [];
  for (const id of deleteIds) {
    if (id) ops.push({ kind: "delete", id: String(id) });
  }
  for (const item of upserts) {
    if (item && item.id) ops.push({ kind: "set", id: String(item.id), data: cleanPayload(item) });
  }
  if (ops.length === 0) return;

  const CHUNK_SIZE = 400; // Firestore writeBatch limit is 500
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const slice = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of slice) {
      const ref = doc(db, colPath, op.id);
      if (op.kind === "delete") {
        batch.delete(ref);
      } else {
        batch.set(ref, op.data);
      }
    }
    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionError(err)) {
        handleFirestoreError(err, OperationType.WRITE, colPath);
      }
      throw err;
    }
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
    // Only advertise cached version if we actually have cached items in local/memory storage
    if (clientTableVersions[k] && storage.has(k)) {
      parts.push(`${k}=${clientTableVersions[k]}`);
    }
  }
  return parts.length > 0 ? `&v=${encodeURIComponent(parts.join(","))}` : "";
}

async function apiRequest<T = any>(url: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options?.headers || {}),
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
        versions?: Record<string, string>;
        data: { jadwal?: any[]; tokens?: any[]; mySession: any | null; myHasil?: any[] };
      }>(`/api/db/bootstrap?scope=student&nisn=${encodeURIComponent(activeStudentNisn)}${verParam}${freshParam}`);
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
            (h) => h.siswaNisn === activeStudentNisn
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
          : "staff";
      const useSeparatePagedSoal = apiScope === "staff" || apiScope === "guru";
      const requiredKeys = getRequiredKeysForMode(syncMode);
      const verParam = bypassServerCache ? "" : buildVersionQueryParam(requiredKeys);
      const omitSoalParam = useSeparatePagedSoal ? "&omitSoal=1" : "";
      const res = await apiRequest<{
        ok: boolean;
        unchanged?: boolean;
        versions?: Record<string, string>;
        data: Record<string, any>;
      }>(`/api/db/bootstrap?scope=${apiScope}${verParam}${omitSoalParam}${freshParam}`);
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

      // Safety guard: if connecting to a brand-new empty Supabase DB while this device still holds
      // local cached school data, keep local cache intact so Admin can migrate/push it safely.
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

// ------------------------------------------------------------------------
// UNIFIED READ/WRITE BACKEND OPERATIONS (SUPABASE OR FIRESTORE)
// ------------------------------------------------------------------------

export function setSyncMode(mode: SyncMode, studentNisn?: string) {
  const nextNisn = mode === "student" && studentNisn ? studentNisn.trim() : "";
  const changed = syncMode !== mode || activeStudentNisn !== nextNisn;
  syncMode = mode;
  activeStudentNisn = nextNisn;
  if (!changed) return;

  if (activeProvider === "firestore" || activeProvider === "firestore-readonly") {
    attachScopedFirestoreListeners();
  } else if (activeProvider === "supabase") {
    fetchSupabaseBootstrap(false, false);
  }
}

const loadedMapelSoalTimestamps = new Map<string, number>();

/**
 * Loads questions ONLY for a single exam subject (mapelId) to eliminate multi-megabyte full-bank downloads across 350 student devices.
 */
export async function loadSoalForMapel(mapelId: string, forceRefresh = false): Promise<Soal[]> {
  const cleanId = (mapelId || "").trim();
  if (!cleanId) return getDB.soal();

  const existingForMapel = getDB.soal().filter((s) => s.mapelId === cleanId);
  const lastLoaded = loadedMapelSoalTimestamps.get(cleanId) || 0;
  // Use cached subject questions if already loaded within 10 minutes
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
    } else if ((activeProvider === "firestore" || activeProvider === "firestore-readonly") && db) {
      const snap = await getDocs(query(collection(db, "soal"), where("mapelId", "==", cleanId)));
      const items: Soal[] = [];
      snap.forEach((d) => {
        if (!recentlyDeletedDocIds.has(d.id)) {
          items.push({ id: d.id, ...(d.data() as any) });
        }
      });
      egressStats.syncRequests++;
      recordEgressPayload(items);
      loadedMapelSoalTimestamps.set(cleanId, Date.now());
      if (mergeScopedStudentItems("soal", items, (s) => s.mapelId === cleanId)) {
        notifySync();
      }
      return items;
    }
  } catch (err) {
    console.warn(`Gagal memuat soal khusus mapel ${cleanId}:`, err);
  }
  return existingForMapel;
}

export async function forceSyncNow(): Promise<boolean> {
  if (supabaseFallbackReason && getPreferredProvider() !== "firestore") {
    await probeBackendProvider(0);
    if (activeProvider === "supabase") {
      return !currentSyncStatus.lastError;
    }
  }
  if (activeProvider === "supabase") {
    await fetchSupabaseBootstrap(false, true);
    return !currentSyncStatus.lastError;
  }
  if ((activeProvider === "firestore" || activeProvider === "firestore-readonly") && db) {
    try {
      let changed = false;
      const desired = new Set(getRequiredKeysForMode(syncMode));

      await Promise.all(
        ALL_COLLECTION_DEFS.filter((c) => desired.has(c.key)).map(async ({ key, path }) => {
          const snap = await getDocsFromServer(collection(db, path));
          const items: any[] = [];
          snap.forEach((d) => {
            if (!recentlyDeletedDocIds.has(d.id)) items.push({ id: d.id, ...d.data() });
          });
          egressStats.syncRequests++;
          recordEgressPayload(items);
          if (mergeIncomingCollection(key, items)) changed = true;
        })
      );

      if (syncMode === "student" && activeStudentNisn) {
        const sesSnap = await getDocFromServer(doc(db, "sessions", activeStudentNisn));
        const sesArr =
          sesSnap.exists() && !recentlyDeletedDocIds.has(sesSnap.id)
            ? [{ id: sesSnap.id, ...sesSnap.data() }]
            : [];
        recordEgressPayload(sesArr);
        if (mergeScopedStudentItems("sessions", sesArr, (s) => s.id === activeStudentNisn)) changed = true;

        const hasilSnap = await getDocsFromServer(
          query(collection(db, "hasilUjian"), where("siswaNisn", "==", activeStudentNisn))
        );
        const hasilItems: any[] = [];
        hasilSnap.forEach((d) => {
          if (!recentlyDeletedDocIds.has(d.id)) hasilItems.push({ id: d.id, ...d.data() });
        });
        recordEgressPayload(hasilItems);
        if (mergeScopedStudentItems("hasil", hasilItems, (h) => h.siswaNisn === activeStudentNisn)) {
          changed = true;
        }
      } else {
        if (desired.has("sessions")) {
          const sesSnap = await getDocsFromServer(collection(db, "sessions"));
          const sesItems: any[] = [];
          sesSnap.forEach((d) => {
            if (!recentlyDeletedDocIds.has(d.id)) sesItems.push({ id: d.id, ...d.data() });
          });
          recordEgressPayload(sesItems);
          if (mergeIncomingCollection("sessions", sesItems)) changed = true;
        }
        if (desired.has("hasil")) {
          const hasilSnap = await getDocsFromServer(collection(db, "hasilUjian"));
          const hasilItems: any[] = [];
          hasilSnap.forEach((d) => {
            if (!recentlyDeletedDocIds.has(d.id)) hasilItems.push({ id: d.id, ...d.data() });
          });
          recordEgressPayload(hasilItems);
          if (mergeIncomingCollection("hasil", hasilItems)) changed = true;
        }
      }

      if (desired.has("konfig")) {
        const kSnap = await getDocFromServer(doc(db, "konfigurasi", "sekolah"));
        if (kSnap.exists() && !isDocWriteProtected("konfig", "sekolah")) {
          const nextData = kSnap.data();
          recordEgressPayload(nextData);
          const prevData = storage.has("konfig") ? storage.get("konfig", DEFAULT_KONFIGURASI) : null;
          if (stableStringify(prevData) !== stableStringify(nextData)) {
            storage.set("konfig", nextData, false);
            changed = true;
          }
        }
      }

      currentSyncStatus = {
        ...currentSyncStatus,
        cloudReady: true,
        lastSavedAt: Date.now(),
        lastError: null,
        quotaExceeded: false,
      };
      notifySyncStatus();
      if (changed) notifySync();
      return true;
    } catch (err: any) {
      const quota = isQuotaError(err);
      currentSyncStatus = {
        ...currentSyncStatus,
        quotaExceeded: quota,
        lastError: quota
          ? getFirestoreQuotaMessage()
          : `Gagal menyinkronkan ulang Firestore: ${err?.message || err}`,
      };
      notifySyncStatus();
      return false;
    }
  }
  return false;
}

async function syncArrayToBackend(storageKey: string, newItems: any[], prevItems?: any[]) {
  if (activeProvider !== "supabase" && activeProvider !== "firestore") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError:
        currentSyncStatus.lastError ||
        "Database belum terhubung untuk menulis data. Periksa konfigurasi database.",
      quotaExceeded: false,
    };
    notifySyncStatus();
    return;
  }

  return enqueueCollectionWrite(storageKey, async () => {
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: currentSyncStatus.pendingCount + 1,
      lastError: null,
    };
    notifySyncStatus();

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

    try {
      if (cleanedItems.length === 0) {
        if (activeProvider === "supabase") {
          await apiRequest(`/api/db/collection/${storageKey}`, { method: "DELETE" });
        } else {
          await deleteAllFirestoreDocs(storageKey);
        }
        currentSyncStatus = {
          ...currentSyncStatus,
          pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
          lastSavedAt: Date.now(),
          lastError: null,
          quotaExceeded: false,
        };
        notifySyncStatus();
        return;
      }

      const changedItems = cleanedItems.filter((item: any) => {
        const prevDoc = oldMap.get(item.id);
        if (!prevDoc) return true;
        return stableStringify(prevDoc) !== stableStringify(item);
      });

      const itemsToWrite = oldItems.length === 0 && changedItems.length === 0 ? cleanedItems : changedItems;

      if (oldDeletedIds.length === 0 && itemsToWrite.length === 0) {
        currentSyncStatus = {
          ...currentSyncStatus,
          pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
          lastSavedAt: Date.now(),
          lastError: null,
        };
        notifySyncStatus();
        return;
      }

      itemsToWrite.forEach((item: any) => markDocWriteInFlight(storageKey, item.id));
      try {
        if (activeProvider === "supabase") {
          await apiRequest(`/api/db/collection/${storageKey}`, {
            method: "PUT",
            body: JSON.stringify({
              upserts: itemsToWrite,
              deleteIds: oldDeletedIds,
            }),
          });
        } else {
          const colPath = FIRESTORE_PATHS[storageKey] || storageKey;
          await writeFirestoreBatchOps(colPath, itemsToWrite, oldDeletedIds);
        }
      } finally {
        itemsToWrite.forEach((item: any) => clearDocWriteInFlight(storageKey, item.id));
      }

      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        lastSavedAt: Date.now(),
        lastError: null,
        quotaExceeded: false,
      };
      notifySyncStatus();
    } catch (err: any) {
      const quota = isQuotaError(err);
      const providerLabel = activeProvider === "supabase" ? "Supabase" : "Firestore";
      console.warn(`Gagal menyimpan '${storageKey}' ke ${providerLabel}:`, err?.message || err);
      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        quotaExceeded: quota,
        lastError: quota
          ? `Kuota tulis harian ${providerLabel} habis (${storageKey}).`
          : `Gagal menyimpan ke server ${providerLabel} (${storageKey}): ${err?.message || err}`,
      };
      notifySyncStatus();
    }
  });
}

async function syncSingleDocToBackend(storageKey: string, docId: string, data: any): Promise<boolean> {
  if (activeProvider !== "supabase" && activeProvider !== "firestore") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError:
        currentSyncStatus.lastError ||
        "Database belum terhubung untuk menulis dokumen.",
      quotaExceeded: false,
    };
    notifySyncStatus();
    return false;
  }

  return enqueueCollectionWrite(`${storageKey}::${docId}`, async () => {
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: currentSyncStatus.pendingCount + 1,
      lastError: null,
    };
    notifySyncStatus();
    markDocWriteInFlight(storageKey, docId);

    const cleaned = cleanPayload(data);
    try {
      if (activeProvider === "supabase") {
        await apiRequest(`/api/db/doc/${storageKey}/${encodeURIComponent(docId)}`, {
          method: "PUT",
          body: JSON.stringify({ item: cleaned }),
        });
      } else {
        const colPath = FIRESTORE_PATHS[storageKey] || storageKey;
        try {
          await setDoc(doc(db, colPath, docId), cleaned);
        } catch (err) {
          if (isPermissionError(err)) {
            handleFirestoreError(err, OperationType.WRITE, `${colPath}/${docId}`);
          }
          throw err;
        }
      }
      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        lastSavedAt: Date.now(),
        lastError: null,
        quotaExceeded: false,
      };
      notifySyncStatus();
      return true;
    } catch (err: any) {
      const quota = isQuotaError(err);
      const providerLabel = activeProvider === "supabase" ? "Supabase" : "Firestore";
      console.warn(`Gagal menyimpan dokumen ${storageKey}/${docId} ke ${providerLabel}:`, err?.message || err);
      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        quotaExceeded: quota,
        lastError: quota
          ? `Kuota tulis harian ${providerLabel} habis (${storageKey}).`
          : `Gagal menyimpan ke server ${providerLabel} (${storageKey}): ${err?.message || err}`,
      };
      notifySyncStatus();
      return false;
    } finally {
      clearDocWriteInFlight(storageKey, docId);
    }
  });
}

const lastSyncedSessionHashes = new Map<string, string>();

// Atomic student session upsert: updates cache + single doc sessions/{nisn} without colliding with other 349 students
export async function syncSingleSession(session: SesiSiswa): Promise<void> {
  if (!session || !session.id) return;
  const cleaned = cleanPayload(session);
  updateLocalSessionCache(cleaned);
  // Deduplicate identical consecutive remote writes (saves Firestore & Supabase writes/egress)
  const { lastUpdated: _ignoredTs, ...comparable } = cleaned as any;
  const comparableHash = stableStringify(comparable);
  if (lastSyncedSessionHashes.get(cleaned.id) === comparableHash) {
    egressStats.writesDeduplicated++;
    return;
  }
  const ok = await syncSingleDocToBackend("sessions", cleaned.id, cleaned);
  if (ok) {
    lastSyncedSessionHashes.set(cleaned.id, comparableHash);
  }
}

// Atomic exam result upsert: safely replaces only this student+mapel result without risking other students' results
async function upsertHasilRecord(record: HasilUjian, replaceIds: string[] = []): Promise<void> {
  if (!record || !record.id) return;
  const cleaned = cleanPayload(record);
  const replaceSet = new Set(replaceIds.filter((id) => id && id !== cleaned.id));

  const current = storage.get<HasilUjian[]>("hasil", []);
  const filtered = current.filter((h) => {
    if (!h || !h.id) return false;
    if (h.id === cleaned.id || replaceSet.has(h.id)) return false;
    const sameStudent =
      (h.siswaNisn && cleaned.siswaNisn && h.siswaNisn === cleaned.siswaNisn) ||
      ((h.siswaNama || "").trim().toLowerCase() === (cleaned.siswaNama || "").trim().toLowerCase());
    const sameMapel =
      (h.mapelId && cleaned.mapelId && h.mapelId === cleaned.mapelId) ||
      ((h.mapelNama || "").trim().toLowerCase() === (cleaned.mapelNama || "").trim().toLowerCase());
    if (sameStudent && sameMapel) {
      replaceSet.add(h.id);
      return false;
    }
    return true;
  });

  replaceSet.forEach((id) => markDocAsDeleted(id));
  storage.set("hasil", [...filtered, cleaned], true);

  await syncSingleDocToBackend("hasil", cleaned.id, cleaned);
  for (const oldId of replaceSet) {
    await deleteSingleDocFromBackend("hasil", oldId, true);
  }
}

async function deleteAllFirestoreDocs(storageKey: string): Promise<void> {
  if (!db) throw new Error("Firestore belum siap.");
  const colPath = FIRESTORE_PATHS[storageKey] || storageKey;
  let snap;
  try {
    snap = await getDocs(collection(db, colPath));
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
    throw err;
  }
  const refs = snap.docs.map((d) => {
    markDocAsDeleted(d.id);
    return d.ref;
  });
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    refs.slice(i, i + CHUNK_SIZE).forEach((r) => batch.delete(r));
    try {
      await batch.commit();
    } catch (err) {
      if (isPermissionError(err)) {
        handleFirestoreError(err, OperationType.DELETE, colPath);
      }
      throw err;
    }
  }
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

  if (activeProvider !== "supabase" && activeProvider !== "firestore") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError:
        currentSyncStatus.lastError || "Database belum terhubung untuk menghapus dokumen.",
    };
    notifySyncStatus();
    return false;
  }

  currentSyncStatus = {
    ...currentSyncStatus,
    pendingCount: currentSyncStatus.pendingCount + 1,
    lastError: null,
  };
  notifySyncStatus();

  try {
    if (activeProvider === "supabase") {
      await apiRequest(`/api/db/doc/${storageKey}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } else {
      const colPath = FIRESTORE_PATHS[storageKey] || storageKey;
      try {
        await deleteDoc(doc(db, colPath, id));
      } catch (err) {
        if (isPermissionError(err)) {
          handleFirestoreError(err, OperationType.DELETE, `${colPath}/${id}`);
        }
        throw err;
      }
    }
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      lastSavedAt: Date.now(),
      lastError: null,
      quotaExceeded: false,
    };
    notifySyncStatus();
    return true;
  } catch (err: any) {
    const quota = isQuotaError(err);
    const providerLabel = activeProvider === "supabase" ? "Supabase" : "Firestore";
    console.warn(`Gagal menghapus ${storageKey}/${id} di ${providerLabel}:`, err?.message || err);
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      quotaExceeded: quota,
      lastError: `Gagal menghapus di server ${providerLabel} (${storageKey}): ${err?.message || err}`,
    };
    notifySyncStatus();
    return false;
  }
}

async function deleteAllDocsFromBackend(storageKey: string): Promise<boolean> {
  const existing = storage.get<any[]>(storageKey, []);
  existing.forEach((item) => item?.id && markDocAsDeleted(item.id));
  storage.set(storageKey, []);

  if (activeProvider !== "supabase" && activeProvider !== "firestore") {
    currentSyncStatus = {
      ...currentSyncStatus,
      lastError:
        currentSyncStatus.lastError || "Database belum terhubung untuk menghapus data.",
    };
    notifySyncStatus();
    return false;
  }

  currentSyncStatus = {
    ...currentSyncStatus,
    pendingCount: currentSyncStatus.pendingCount + 1,
    lastError: null,
  };
  notifySyncStatus();

  try {
    if (activeProvider === "supabase") {
      await apiRequest(`/api/db/collection/${storageKey}`, { method: "DELETE" });
    } else {
      await deleteAllFirestoreDocs(storageKey);
    }
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      lastSavedAt: Date.now(),
      lastError: null,
      quotaExceeded: false,
    };
    notifySyncStatus();
    return true;
  } catch (err: any) {
    const quota = isQuotaError(err);
    const providerLabel = activeProvider === "supabase" ? "Supabase" : "Firestore";
    console.warn(`Gagal mengosongkan ${storageKey} di ${providerLabel}:`, err?.message || err);
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      quotaExceeded: quota,
      lastError: `Gagal menghapus data di server ${providerLabel} (${storageKey}): ${err?.message || err}`,
    };
    notifySyncStatus();
    return false;
  }
}

// ------------------------------------------------------------------------
// INITIAL PROBE & PROVIDER SWITCHER: SUPABASE (DELTA) OR CLOUD FIRESTORE
// ------------------------------------------------------------------------

let supabasePollStarted = false;

function getPollDelayMs(): number {
  switch (syncMode) {
    case "portal-login":
    case "student-login":
      return 30000;
    case "student":
      return 15000;
    case "guru":
      return 20000;
    case "staff":
    default:
      return 12000;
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

export async function setPreferredProvider(pref: ProviderPreference): Promise<void> {
  try {
    localStorage.setItem(PREFERRED_PROVIDER_STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }

  if (pref === "firestore") {
    activeProvider = "unconfigured";
    currentSyncStatus = { ...currentSyncStatus, cloudReady: false, lastError: null };
    notifySyncStatus();
    startFirestoreEngine({ readOnly: false, reasonMessage: null });
    return;
  }

  detachAllFirestoreListeners();
  firestoreStarted = false;
  firestoreLoadedKeys.clear();
  activeProvider = "unconfigured";
  currentSyncStatus = { ...currentSyncStatus, cloudReady: false, lastError: null, provider: "unconfigured" };
  notifySyncStatus();
  await probeBackendProvider(0);
}

/**
 * Safely uploads all locally cached data (or restored JSON backup) into the currently active database.
 */
export async function pushAllLocalDataToActiveBackend(): Promise<{
  ok: boolean;
  uploadedCollections: number;
  totalDocs: number;
  error?: string;
}> {
  if (activeProvider !== "firestore" && activeProvider !== "supabase") {
    return {
      ok: false,
      uploadedCollections: 0,
      totalDocs: 0,
      error: "Database belum terhubung. Tunggu koneksi aktif terlebih dahulu.",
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

  try {
    currentSyncStatus = { ...currentSyncStatus, pendingCount: currentSyncStatus.pendingCount + 1, lastError: null };
    notifySyncStatus();

    for (const entry of listEntries) {
      const cleaned = (entry.items || []).map((i) => cleanPayload(i)).filter((i) => Boolean(i && i.id));
      if (cleaned.length === 0) continue;

      if (activeProvider === "supabase") {
        await apiRequest(`/api/db/collection/${entry.key}`, {
          method: "PUT",
          body: JSON.stringify({ upserts: cleaned, deleteIds: [] }),
        });
      } else {
        const colPath = FIRESTORE_PATHS[entry.key] || entry.key;
        await writeFirestoreBatchOps(colPath, cleaned, []);
      }
      uploadedCollections++;
      totalDocs += cleaned.length;
    }

    const konfig = cleanPayload(getDB.konfig());
    if (activeProvider === "supabase") {
      await apiRequest(`/api/db/doc/konfig/sekolah`, {
        method: "PUT",
        body: JSON.stringify({ item: konfig }),
      });
    } else if (db) {
      await setDoc(doc(db, "konfigurasi", "sekolah"), konfig);
    }
    uploadedCollections++;
    totalDocs++;

    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      lastSavedAt: Date.now(),
      lastError: null,
    };
    notifySyncStatus();
    return { ok: true, uploadedCollections, totalDocs };
  } catch (err: any) {
    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
      lastError: err?.message || String(err),
    };
    notifySyncStatus();
    return { ok: false, uploadedCollections, totalDocs, error: err?.message || String(err) };
  }
}

async function probeBackendProvider(retryCount = 0): Promise<void> {
  if (typeof window === "undefined") return;

  // Allow user/env to force Cloud Firestore directly without waiting on Supabase probes
  if (getPreferredProvider() === "firestore") {
    startFirestoreEngine({ readOnly: false, reasonMessage: null });
    return;
  }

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
      if (getPreferredProvider() === "supabase") {
        detachAllFirestoreListeners();
        activeProvider = "supabase";
        currentSyncStatus = {
          ...currentSyncStatus,
          cloudReady: true,
          provider: "supabase",
          quotaExceeded: false,
          lastError:
            "Endpoint server /api/db/health tidak merespons JSON. Mode Hanya-Supabase aktif (Firestore dinonaktifkan).",
        };
        notifySyncStatus();
        return;
      }
      startFirestoreEngine({ readOnly: false, reasonMessage: null });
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

    if (health.provider === "firestore") {
      supabaseFallbackReason = null;
      startFirestoreEngine({ readOnly: false, reasonMessage: null });
      return;
    }

    if (health.provider === "supabase" && health.configured && health.ok) {
      supabaseFallbackReason = null;
      detachAllFirestoreListeners();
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

    if (health.provider === "supabase" && !health.ok) {
      supabaseFallbackReason = health.message || "Timeout menghubungi server Supabase";
      if (getPreferredProvider() === "supabase") {
        detachAllFirestoreListeners();
        activeProvider = "supabase";
        currentSyncStatus = {
          ...currentSyncStatus,
          cloudReady: true,
          provider: "supabase",
          quotaExceeded: false,
          lastError: `Supabase${activeSupabaseHost ? ` (${activeSupabaseHost})` : ""} belum merespons (${supabaseFallbackReason}). Mode hanya-Supabase aktif; Firestore dinonaktifkan agar kuota aman.`,
        };
        notifySyncStatus();
        startSupabasePollingLoop();
        return;
      }
      console.warn("Supabase tidak aktif, beralih penuh ke Cloud Firestore:", health.message);
      startFirestoreEngine({ readOnly: false, reasonMessage: supabaseFallbackReason });
      return;
    }

    supabaseFallbackReason = null;
    if (getPreferredProvider() === "supabase") {
      detachAllFirestoreListeners();
      activeProvider = "supabase";
      currentSyncStatus = {
        ...currentSyncStatus,
        cloudReady: true,
        provider: "supabase",
        quotaExceeded: false,
        lastError: "Supabase belum terkonfigurasi. Tambahkan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Secrets/Vercel.",
      };
      notifySyncStatus();
      return;
    }
    startFirestoreEngine({ readOnly: false, reasonMessage: null });
  } catch {
    if (retryCount < 1) {
      setTimeout(() => {
        if (activeProvider === "unconfigured") {
          probeBackendProvider(retryCount + 1);
        }
      }, 1500);
      return;
    }
    if (getPreferredProvider() === "supabase") {
      detachAllFirestoreListeners();
      activeProvider = "supabase";
      currentSyncStatus = {
        ...currentSyncStatus,
        cloudReady: true,
        provider: "supabase",
        quotaExceeded: false,
        lastError:
          "Server Supabase belum merespons. Mode hanya-Supabase aktif (Firestore tetap nonaktif); klik Sinkronkan Ulang setelah Supabase siap.",
      };
      notifySyncStatus();
      startSupabasePollingLoop();
      return;
    }
    startFirestoreEngine({ readOnly: false, reasonMessage: null });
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
    if (activeProvider === "supabase") {
      await apiRequest(`/api/db/collection/${entry.key}`, {
        method: "PUT",
        body: JSON.stringify({ items: cleanPayload(entry.items) }),
      });
    } else if (activeProvider === "firestore") {
      const colPath = FIRESTORE_PATHS[entry.key] || entry.key;
      await deleteAllFirestoreDocs(entry.key);
      await writeFirestoreBatchOps(colPath, entry.items, []);
    }
  }

  storage.set("konfig", DEFAULT_KONFIGURASI);
  if (activeProvider === "supabase") {
    await apiRequest(`/api/db/doc/konfig/sekolah`, {
      method: "PUT",
      body: JSON.stringify({ item: cleanPayload(DEFAULT_KONFIGURASI) }),
    });
  } else if (activeProvider === "firestore") {
    await setDoc(doc(db, "konfigurasi", "sekolah"), cleanPayload(DEFAULT_KONFIGURASI));
  }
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
  upsertHasil: (record: HasilUjian, replaceIds?: string[]) => upsertHasilRecord(record, replaceIds),
  konfig: (val: any) => {
    const res = storage.set("konfig", val);
    syncSingleDocToBackend("konfig", "sekolah", val);
    return res;
  },

  deleteSession: (id: string) => deleteSingleDocFromBackend("sessions", id),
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

    if (activeProvider !== "supabase" && activeProvider !== "firestore") {
      currentSyncStatus = {
        ...currentSyncStatus,
        lastError: currentSyncStatus.lastError || "Database belum terhubung.",
      };
      notifySyncStatus();
      return false;
    }

    currentSyncStatus = {
      ...currentSyncStatus,
      pendingCount: currentSyncStatus.pendingCount + 1,
      lastError: null,
    };
    notifySyncStatus();
    try {
      if (activeProvider === "supabase") {
        await apiRequest(`/api/db/doc/hasil/batch-delete`, {
          method: "POST",
          body: JSON.stringify({ ids }),
        });
      } else {
        await writeFirestoreBatchOps("hasilUjian", [], ids);
      }
      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        lastSavedAt: Date.now(),
        lastError: null,
      };
      notifySyncStatus();
      return true;
    } catch (err: any) {
      const providerLabel = activeProvider === "supabase" ? "Supabase" : "Firestore";
      currentSyncStatus = {
        ...currentSyncStatus,
        pendingCount: Math.max(0, currentSyncStatus.pendingCount - 1),
        lastError: `Gagal menghapus hasil di ${providerLabel}: ${err?.message || err}`,
      };
      notifySyncStatus();
      return false;
    }
  },
  deleteAllHasil: () => deleteAllDocsFromBackend("hasil"),
};
