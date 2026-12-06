import { LancamentoRefugo } from '../types/refugo';

const MESES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthISO(): string {
  return getTodayISO().slice(0, 7);
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatMonthLabel(monthISO: string): string {
  if (!monthISO || !/^\d{4}-\d{2}$/.test(monthISO)) return monthISO;
  const [y, m] = monthISO.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${MESES_PT[idx] ?? m} de ${y}`;
}

export function formatMonthShort(monthISO: string): string {
  if (!monthISO || !/^\d{4}-\d{2}$/.test(monthISO)) return monthISO;
  const [y, m] = monthISO.split('-');
  const idx = parseInt(m, 10) - 1;
  const name = MESES_PT[idx] ?? m;
  return `${name.slice(0, 3)}/${y.slice(2)}`;
}

export function getLastNMonths(baseMonthISO: string, n: number): string[] {
  const [yStr, mStr] = baseMonthISO.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10) - 1;
  const result: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(year, month - i, 1);
    const yy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    result.push(`${yy}-${mm}`);
  }
  return result;
}

export function normalizeMcu(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
}

export function normalizeSto(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\-() ]/g, '')
    .slice(0, 32);
}

export function toSafeIdSegment(value: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned || 'UNIDADE';
}

function downloadCSV(csvContent: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsv(val: string | number | undefined): string {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export function exportLancamentosToCSV(
  entries: LancamentoRefugo[],
  filename: string
): void {
  const headers = [
    'Data',
    'Mês Ref.',
    'Código Motivo',
    'Motivo de Refugo',
    'Quantidade',
    'MCU',
    'Unidade Operacional',
    'Responsável',
    'Observação',
  ];

  const rows = entries.map((e) =>
    [
      formatDateBR(e.dataRegistro),
      e.mesReferencia,
      e.motivoCodigo,
      e.motivoNome,
      e.quantidade,
      e.unidadeMcu || '',
      e.unidadeOperacional,
      e.registradoPorNome,
      e.observacao || '',
    ]
      .map(escapeCsv)
      .join(';')
  );

  downloadCSV([headers.map(escapeCsv).join(';'), ...rows].join('\r\n'), filename);
}

export function exportTotaisPorMotivoCSV(
  rows: {
    codigo: string;
    nome: string;
    diasComRegistro: number;
    total: number;
    percentual: string;
  }[],
  totalGeral: number,
  filename: string
): void {
  const headers = [
    'Código Motivo',
    'Motivo de Refugo',
    'Dias com Ocorrência',
    'Total de Objetos no Mês',
    'Participação (%)',
  ];

  const dataLines = rows.map((r) =>
    [r.codigo, r.nome, r.diasComRegistro, r.total, `${r.percentual}%`]
      .map(escapeCsv)
      .join(';')
  );

  const totalLine = ['TOTAL', 'Total Geral do Mês', '-', totalGeral, '100.0%']
    .map(escapeCsv)
    .join(';');

  downloadCSV(
    [headers.map(escapeCsv).join(';'), ...dataLines, totalLine].join('\r\n'),
    filename
  );
}

export function exportTotaisPorUnidadeCSV(
  rows: {
    mcu: string;
    unidade: string;
    tipo: string;
    gestor: string;
    diasComRegistro: number;
    total: number;
    percentual: string;
  }[],
  totalGeral: number,
  filename: string
): void {
  const headers = [
    'MCU',
    'Unidade Operacional',
    'Tipo',
    'Gestor Responsável',
    'Dias com Ocorrência',
    'Total de Objetos no Mês',
    'Participação (%)',
  ];

  const dataLines = rows.map((r) =>
    [
      r.mcu || '-',
      r.unidade,
      r.tipo,
      r.gestor || '-',
      r.diasComRegistro,
      r.total,
      `${r.percentual}%`,
    ]
      .map(escapeCsv)
      .join(';')
  );

  const totalLine = ['TOTAL', 'Consolidado Geral', '-', '-', '-', totalGeral, '100.0%']
    .map(escapeCsv)
    .join(';');

  downloadCSV(
    [headers.map(escapeCsv).join(';'), ...dataLines, totalLine].join('\r\n'),
    filename
  );
}
