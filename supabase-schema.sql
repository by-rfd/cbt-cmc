-- =====================================================================
-- SKRIP SQL SETUP SUPABASE BARU - CBT MTs. AL-MA'SUM II CIMUNCANG
-- Jalankan sekali di Supabase -> SQL Editor -> New Query -> Run
-- Semua 13 tabel diamankan dengan RLS (hanya diakses server /api/db via service_role)
-- dan dilengkapi indeks agar query delta hemat egress & super cepat.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.kelas (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.kelas_akademik (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.mapel (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.siswa (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.guru (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pengawas (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jadwal_ngawas (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.soal (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jadwal_ujian (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.token_ujian (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.hasil_ujian (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.konfigurasi (
  id TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Aktifkan Row Level Security (RLS) pada semua tabel (akses publik/anon tetap ditolak)
ALTER TABLE public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kelas_akademik ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mapel ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siswa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guru ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengawas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jadwal_ngawas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jadwal_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.token_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hasil_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.konfigurasi ENABLE ROW LEVEL SECURITY;

-- Berikan izin tabel & policy khusus role service_role (server proxy /api/db)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE
  public.kelas,
  public.kelas_akademik,
  public.mapel,
  public.siswa,
  public.guru,
  public.pengawas,
  public.jadwal_ngawas,
  public.soal,
  public.jadwal_ujian,
  public.token_ujian,
  public.sessions,
  public.hasil_ujian,
  public.konfigurasi
TO service_role;

-- Indeks untuk pengecekan versi delta (0-byte payload) & filter hemat egress
CREATE INDEX IF NOT EXISTS idx_kelas_updated ON public.kelas (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_kelas_akademik_updated ON public.kelas_akademik (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_mapel_updated ON public.mapel (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_siswa_updated ON public.siswa (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_guru_updated ON public.guru (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_pengawas_updated ON public.pengawas (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_jadwal_ngawas_updated ON public.jadwal_ngawas (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_soal_updated ON public.soal (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_soal_mapel ON public.soal ((payload->>'mapelId'));
CREATE INDEX IF NOT EXISTS idx_jadwal_ujian_updated ON public.jadwal_ujian (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_token_ujian_updated ON public.token_ujian (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_updated ON public.sessions (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_hasil_ujian_updated ON public.hasil_ujian (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_hasil_siswa_nisn ON public.hasil_ujian ((payload->>'siswaNisn'));
CREATE INDEX IF NOT EXISTS idx_konfigurasi_updated ON public.konfigurasi (updated_at DESC);
