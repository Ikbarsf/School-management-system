import type { SchoolSettingsRecord } from "@/types/database";

const BULAN_ROMAWI = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
  "XII",
] as const;

const BULAN_INDONESIA = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

export function parseIsoDateParts(isoDate: string): {
  year: number;
  month: number;
  day: number;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    const now = new Date();
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate(),
    };
  }
  const year = Number(match[1]);
  const month = Math.min(Math.max(Number(match[2]), 1), 12);
  const day = Math.min(Math.max(Number(match[3]), 1), 31);
  return { year, month, day };
}

export function formatTanggalSuratIndonesia(isoDate: string): string {
  const { year, month, day } = parseIsoDateParts(isoDate);
  return `${day} ${BULAN_INDONESIA[month - 1]} ${year}`;
}

export function getRomanMonth(monthOneBased: number): string {
  const idx = Math.min(Math.max(monthOneBased, 1), 12) - 1;
  return BULAN_ROMAWI[idx];
}

export function formatLetterNumberFromPattern({
  pattern,
  sequenceNumber,
  templateCode,
  letterDate,
}: {
  pattern: string;
  sequenceNumber: number;
  templateCode: string;
  letterDate: string;
}): string {
  const { year, month } = parseIsoDateParts(letterDate);
  const seqStr = String(sequenceNumber).padStart(3, "0");
  const romanMonth = getRomanMonth(month);
  const cleanCode = templateCode.trim().toUpperCase();
  const safePattern =
    pattern.trim().length > 0
      ? pattern.trim()
      : "{seq}/{code}/{roman_month}/{year}";

  return safePattern
    .replaceAll("{seq}", seqStr)
    .replaceAll("{code}", cleanCode)
    .replaceAll("{roman_month}", romanMonth)
    .replaceAll("{month}", String(month).padStart(2, "0"))
    .replaceAll("{year}", String(year));
}

export function extractCityFromSchoolAddress(
  address: string | null | undefined
): string {
  if (!address || address.trim().length === 0) {
    return "Tempat";
  }
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts[parts.length - 1].replace(/\d{5}/g, "").trim() || "Tempat";
  }
  return parts[0] ?? "Tempat";
}

export function buildMergedLetterRenderData({
  formData,
  schoolSettings,
  letterDate,
  letterNumber,
}: {
  formData: Record<string, string>;
  schoolSettings: Pick<
    SchoolSettingsRecord,
    "school_name" | "school_address" | "school_phone"
  > | null;
  letterDate: string;
  letterNumber: string | null;
}): Record<string, string> {
  const { year, month } = parseIsoDateParts(letterDate);
  const schoolName = schoolSettings?.school_name?.trim() || "Sekolah Nusantara";
  const schoolAddress =
    schoolSettings?.school_address?.trim() || "Alamat sekolah belum diatur";
  const schoolPhone = schoolSettings?.school_phone?.trim() || "-";

  const merged: Record<string, string> = {};
  for (const [k, v] of Object.entries(formData)) {
    merged[k] = typeof v === "string" ? v : String(v ?? "");
  }

  for (const [k, v] of Object.entries(merged)) {
    if (k.startsWith("tanggal_") && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      merged[k] = formatTanggalSuratIndonesia(v);
    }
  }

  merged.nomor_surat = letterNumber ?? "[BELUM BERNOMOR - DRAFT]";
  merged.tanggal_surat = formatTanggalSuratIndonesia(letterDate);
  merged.kota_surat = extractCityFromSchoolAddress(schoolAddress);
  merged.nama_sekolah = schoolName;
  merged.alamat_sekolah = schoolAddress;
  merged.telepon_sekolah = schoolPhone;
  merged.tahun = String(year);
  merged.bulan_romawi = getRomanMonth(month);

  return merged;
}
