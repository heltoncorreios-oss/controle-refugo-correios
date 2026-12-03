import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { LancamentoRefugo, MotivoRefugo } from '../types/refugo';
import { formatMonthLabel } from './formatters';

interface ExportMonthlyPdfParams {
  monthEntries: LancamentoRefugo[];
  motivos: MotivoRefugo[];
  selectedMonth: string;
  scopeLabel: string;
}

const PDF_LABEL_MAP: Record<string, string> = {
  MUDOU_SE: 'MUDOU-SE',
  DESCONHECIDO: 'DESCONHECIDO',
  RECUSADO: 'RECUSADO',
  END_INSUF: 'ENDEREÇO INSUFICIENTE',
  NAO_EXISTE: 'NÃO EXISTE O Nº INDICADO',
  FALECIDO: 'FALECIDO',
  NAO_PROC: 'NÃO PROCURADO',
  SEM_REM: 'SEM REMETENTE',
  AVARIA: 'AVARIA / DETERIORADO',
  OUTROS: 'OUTROS MOTIVOS',
  REFUGO: 'REFUGO',
};

function getHeaderLabel(motivo: MotivoRefugo): string {
  return (PDF_LABEL_MAP[motivo.codigo] ?? motivo.nome).toUpperCase();
}

export function exportMonthlyPlanilhaPDF({
  monthEntries,
  motivos,
  selectedMonth,
  scopeLabel,
}: ExportMonthlyPdfParams): void {
  const visibleMotivos = motivos.filter(
    (m) => m.ativo || monthEntries.some((e) => e.motivoCodigo === m.codigo)
  );

  const refugoMotivo = visibleMotivos.find((m) => m.codigo === 'REFUGO') ?? null;
  const reasonColumns = visibleMotivos.filter((m) => m.codigo !== 'REFUGO');

  // Build map by day number (1..31)
  const byDay = new Map<number, Record<string, number>>();
  for (const e of monthEntries) {
    const dayNum = parseInt(e.dataRegistro.slice(8, 10), 10);
    if (Number.isNaN(dayNum) || dayNum < 1 || dayNum > 31) continue;
    const row = byDay.get(dayNum) ?? {};
    row[e.motivoCodigo] = (row[e.motivoCodigo] ?? 0) + e.quantidade;
    byDay.set(dayNum, row);
  }

  const colLabels = [
    '',
    ...reasonColumns.map(getHeaderLabel),
    'TOTAL POR DIA',
    ...(refugoMotivo ? [getHeaderLabel(refugoMotivo)] : []),
  ];

  const colTotals: number[] = new Array(colLabels.length).fill(0);

  const bodyRows: string[][] = [];
  for (let day = 1; day <= 31; day++) {
    const counts = byDay.get(day) ?? {};
    let dayReasonSum = 0;

    const row: string[] = [String(day)];

    reasonColumns.forEach((col, idx) => {
      const val = counts[col.codigo] ?? 0;
      dayReasonSum += val;
      colTotals[idx + 1] += val;
      row.push(val > 0 ? String(val) : '');
    });

    const totalColIdx = reasonColumns.length + 1;
    colTotals[totalColIdx] += dayReasonSum;
    row.push(dayReasonSum > 0 ? String(dayReasonSum) : '');

    if (refugoMotivo) {
      const refugoVal = counts[refugoMotivo.codigo] ?? 0;
      colTotals[totalColIdx + 1] += refugoVal;
      row.push(refugoVal > 0 ? String(refugoVal) : '');
    }

    bodyRows.push(row);
  }

  const totalRow: string[] = ['TOTAL'];
  for (let i = 1; i < colLabels.length; i++) {
    totalRow.push(String(colTotals[i]));
  }
  bodyRows.push(totalRow);

  const useLandscape = colLabels.length > 14;
  const doc = new jsPDF({
    orientation: useLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;

  // Header matching the Correios Planilha1 sheet
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text('Planilha1', pageWidth / 2, 10, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('CONTROLE DE REFUGO', pageWidth / 2, 16, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${scopeLabel}   |   Competência: ${formatMonthLabel(selectedMonth)}`,
    pageWidth / 2,
    21,
    { align: 'center' }
  );

  const dayColWidth = 11;
  const remainingWidth = pageWidth - marginX * 2 - dayColWidth;
  const dataColWidth = remainingWidth / (colLabels.length - 1);
  const headerHeight = useLandscape ? 36 : 44;

  const columnStyles: Record<number, { cellWidth: number; halign?: 'center' | 'right' | 'left' }> = {
    0: { cellWidth: dayColWidth, halign: 'right' },
  };
  for (let i = 1; i < colLabels.length; i++) {
    columnStyles[i] = { cellWidth: dataColWidth, halign: 'center' };
  }

  const totalRowIndex = bodyRows.length - 1;
  const totalPorDiaColIdx = reasonColumns.length + 1;

  autoTable(doc, {
    startY: 24,
    margin: { left: marginX, right: marginX, bottom: 13 },
    theme: 'grid',
    head: [colLabels.map(() => '')],
    body: bodyRows,
    columnStyles,
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 1.1, right: 1.2, bottom: 1.1, left: 1.2 },
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
      valign: 'middle',
      minCellHeight: 6.1,
    },
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [15, 23, 42],
      minCellHeight: headerHeight,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.row.index === totalRowIndex) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [241, 245, 249];
          if (data.column.index === 0) {
            data.cell.styles.halign = 'left';
            data.cell.styles.fontSize = 7;
          }
        } else if (data.column.index === 0) {
          data.cell.styles.fontStyle = 'normal';
          data.cell.styles.textColor = [51, 65, 85];
        } else if (data.column.index === totalPorDiaColIdx) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = [248, 250, 252];
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'head' && data.column.index > 0) {
        const label = colLabels[data.column.index] || '';
        if (!label) return;

        const isHighlightCol =
          data.column.index === totalPorDiaColIdx ||
          (refugoMotivo !== null && data.column.index === colLabels.length - 1);

        doc.setFont('helvetica', isHighlightCol ? 'bold' : 'normal');
        doc.setFontSize(useLandscape ? 6.5 : 6.8);
        doc.setTextColor(15, 23, 42);

        const maxVerticalLen = data.cell.height - 4.5;
        const lines: string[] = doc.splitTextToSize(label, maxVerticalLen);
        const lineSpacing = 2.9;
        const totalBlockWidth = lines.length * lineSpacing;
        const startY = data.cell.y + data.cell.height - 2.2;

        lines.forEach((line, i) => {
          const x =
            data.cell.x +
            data.cell.width / 2 -
            totalBlockWidth / 2 +
            i * lineSpacing +
            2.1;
          doc.text(line, x, startY, { angle: 90 });
        });
      }
    },
    didDrawPage: (data) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`Página ${data.pageNumber}`, pageWidth / 2, pageHeight - 6, {
        align: 'center',
      });
    },
  });

  doc.save(`controle_refugo_${selectedMonth}.pdf`);
}
