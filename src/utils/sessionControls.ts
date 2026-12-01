import { getDB, setDB, syncSingleSession, loadSoalForMapel, isSameStudentIdentity } from "../firebaseConfig";
import { HasilUjian, JawabanDetailItem, Mapel, SesiSiswa, Soal } from "../types";

export interface ForceSubmitOutcome {
  siswaNama: string;
  nilai: number;
  benar: number;
  salah: number;
  totalSoal: number;
}

/**
 * Forces a student's exam session to finish immediately ("Selesai")
 * and records an accurate score + per-question detail computed from their recorded answers (`jawabanSiswa`).
 */
export async function executeForceSubmitSession(sessionTarget: SesiSiswa | any): Promise<ForceSubmitOutcome | null> {
  if (!sessionTarget) return null;

  const allSessions: SesiSiswa[] = getDB.sessions();
  const existingIdx = allSessions.findIndex((s) => s.id === sessionTarget.id);
  const ses: SesiSiswa = existingIdx !== -1 ? allSessions[existingIdx] : sessionTarget;

  const allMapel = getDB.mapel() as Mapel[];
  const matchedMapel = allMapel.find(
    (m) =>
      (ses.mapelId && m.id === ses.mapelId) ||
      m.nama.trim().toLowerCase() === (ses.mapelNama || "").trim().toLowerCase()
  );
  const resolvedMapelId = ses.mapelId || matchedMapel?.id || "";

  let allSoal = getDB.soal() as Soal[];
  if (
    resolvedMapelId &&
    (allSoal.length === 0 ||
      (ses.questionIds &&
        ses.questionIds.length > 0 &&
        !allSoal.some((q) => q.id === ses.questionIds![0])))
  ) {
    const loaded = await loadSoalForMapel(resolvedMapelId, true);
    if (loaded.length > 0) {
      allSoal = getDB.soal() as Soal[];
      if (allSoal.length === 0) allSoal = loaded;
    }
  }

  // Reconstruct exact ordered question list if questionIds was stored
  let orderedQuestions: Soal[] = [];
  if (ses.questionIds && ses.questionIds.length > 0) {
    const soalById = new Map(allSoal.map((q) => [q.id, q]));
    orderedQuestions = ses.questionIds
      .map((qId) => soalById.get(qId))
      .filter((q): q is Soal => Boolean(q));
  } else if (resolvedMapelId) {
    orderedQuestions = allSoal.filter((q) => q.mapelId === resolvedMapelId);
    if (ses.totalSoal && ses.totalSoal > 0 && orderedQuestions.length > ses.totalSoal) {
      orderedQuestions = orderedQuestions.slice(0, ses.totalSoal);
    }
  }

  const totalSoal = ses.totalSoal || orderedQuestions.length || 0;
  const answers = ses.jawabanSiswa || {};

  let benar = 0;
  const jawabanDetail: JawabanDetailItem[] = [];
  if (orderedQuestions.length > 0) {
    orderedQuestions.forEach((q, idx) => {
      const ans = (answers[idx] || "").toString().trim().toUpperCase();
      const isCorrect = Boolean(ans && ans === q.kunci);
      if (isCorrect) {
        benar++;
      }
      jawabanDetail.push({
        soalId: q.id,
        nomor: idx + 1,
        jawaban: ans,
        kunci: q.kunci,
        benar: isCorrect,
      });
    });
  }

  const denominator = totalSoal > 0 ? totalSoal : orderedQuestions.length;
  const salah = Math.max(0, denominator - benar);
  const nilai = denominator > 0 ? Math.round((benar / denominator) * 100) : 0;

  const resultRecord: HasilUjian = {
    id: `h_${ses.id}_${resolvedMapelId || "exam"}_${Date.now()}`,
    siswaNisn: ses.id,
    siswaNama: ses.siswaNama,
    siswaKelas: ses.siswaKelas,
    mapelId: resolvedMapelId || undefined,
    mapelNama: ses.mapelNama || matchedMapel?.nama || "Ujian Utama",
    jadwalId: ses.jadwalId || undefined,
    totalSoal: denominator,
    benar,
    salah,
    nilai,
    tanggalSelesai: new Date().toLocaleString("id-ID"),
    status: "Selesai",
    jawabanDetail: jawabanDetail.length > 0 ? jawabanDetail : undefined,
  };

  // Replace any older result for this exact student + mapel atomically without clobbering same-name students
  const prevHasil: HasilUjian[] = getDB.hasil();
  const oldMatchingIds = prevHasil
    .filter((h) => {
      const sameStudent = isSameStudentIdentity(
        { nisn: h.siswaNisn, nama: h.siswaNama, kelas: h.siswaKelas },
        { nisn: ses.id, nama: ses.siswaNama, kelas: ses.siswaKelas }
      );
      if (!sameStudent) return false;
      const sameJadwal = h.jadwalId && ses.jadwalId ? h.jadwalId === ses.jadwalId : true;
      const sameMapel =
        (h.mapelId && resolvedMapelId && h.mapelId === resolvedMapelId) ||
        (h.mapelNama || "").trim().toLowerCase() === (resultRecord.mapelNama || "").trim().toLowerCase();
      return sameMapel && sameJadwal;
    })
    .map((h) => h.id);

  await setDB.upsertHasil(resultRecord, oldMatchingIds, { keepalive: true });

  const updatedSession: SesiSiswa = {
    ...ses,
    mapelId: resolvedMapelId || ses.mapelId,
    status: "Selesai",
    lastUpdated: new Date().toISOString(),
  };

  await syncSingleSession(updatedSession, { force: true, keepalive: true });

  return {
    siswaNama: ses.siswaNama,
    nilai,
    benar,
    salah,
    totalSoal: denominator,
  };
}

/**
 * Completely resets a student's exam session and removes any prior result for that subject,
 * so the student immediately restarts from the beginning on their device.
 */
export async function executeResetStudentSession(sessionTarget: SesiSiswa | any): Promise<void> {
  if (!sessionTarget) return;

  // 1. Delete matching HasilUjian entries strictly by NISN (fallback nama+kelas when NISN missing)
  const allHasil: HasilUjian[] = getDB.hasil();
  const targetNisn = sessionTarget.id;
  const targetMapelLower = (sessionTarget.mapelNama || "").trim().toLowerCase();

  const matchingHasilIds = allHasil
    .filter((h) => {
      if (sessionTarget.hasilDocId && h.id === sessionTarget.hasilDocId) return true;
      const sameStudent = isSameStudentIdentity(
        { nisn: h.siswaNisn, nama: h.siswaNama, kelas: h.siswaKelas },
        { nisn: targetNisn, nama: sessionTarget.siswaNama, kelas: sessionTarget.siswaKelas }
      );
      if (!sameStudent) return false;
      if (sessionTarget.jadwalId && h.jadwalId && h.jadwalId !== sessionTarget.jadwalId) return false;
      if (!targetMapelLower) return true;
      return (h.mapelNama || "").trim().toLowerCase() === targetMapelLower;
    })
    .map((h) => h.id);

  if (matchingHasilIds.length > 0) {
    await setDB.deleteSelectedHasil(matchingHasilIds, allHasil);
  }

  // 2. Delete SesiSiswa permanently from local + Supabase
  await setDB.deleteSession(targetNisn);
}
