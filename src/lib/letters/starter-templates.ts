import PizZip from "pizzip";

export interface StarterLetterTemplateDefinition {
  code: string;
  name: string;
  description: string;
  filename: string;
  numberPattern: string;
  buildDocxBytes: () => Uint8Array;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

interface ParagraphSpec {
  text?: string;
  bold?: boolean;
  underline?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  sizeHalfPt?: number;
  spaceAfter?: number;
  bottomBorder?: boolean;
}

function buildParagraphXml(spec: ParagraphSpec): string {
  const jc = spec.align ? `<w:jc w:val="${spec.align}"/>` : "";
  const spacing = `<w:spacing w:before="0" w:after="${spec.spaceAfter ?? 100}" w:line="276" w:lineRule="auto"/>`;
  const border = spec.bottomBorder
    ? `<w:pBdr><w:bottom w:val="double" w:sz="8" w:space="4" w:color="1E293B"/></w:pBdr>`
    : "";
  const pPr = `<w:pPr>${border}${spacing}${jc}</w:pPr>`;

  const rawText = spec.text ?? "";
  if (!rawText) {
    return `<w:p>${pPr}</w:p>`;
  }

  const sz = spec.sizeHalfPt ?? 22;
  const rPr = [
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>`,
    spec.bold ? `<w:b/>` : "",
    spec.italic ? `<w:i/>` : "",
    spec.underline ? `<w:u w:val="single"/>` : "",
    `<w:sz w:val="${sz}"/>`,
    `<w:szCs w:val="${sz}"/>`,
  ]
    .filter(Boolean)
    .join("");

  return `<w:p>${pPr}<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(
    rawText
  )}</w:t></w:r></w:p>`;
}

function buildKeyValueTableXml(
  rows: Array<{ label: string; value: string }>
): string {
  const trs = rows
    .map(
      (row) => `<w:tr>
        <w:tc>
          <w:tcPr><w:tcW w:w="2700" w:type="dxa"/></w:tcPr>
          ${buildParagraphXml({ text: row.label, spaceAfter: 60 })}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="300" w:type="dxa"/></w:tcPr>
          ${buildParagraphXml({ text: ":", spaceAfter: 60 })}
        </w:tc>
        <w:tc>
          <w:tcPr><w:tcW w:w="6200" w:type="dxa"/></w:tcPr>
          ${buildParagraphXml({ text: row.value, spaceAfter: 60 })}
        </w:tc>
      </w:tr>`
    )
    .join("");

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="9200" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="2700"/>
      <w:gridCol w:w="300"/>
      <w:gridCol w:w="6200"/>
    </w:tblGrid>
    ${trs}
  </w:tbl>`;
}

function buildSignatureBlockXml(roleTitle = "Kepala Sekolah,"): string {
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="9200" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="5200"/>
      <w:gridCol w:w="4000"/>
    </w:tblGrid>
    <w:tr>
      <w:tc><w:tcPr><w:tcW w:w="5200" w:type="dxa"/></w:tcPr>${buildParagraphXml({ text: "" })}</w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>
        ${buildParagraphXml({ text: "{{kota_surat}}, {{tanggal_surat}}", spaceAfter: 40 })}
        ${buildParagraphXml({ text: roleTitle, spaceAfter: 600 })}
        ${buildParagraphXml({ text: "{{nama_kepala_sekolah}}", bold: true, underline: true, spaceAfter: 20 })}
        ${buildParagraphXml({ text: "NIP. {{nip_kepala_sekolah}}", spaceAfter: 40 })}
      </w:tc>
    </w:tr>
  </w:tbl>`;
}

function buildKopSuratXml(): string {
  return [
    buildParagraphXml({
      text: "{{nama_sekolah}}",
      bold: true,
      align: "center",
      sizeHalfPt: 28,
      spaceAfter: 40,
    }),
    buildParagraphXml({
      text: "{{alamat_sekolah}}",
      align: "center",
      sizeHalfPt: 20,
      spaceAfter: 20,
    }),
    buildParagraphXml({
      text: "Telepon: {{telepon_sekolah}}",
      align: "center",
      sizeHalfPt: 20,
      spaceAfter: 160,
      bottomBorder: true,
    }),
    buildParagraphXml({ text: "", spaceAfter: 100 }),
  ].join("");
}

export function createSimpleDocxFromBodyXml(bodyXml: string): Uint8Array {
  const zip = new PizZip();

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`
  );

  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1440" w:bottom="1134" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`
  );

  return zip.generate({
    type: "uint8array",
    compression: "DEFLATE",
  });
}

