import ExcelJS from "exceljs";

export type AchievementExportRow = {
  kategori: string;
  satuan: string;
  target: number;
  realisasi: number;
  sisa: number;
  persentase: number; // -1 jika tidak ada target
  status: string;
};

const reportTitle = "LAPORAN CAPAIAN KEGIATAN DAN CAPAIAN FISIK PERMUKIMAN";

const columns: { header: string; width: number }[] = [
  { header: "Kategori", width: 28 },
  { header: "Satuan", width: 12 },
  { header: "Target", width: 16 },
  { header: "Realisasi", width: 16 },
  { header: "Sisa", width: 16 },
  { header: "Capaian (%)", width: 14 },
  { header: "Status", width: 18 },
];

const downloadBlob = (filename: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Ekspor capaian kegiatan ke Excel dengan format yang sama dengan laporan Excel lainnya. */
export const downloadAchievementExcel = async (
  rows: AchievementExportRow[],
  periodeTitle: string,
  fileLabel: string,
) => {
  const workbook = new ExcelJS.Workbook();
  workbook.title = reportTitle;
  workbook.subject = `Capaian ${periodeTitle}`;

  const worksheet = workbook.addWorksheet("Capaian Kegiatan", {
    views: [{ state: "frozen", ySplit: 5 }],
  });
  worksheet.addRow([reportTitle]);
  worksheet.mergeCells(1, 1, 1, columns.length);
  worksheet.getRow(1).font = { bold: true, size: 16, color: { argb: "FF143965" } };
  worksheet.addRow([`Periode: ${periodeTitle}`]);
  worksheet.addRow([`Waktu cetak: ${new Date().toLocaleString("id-ID")}`]);
  worksheet.addRow([]);
  worksheet.addRow(columns.map((column) => column.header));

  const headerRowNumber = worksheet.rowCount;
  const headerRow = worksheet.getRow(headerRowNumber);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E4E8C" } };
  headerRow.alignment = { vertical: "middle", wrapText: true };
  headerRow.height = 32;

  rows.forEach((row) => {
    worksheet.addRow([
      row.kategori,
      row.satuan,
      row.target,
      row.realisasi,
      row.sisa,
      row.persentase < 0 ? "-" : Number(row.persentase.toFixed(1)),
      row.status,
    ]);
  });

  worksheet.columns = columns.map((column) => ({ width: column.width }));
  [3, 4, 5].forEach((column) => {
    worksheet.getColumn(column).numFmt = "#,##0.###";
  });
  worksheet.getColumn(6).numFmt = '0.0"%"';
  worksheet.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: worksheet.rowCount, column: columns.length },
  };

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    `Capaian_Program_${fileLabel.replace(/\s/g, "_")}.xlsx`,
    new Blob([new Uint8Array(buffer).buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
};
