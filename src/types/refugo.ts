import { Timestamp } from 'firebase/firestore';

// Synchronized verbatim with firebase-blueprint.json and firestore.rules
export const VALIDATION_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  MOTIVO_CODIGO_REGEX: /^[A-Z0-9_]+$/,
  MCU_REGEX: /^[A-Z0-9-]+$/,
  STO_REGEX: /^[A-Z0-9\-() ]*$/,
  DATE_REGEX: /^\d{4}-\d{2}-\d{2}$/,
  MONTH_REGEX: /^\d{4}-\d{2}$/,
  DISPLAY_NAME_MAX: 120,
  MATRICULA_MAX: 32,
  MCU_MIN: 2,
  MCU_MAX: 20,
  STO_MAX: 32,
  GESTOR_NOME_MIN: 2,
  GESTOR_NOME_MAX: 120,
  UNIDADE_MIN: 2,
  UNIDADE_MAX: 80,
  MOTIVO_CODIGO_MIN: 2,
  MOTIVO_CODIGO_MAX: 32,
  MOTIVO_NOME_MIN: 3,
  MOTIVO_NOME_MAX: 100,
  MOTIVO_DESC_MAX: 300,
  OBSERVACAO_MAX: 500,
  QUANTIDADE_MIN: 1,
  QUANTIDADE_MAX: 100000,
} as const;

export const TIPOS_UNIDADE = ['CDD', 'CEE', 'AC', 'CTCE', 'AGF', 'Outro'] as const;

export type TipoUnidade = (typeof TIPOS_UNIDADE)[number];

export interface UnidadeCorreios {
  id: string;
  mcu: string;
  sto?: string;
  nome: string;
  tipoUnidade: TipoUnidade;
  gestorNome: string;
  ativa: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const CATEGORIAS_MOTIVO = [
  'Entrega',
  'Enderecamento',
  'Prazo',
  'Integridade',
  'Normativo',
  'Outro',
] as const;

export type CategoriaMotivo = (typeof CATEGORIAS_MOTIVO)[number];

export interface MotivoRefugo {
  id: string;
  codigo: string;
  nome: string;
  descricao: string;
  categoria: CategoriaMotivo;
  ativo: boolean;
  isPadrao: boolean;
}

export const MOTIVOS_PADRAO_CORREIOS: MotivoRefugo[] = [
  {
    id: 'STD_MUDOU_SE',
    codigo: 'MUDOU_SE',
    nome: 'Mudou-se',
    descricao: 'Destinatário mudou-se do endereço indicado e não há devolução viável.',
    categoria: 'Entrega',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_DESCONHECIDO',
    codigo: 'DESCONHECIDO',
    nome: 'Desconhecido',
    descricao: 'Destinatário desconhecido no endereço informado.',
    categoria: 'Entrega',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_RECUSADO',
    codigo: 'RECUSADO',
    nome: 'Recusado',
    descricao: 'Objeto recusado pelo destinatário sem possibilidade de retorno ao remetente.',
    categoria: 'Entrega',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_END_INSUF',
    codigo: 'END_INSUF',
    nome: 'Endereço Insuficiente',
    descricao: 'Falta de número, logradouro incompleto ou ausência de complemento.',
    categoria: 'Enderecamento',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_NAO_EXISTE',
    codigo: 'NAO_EXISTE',
    nome: 'Não Existe o Nº Indicado',
    descricao: 'Numeração predial inexistente no logradouro informado.',
    categoria: 'Enderecamento',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_FALECIDO',
    codigo: 'FALECIDO',
    nome: 'Falecido',
    descricao: 'Destinatário falecido sem possibilidade de entrega ou devolução ao remetente.',
    categoria: 'Entrega',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_NAO_PROC',
    codigo: 'NAO_PROC',
    nome: 'Não Procurado',
    descricao: 'Prazo de guarda expirado em agência ou posta restante.',
    categoria: 'Prazo',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_SEM_REM',
    codigo: 'SEM_REM',
    nome: 'Sem Remetente / Rem. Desconhecido',
    descricao: 'Objeto sem identificação válida de remetente para devolução.',
    categoria: 'Enderecamento',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_AVARIA',
    codigo: 'AVARIA',
    nome: 'Avaria / Deteriorado',
    descricao: 'Embalagem danificada ou conteúdo deteriorado impossibilitando entrega.',
    categoria: 'Integridade',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_OUTROS',
    codigo: 'OUTROS',
    nome: 'Outros Motivos',
    descricao: 'Demais situações excepcionais justificadas em observação.',
    categoria: 'Outro',
    ativo: true,
    isPadrao: true,
  },
  {
    id: 'STD_REFUGO',
    codigo: 'REFUGO',
    nome: 'Refugo',
    descricao: 'Registro específico do campo Refugo ao final da planilha diária.',
    categoria: 'Normativo',
    ativo: true,
    isPadrao: true,
  },
];

export interface OperadorConfig {
  displayName: string;
  matricula?: string;
  unidadeMcu?: string;
  unidadeSto?: string;
  unidadeOperacional: string;
  isGestor: boolean;
}

export interface LancamentoRefugo {
  id: string;
  registradoPorNome: string;
  motivoCodigo: string;
  motivoNome: string;
  dataRegistro: string; // YYYY-MM-DD
  mesReferencia: string; // YYYY-MM
  quantidade: number;
  unidadeMcu?: string;
  unidadeOperacional: string;
  observacao?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FechamentoMensal {
  id: string;
  mesReferencia: string;
  unidadeMcu?: string;
  unidadeOperacional: string;
  totalObjetos: number;
  totalRegistros: number;
  responsavelNome: string;
  status: 'Aberto' | 'Fechado';
  observacao?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type ActiveTab = 'dashboard' | 'diario' | 'mensal' | 'unidades' | 'motivos';