export const STARTER_LETTER_TEMPLATES: StarterLetterTemplateDefinition[] = [
  {
    code: "SK-SA",
    name: "Surat Keterangan Siswa Aktif",
    description:
      "Digunakan untuk keterangan siswa aktif sekolah (beasiswa, BPJS, administrasi bank, lomba).",
    filename: "template-surat-keterangan-siswa-aktif.docx",
    numberPattern: "{seq}/{code}/{roman_month}/{year}",
    buildDocxBytes: () =>
      createSimpleDocxFromBodyXml(
        [
          buildKopSuratXml(),
          buildParagraphXml({
            text: "SURAT KETERANGAN SISWA AKTIF",
            bold: true,
            underline: true,
            align: "center",
            sizeHalfPt: 26,
            spaceAfter: 40,
          }),
          buildParagraphXml({
            text: "Nomor: {{nomor_surat}}",
            align: "center",
            spaceAfter: 200,
          }),
          buildParagraphXml({
            text: "Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan dengan sesungguhnya bahwa:",
            spaceAfter: 140,
          }),
          buildKeyValueTableXml([
            { label: "Nama Siswa", value: "{{nama_siswa}}" },
            { label: "NIS / NISN", value: "{{nisn}}" },
            {
              label: "Tempat, Tanggal Lahir",
              value: "{{tempat_tanggal_lahir}}",
            },
            { label: "Kelas", value: "{{kelas}}" },
            { label: "Nama Orang Tua / Wali", value: "{{nama_orang_tua}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 120 }),
          buildParagraphXml({
            text: "Adalah benar siswa aktif yang terdaftar dan mengikuti kegiatan belajar mengajar di {{nama_sekolah}} pada tahun berjalan.",
            spaceAfter: 120,
          }),
          buildParagraphXml({
            text: "Surat keterangan ini diberikan untuk keperluan: {{keperluan}}.",
            spaceAfter: 140,
          }),
          buildParagraphXml({
            text: "Demikian surat keterangan ini dibuat dengan sebenarnya agar dapat dipergunakan sebagaimana mestinya.",
            spaceAfter: 260,
          }),
          buildSignatureBlockXml(),
        ].join("")
      ),
  },
  {
    code: "ST",
    name: "Surat Tugas",
    description:
      "Menugaskan guru, tenaga kependidikan, atau perwakilan sekolah untuk rapat, pelatihan, atau kegiatan dinas.",
    filename: "template-surat-tugas.docx",
    numberPattern: "{seq}/{code}/{roman_month}/{year}",
    buildDocxBytes: () =>
      createSimpleDocxFromBodyXml(
        [
          buildKopSuratXml(),
          buildParagraphXml({
            text: "SURAT TUGAS",
            bold: true,
            underline: true,
            align: "center",
            sizeHalfPt: 26,
            spaceAfter: 40,
          }),
          buildParagraphXml({
            text: "Nomor: {{nomor_surat}}",
            align: "center",
            spaceAfter: 200,
          }),
          buildParagraphXml({
            text: "Kepala {{nama_sekolah}} dengan ini menugaskan kepada:",
            spaceAfter: 120,
          }),
          buildKeyValueTableXml([
            { label: "Nama Petugas", value: "{{nama_petugas}}" },
            { label: "NIP / Jabatan", value: "{{nip_jabatan}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 100 }),
          buildParagraphXml({
            text: "Untuk melaksanakan tugas mengikuti kegiatan berikut:",
            spaceAfter: 120,
          }),
          buildKeyValueTableXml([
            { label: "Nama Kegiatan", value: "{{nama_kegiatan}}" },
            { label: "Hari / Tanggal", value: "{{hari_tanggal}}" },
            { label: "Waktu", value: "{{waktu}}" },
            { label: "Tempat", value: "{{tempat}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 140 }),
          buildParagraphXml({
            text: "Demikian surat tugas ini diterbitkan untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya setelah kegiatan selesai.",
            spaceAfter: 260,
          }),
          buildSignatureBlockXml(),
        ].join("")
      ),
  },
  {
    code: "UND",
    name: "Surat Undangan / Pemberitahuan",
    description:
      "Undangan resmi kepada orang tua/wali murid, komite sekolah, atau instansi mitra.",
    filename: "template-surat-undangan.docx",
    numberPattern: "{seq}/{code}/{roman_month}/{year}",
    buildDocxBytes: () =>
      createSimpleDocxFromBodyXml(
        [
          buildKopSuratXml(),
          buildKeyValueTableXml([
            { label: "Nomor", value: "{{nomor_surat}}" },
            { label: "Lampiran", value: "{{lampiran}}" },
            { label: "Perihal", value: "{{perihal}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 140 }),
          buildParagraphXml({
            text: "Kepada Yth.",
            spaceAfter: 20,
          }),
          buildParagraphXml({
            text: "{{kepada}}",
            bold: true,
            spaceAfter: 20,
          }),
          buildParagraphXml({
            text: "Di Tempat",
            spaceAfter: 160,
          }),
          buildParagraphXml({
            text: "Dengan hormat,",
            spaceAfter: 100,
          }),
          buildParagraphXml({
            text: "Sehubungan dengan penyelenggaraan kegiatan {{acara}}, kami mengundang Bapak/Ibu untuk hadir pada:",
            spaceAfter: 120,
          }),
          buildKeyValueTableXml([
            { label: "Hari / Tanggal", value: "{{hari_tanggal}}" },
            { label: "Waktu", value: "{{waktu}}" },
            { label: "Tempat", value: "{{tempat}}" },
            { label: "Agenda", value: "{{agenda}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 140 }),
          buildParagraphXml({
            text: "Mengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kerja sama yang baik, kami ucapkan terima kasih.",
            spaceAfter: 260,
          }),
          buildSignatureBlockXml(),
        ].join("")
      ),
  },
  {
    code: "DISP",
    name: "Surat Izin / Dispensasi",
    description:
      "Surat dispensasi siswa yang mengikuti kegiatan/perlombaan resmi atas nama sekolah.",
    filename: "template-surat-dispensasi.docx",
    numberPattern: "{seq}/{code}/{roman_month}/{year}",
    buildDocxBytes: () =>
      createSimpleDocxFromBodyXml(
        [
          buildKopSuratXml(),
          buildParagraphXml({
            text: "SURAT DISPENSASI",
            bold: true,
            underline: true,
            align: "center",
            sizeHalfPt: 26,
            spaceAfter: 40,
          }),
          buildParagraphXml({
            text: "Nomor: {{nomor_surat}}",
            align: "center",
            spaceAfter: 200,
          }),
          buildParagraphXml({
            text: "Kepala {{nama_sekolah}} memberikan izin/dispensasi tidak mengikuti kegiatan belajar mengajar di kelas kepada siswa berikut:",
            spaceAfter: 120,
          }),
          buildKeyValueTableXml([
            { label: "Nama Siswa", value: "{{nama_siswa}}" },
            { label: "Kelas", value: "{{kelas}}" },
            { label: "Kegiatan", value: "{{kegiatan}}" },
            { label: "Penyelenggara", value: "{{penyelenggara}}" },
            { label: "Tanggal Mulai", value: "{{tanggal_mulai}}" },
            { label: "Tanggal Selesai", value: "{{tanggal_selesai}}" },
          ]),
          buildParagraphXml({ text: "", spaceAfter: 140 }),
          buildParagraphXml({
            text: "Demikian surat dispensasi ini dibuat untuk diketahui oleh wali kelas dan guru mata pelajaran yang bersangkutan.",
            spaceAfter: 260,
          }),
          buildSignatureBlockXml(),
        ].join("")
      ),
  },
];
