import PizZip from "pizzip";
import Docxtemplater, { type DXT } from "docxtemplater";
import type {
  LetterFieldSource,
  LetterFieldType,
  LetterPlaceholderField,
} from "@/types/database";

export {
  buildMergedLetterRenderData,
  extractCityFromSchoolAddress,
  formatLetterNumberFromPattern,
  formatTanggalSuratIndonesia,
  getRomanMonth,
  parseIsoDateParts,
} from "./formatters";

export const LETTER_TEMPLATE_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const SYSTEM_PLACEHOLDER_KEYS = new Set<string>([
  "nomor_surat",
  "tanggal_surat",
  "kota_surat",
  "nama_sekolah",
  "alamat_sekolah",
  "telepon_sekolah",
  "tahun",
  "bulan_romawi",
]);

const DEFAULT_PLACEHOLDER_META: Record<
  string,
  {
    label: string;
    type: LetterFieldType;
    required: boolean;
    placeholder?: string;
  }
> = {
  nama_siswa: {
    label: "Nama Siswa",
    type: "text",
    required: true,
    placeholder: "Contoh: Siti Rahmawati",
  },
  nisn: {
    label: "NIS / NISN",
    type: "text",
    required: true,
    placeholder: "Contoh: 0081234567",
  },
  tempat_tanggal_lahir: {
    label: "Tempat, Tanggal Lahir",
    type: "text",
    required: true,
    placeholder: "Contoh: Bandung, 14 Mei 2009",
  },
  kelas: {
    label: "Kelas",
    type: "text",
    required: true,
    placeholder: "Contoh: XI IPA 2",
  },
  nama_orang_tua: {
    label: "Nama Orang Tua / Wali",
    type: "text",
    required: false,
    placeholder: "Contoh: Budi Santoso",
  },
  keperluan: {
    label: "Keperluan",
    type: "textarea",
    required: true,
    placeholder: "Jelaskan tujuan atau keperluan surat",
  },
  nama_petugas: {
    label: "Nama Petugas / Pegawai",
    type: "text",
    required: true,
    placeholder: "Contoh: Drs. Ahmad Hidayat, M.Pd.",
  },
  nip_jabatan: {
    label: "NIP / Jabatan",
    type: "text",
    required: true,
    placeholder: "Contoh: Guru Matematika / NIP. 198103122009021004",
  },
  nama_kegiatan: {
    label: "Nama Kegiatan",
    type: "text",
    required: true,
    placeholder: "Contoh: Rapat Koordinasi Kurikulum Dinas Pendidikan",
  },
  hari_tanggal: {
    label: "Hari / Tanggal Kegiatan",
    type: "text",
    required: true,
    placeholder: "Contoh: Senin, 22 Desember 2026",
  },
  waktu: {
    label: "Waktu / Pukul",
    type: "text",
    required: true,
    placeholder: "Contoh: 08.00 - 12.00 WIB",
  },
  tempat: {
    label: "Tempat",
    type: "text",
    required: true,
    placeholder: "Contoh: Aula Utama Sekolah",
  },
  kepada: {
    label: "Kepada / Penerima Undangan",
    type: "text",
    required: true,
    placeholder: "Contoh: Bapak/Ibu Orang Tua Wali Murid Kelas XII",
  },
  perihal: {
    label: "Perihal Surat",
    type: "text",
    required: true,
    placeholder: "Contoh: Undangan Rapat Persiapan Ujian Akhir",
  },
  lampiran: {
    label: "Lampiran",
    type: "text",
    required: false,
    placeholder: "Contoh: 1 (satu) berkas atau -",
  },
  acara: {
    label: "Nama Acara",
    type: "text",
    required: true,
    placeholder: "Contoh: Pertemuan Komite & Orang Tua Siswa",
  },
  agenda: {
    label: "Agenda / Keterangan",
    type: "textarea",
    required: true,
    placeholder: "Tuliskan susunan acara atau informasi tambahan",
  },
  kegiatan: {
    label: "Nama Kegiatan Dispensasi",
    type: "text",
    required: true,
    placeholder: "Contoh: Lomba Karya Ilmiah Remaja Tingkat Provinsi",
  },
  penyelenggara: {
    label: "Penyelenggara",
    type: "text",
    required: true,
    placeholder: "Contoh: Dinas Pendidikan Provinsi",
  },
  tanggal_mulai: {
    label: "Tanggal Mulai",
    type: "date",
    required: true,
  },
  tanggal_selesai: {
    label: "Tanggal Selesai",
    type: "date",
    required: true,
  },
  nama_kepala_sekolah: {
    label: "Nama Kepala Sekolah / Penandatangan",
    type: "text",
    required: true,
    placeholder: "Contoh: Dra. Hj. Ratna Dewi, M.Pd.",
  },
  nip_kepala_sekolah: {
    label: "NIP Kepala Sekolah",
    type: "text",
    required: false,
    placeholder: "Contoh: 197205141998022001",
  },
};

