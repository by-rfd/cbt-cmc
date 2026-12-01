import React, { useMemo, useState } from "react";
import { CheckCircle2, XCircle, MinusCircle, X, FileText } from "lucide-react";
import type { HasilUjian, JawabanDetailItem, SesiSiswa, Soal } from "../types";
import { isSameStudentIdentity } from "../firebaseConfig";
import RichMathText from "./RichMathText";

interface DetailJawabanModalProps {
  hasil: HasilUjian | null;
  allSoal: Soal[];
  allSessions?: SesiSiswa[];
  onClose: () => void;
}

export default function DetailJawabanModal({
  hasil,
  allSoal,
  allSessions = [],
  onClose,
}: DetailJawabanModalProps) {
  const [filterMode, setFilterMode] = useState<"all" | "benar" | "salah" | "kosong">("all");

  const soalMap = useMemo(() => new Map(allSoal.map((q) => [q.id, q])), [allSoal]);

  const resolvedDetails = useMemo<JawabanDetailItem[]>(() => {
    if (!hasil) return [];
    if (Array.isArray(hasil.jawabanDetail) && hasil.jawabanDetail.length > 0) {
      return hasil.jawabanDetail;
    }

    // Legacy fallback: reconstruct from matching SesiSiswa if available
    const matchedSes = allSessions.find((s) => {
      const sameStu = isSameStudentIdentity(
        { nisn: s.id, nama: s.siswaNama, kelas: s.siswaKelas },
        { nisn: hasil.siswaNisn, nama: hasil.siswaNama, kelas: hasil.siswaKelas }
      );
      if (!sameStu) return false;
      if (hasil.jadwalId && s.jadwalId && hasil.jadwalId !== s.jadwalId) return false;
      const sameMapel =
        (hasil.mapelId && s.mapelId && hasil.mapelId === s.mapelId) ||
        ((hasil.mapelNama || "").trim().toLowerCase() === (s.mapelNama || "").trim().toLowerCase());
      return sameMapel;
    });

    if (!matchedSes || !matchedSes.questionIds || matchedSes.questionIds.length === 0) {
      return [];
    }

    const ansMap = matchedSes.jawabanSiswa || {};
    return matchedSes.questionIds.map((qId, idx) => {
      const q = soalMap.get(qId);
      const ans = (ansMap[idx] || "").toString().trim().toUpperCase();
      const kunci = q?.kunci || "-";
      return {
        soalId: qId,
        nomor: idx + 1,
        jawaban: ans,
        kunci,
        benar: Boolean(ans && q && ans === q.kunci),
      };
    });
  }, [hasil, allSessions, soalMap]);

  if (!hasil) return null;

  const totalKosong = resolvedDetails.filter((d) => !d.jawaban).length;
  const filteredItems = resolvedDetails.filter((d) => {
    if (filterMode === "benar") return d.benar;
    if (filterMode === "salah") return !d.benar && Boolean(d.jawaban);
    if (filterMode === "kosong") return !d.jawaban;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs">
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-left">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-[#0666AE] text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                <FileText size={11} />
                Detail Jawaban Siswa
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                {hasil.mapelNama}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-800 truncate">{hasil.siswaNama}</h3>
            <p className="text-[11px] text-slate-500 font-semibold">
              NISN: <span className="font-mono text-slate-700">{hasil.siswaNisn || "-"}</span> • Kelas:{" "}
              <span className="text-slate-700">{hasil.siswaKelas}</span> • Selesai:{" "}
              <span className="text-slate-700">{hasil.tanggalSelesai}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 cursor-pointer transition shrink-0"
            title="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Summary & Filters */}
        <div className="p-3 sm:px-5 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-[#0666AE] font-black">
              Nilai: {hasil.nilai}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              Benar: {hasil.benar}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold">
              Salah: {Math.max(0, (hasil.salah || 0) - totalKosong)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 font-bold">
              Kosong: {totalKosong}
            </span>
          </div>

          {resolvedDetails.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                  filterMode === "all"
                    ? "bg-slate-800 text-white border-slate-800"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                Semua ({resolvedDetails.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("benar")}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                  filterMode === "benar"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                }`}
              >
                Benar ({resolvedDetails.filter((d) => d.benar).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("salah")}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                  filterMode === "salah"
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                }`}
              >
                Salah ({resolvedDetails.filter((d) => !d.benar && Boolean(d.jawaban)).length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("kosong")}
                className={`px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                  filterMode === "kosong"
                    ? "bg-slate-600 text-white border-slate-600"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                Kosong ({totalKosong})
              </button>
            </div>
          )}
        </div>

        {/* Question Breakdown List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/60">
          {resolvedDetails.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-500 space-y-1.5">
              <p className="font-extrabold text-slate-700">Rincian Jawaban Per Nomor Belum Tersedia</p>
              <p>
                Data nilai ini berasal dari pengerjaan sebelum pembaruan pencatatan rincian per nomor. Ujian baru akan otomatis menyimpan rincian benar/salah nomor 1 s.d. selesai.
              </p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-400 italic">
              Tidak ada nomor soal pada kategori filter ini.
            </div>
          ) : (
            filteredItems.map((item) => {
              const q = soalMap.get(item.soalId);
              const isBlank = !item.jawaban;
              const studentOptText = q && item.jawaban ? (q.opsi as any)?.[item.jawaban] : "";
              const keyOptText = q && item.kunci ? (q.opsi as any)?.[item.kunci] : "";

              return (
                <div
                  key={`${item.nomor}_${item.soalId}`}
                  className={`p-3.5 rounded-xl border bg-white space-y-2 shadow-2xs ${
                    item.benar
                      ? "border-emerald-200"
                      : isBlank
                      ? "border-slate-200"
                      : "border-rose-200"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-800 font-mono font-black text-xs border border-slate-200">
                        No. {item.nomor}
                      </span>
                      {item.benar ? (
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black inline-flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          BENAR
                        </span>
                      ) : isBlank ? (
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-black inline-flex items-center gap-1">
                          <MinusCircle size={12} />
                          KOSONG
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-700 text-[10px] font-black inline-flex items-center gap-1">
                          <XCircle size={12} />
                          SALAH
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono font-bold">
                      <span
                        className={`px-2 py-0.5 rounded border ${
                          item.benar
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : isBlank
                            ? "bg-slate-50 text-slate-500 border-slate-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        Jawab: {item.jawaban || "-"}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-sky-50 text-[#0666AE] border border-sky-200">
                        Kunci: {item.kunci}
                      </span>
                    </div>
                  </div>

                  {q && (
                    <div className="pt-1 border-t border-slate-100 space-y-1.5 text-xs text-slate-700">
                      <RichMathText text={q.teks} />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                        <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="font-bold text-slate-500 block text-[10px]">
                            Pilihan Siswa ({item.jawaban || "Kosong"}):
                          </span>
                          {studentOptText ? (
                            <RichMathText text={studentOptText} />
                          ) : (
                            <span className="italic text-slate-400">Tidak dijawab</span>
                          )}
                        </div>
                        <div className="p-2 rounded-lg bg-emerald-50/40 border border-emerald-200/70">
                          <span className="font-bold text-emerald-700 block text-[10px]">
                            Kunci Benar ({item.kunci}):
                          </span>
                          {keyOptText ? (
                            <RichMathText text={keyOptText} />
                          ) : (
                            <span className="font-mono font-bold">{item.kunci}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:px-5 bg-white border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer transition"
          >
            Tutup Detail
          </button>
        </div>
      </div>
    </div>
  );
}