const SYSTEM_PLACEHOLDER_LABELS: Record<string, string> = {
  nomor_surat: "Nomor Surat (Otomatis saat finalisasi)",
  tanggal_surat: "Tanggal Surat (Otomatis)",
  kota_surat: "Kota Surat (Otomatis dari alamat sekolah)",
  nama_sekolah: "Nama Sekolah (Pengaturan Sistem)",
  alamat_sekolah: "Alamat Sekolah (Pengaturan Sistem)",
  telepon_sekolah: "Telepon Sekolah (Pengaturan Sistem)",
  tahun: "Tahun (Otomatis)",
  bulan_romawi: "Bulan Romawi (Otomatis)",
};

export class DocxTemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocxTemplateError";
  }
}

export function formatPlaceholderLabel(key: string): string {
  const custom =
    DEFAULT_PLACEHOLDER_META[key]?.label ?? SYSTEM_PLACEHOLDER_LABELS[key];
  if (custom) return custom;
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function inferPlaceholderField(key: string): LetterPlaceholderField {
  const normalized = key.trim();
  const isSystem = SYSTEM_PLACEHOLDER_KEYS.has(normalized);
  const source: LetterFieldSource = isSystem ? "system" : "input";
  const preset = DEFAULT_PLACEHOLDER_META[normalized];

  let inferredType: LetterFieldType = preset?.type ?? "text";
  if (!preset) {
    if (
      normalized.includes("keperluan") ||
      normalized.includes("agenda") ||
      normalized.includes("keterangan") ||
      normalized.includes("isi") ||
      normalized.includes("alamat")
    ) {
      inferredType = "textarea";
    } else if (
      normalized.startsWith("tanggal_") &&
      normalized !== "tanggal_surat"
    ) {
      inferredType = "date";
    }
  }

  return {
    key: normalized,
    label: formatPlaceholderLabel(normalized),
    type: inferredType,
    required: isSystem ? false : (preset?.required ?? true),
    source,
    placeholder: preset?.placeholder,
  };
}

function collectKeysFromParts(parts: DXT.Part[], out: Set<string>): void {
  for (const part of parts) {
    if (part.type === "placeholder" && typeof part.value === "string") {
      const clean = part.value.trim();
      if (clean && !clean.startsWith("#") && !clean.startsWith("/")) {
        out.add(clean);
      }
    }
    if (Array.isArray(part.subparsed)) {
      collectKeysFromParts(part.subparsed, out);
    }
  }
}

export function extractPlaceholdersFromDocx(
  docxBytes: Uint8Array
): LetterPlaceholderField[] {
  let zip: PizZip;
  try {
    zip = new PizZip(docxBytes);
  } catch {
    throw new DocxTemplateError("File template bukan arsip DOCX yang valid.");
  }

  const discoveredKeys = new Set<string>();
  const collectorModule: DXT.Module = {
    name: "PlaceholderCollectorModule",
    postparse(parsed: DXT.Part[]) {
      collectKeysFromParts(parsed, discoveredKeys);
      return parsed;
    },
  };

  try {
    new Docxtemplater(zip, {
      delimiters: { start: "{{", end: "}}" },
      paragraphLoop: true,
      linebreaks: true,
      modules: [collectorModule],
    });
  } catch (err) {
    const detail =
      err instanceof Error
        ? err.message
        : "Sintaks placeholder template tidak valid.";
    throw new DocxTemplateError(
      `Template DOCX gagal diparsing (${detail}). Pastikan penulisan placeholder menggunakan format {{nama_field}} yang utuh.`
    );
  }

  return Array.from(discoveredKeys).map((key) => inferPlaceholderField(key));
}

export function renderDocxFromTemplate(
  templateBytes: Uint8Array,
  data: Record<string, string>
): Uint8Array {
  let zip: PizZip;
  try {
    zip = new PizZip(templateBytes);
  } catch {
    throw new DocxTemplateError(
      "Berkas template DOCX rusak atau tidak dapat dibaca."
    );
  }

  try {
    const doc = new Docxtemplater(zip, {
      delimiters: { start: "{{", end: "}}" },
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: () => "",
    });
    doc.render(data);
    return doc.getZip().generate({
      type: "uint8array",
      compression: "DEFLATE",
    });
  } catch (err) {
    const detail =
      err instanceof Error
        ? err.message
        : "Gagal mengisi data ke template DOCX.";
    throw new DocxTemplateError(`Gagal membuat file surat DOCX: ${detail}`);
  }
}
