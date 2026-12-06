import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  ActiveTab,
  CategoriaMotivo,
  FechamentoMensal,
  LancamentoRefugo,
  MOTIVOS_PADRAO_CORREIOS,
  MotivoRefugo,
  OperadorConfig,
  TipoUnidade,
  UnidadeCorreios,
} from './types/refugo';
import {
  formatMonthLabel,
  getCurrentMonthISO,
  normalizeMcu,
  normalizeSto,
  toSafeIdSegment,
} from './utils/formatters';
import { CorreiosLogo } from './components/CorreiosLogo';
import { DailyLogView } from './components/DailyLogView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MonthlyTotalsView } from './components/MonthlyTotalsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileModal } from './components/ProfileModal';
import { ReasonsCatalogView } from './components/ReasonsCatalogView';
import { RefugoModal } from './components/RefugoModal';
import { UnitSelectorModal } from './components/UnitSelectorModal';
import { UnitsManagementView } from './components/UnitsManagementView';

const STORAGE_KEY_OPERADOR = 'correios_refugo_operador_v1';

const DEFAULT_OPERADOR: OperadorConfig = {
  displayName: 'Operador Correios',
  matricula: '',
  unidadeMcu: '',
  unidadeSto: '',
  unidadeOperacional: 'CDD Centro',
  isGestor: false,
};

function loadOperadorConfig(): OperadorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_OPERADOR);
    if (!raw) return DEFAULT_OPERADOR;
    const parsed = JSON.parse(raw) as Partial<OperadorConfig>;
    return {
      displayName: parsed.displayName?.trim() || DEFAULT_OPERADOR.displayName,
      matricula: parsed.matricula?.trim() || '',
      unidadeMcu: parsed.unidadeMcu ? normalizeMcu(parsed.unidadeMcu) : '',
      unidadeSto: parsed.unidadeSto ? normalizeSto(parsed.unidadeSto) : '',
      unidadeOperacional:
        parsed.unidadeOperacional?.trim() || DEFAULT_OPERADOR.unidadeOperacional,
      isGestor: Boolean(parsed.isGestor),
    };
  } catch {
    return DEFAULT_OPERADOR;
  }
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'diario', label: 'Lançamento Diário', icon: ClipboardList },
  { id: 'mensal', label: 'Totais Mensais', icon: BarChart3 },
  { id: 'unidades', label: 'Unidades (MCU)', icon: Building2 },
  { id: 'motivos', label: 'Motivos de Refugo', icon: FolderKanban },
];

function MainWorkspace() {
  const [operadorConfig, setOperadorConfig] = useState<OperadorConfig>(() =>
    loadOperadorConfig()
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('diario');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthISO());
  const [gestorScope, setGestorScope] = useState<string>('ALL');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [entries, setEntries] = useState<LancamentoRefugo[]>([]);
  const [customMotivos, setCustomMotivos] = useState<MotivoRefugo[]>([]);
  const [unidades, setUnidades] = useState<UnidadeCorreios[]>([]);
  const [fechamentos, setFechamentos] = useState<FechamentoMensal[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [refugoModalOpen, setRefugoModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LancamentoRefugo | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [unitSelectorOpen, setUnitSelectorOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  function handleSaveOperadorConfig(next: OperadorConfig) {
    setOperadorConfig(next);
    if (next.isGestor && !operadorConfig.isGestor) {
      setGestorScope('ALL');
    }
    try {
      localStorage.setItem(STORAGE_KEY_OPERADOR, JSON.stringify(next));
    } catch {
      // ignore storage quota issues
    }
  }

  function handleToggleGestor(enabled: boolean) {
    const next: OperadorConfig = {
      ...operadorConfig,
      isGestor: enabled,
    };
    handleSaveOperadorConfig(next);
    if (enabled) {
      setGestorScope('ALL');
      setToast('Modo Gestor ativado: visão consolidada de todas as unidades (MCU).');
    } else {
      setToast(
        operadorConfig.unidadeMcu
          ? `Modo Operador ativo para MCU ${operadorConfig.unidadeMcu}.`
          : `Modo Operador ativo para ${operadorConfig.unidadeOperacional}.`
      );
    }
  }

  function handleSelectUnit(unit: UnidadeCorreios) {
    const next: OperadorConfig = {
      ...operadorConfig,
      unidadeMcu: unit.mcu,
      unidadeSto: unit.sto || '',
      unidadeOperacional: unit.nome,
      isGestor: false,
    };
    handleSaveOperadorConfig(next);
    setGestorScope(unit.mcu);
    setToast(`Unidade ativa definida: MCU ${unit.mcu} — ${unit.nome}.`);
  }

  function handleEnterAsGestor() {
    const next: OperadorConfig = {
      ...operadorConfig,
      isGestor: true,
    };
    handleSaveOperadorConfig(next);
    setGestorScope('ALL');
    setUnitSelectorOpen(false);
    setToast('Modo Gestor ativado: visão consolidada de todas as unidades (MCU).');
  }

  // Real-time Firestore Listeners (Direct access without auth gate)
  useEffect(() => {
    setDataLoading(true);

    const unsubLancamentos = onSnapshot(
      collection(db, 'lancamentos_refugo'),
      (snapshot) => {
        const list: LancamentoRefugo[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LancamentoRefugo, 'id'>),
        }));
        setEntries(list);
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'lancamentos_refugo')
    );

    const unsubMotivos = onSnapshot(
      collection(db, 'motivos_refugo'),
      (snapshot) => {
        const list: MotivoRefugo[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            codigo: String(data.codigo || ''),
            nome: String(data.nome || ''),
            descricao: String(data.descricao || ''),
            categoria: (data.categoria as CategoriaMotivo) || 'Outro',
            ativo: Boolean(data.ativo),
            isPadrao: false,
          };
        });
        setCustomMotivos(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'motivos_refugo')
    );

    const unsubUnidades = onSnapshot(
      collection(db, 'unidades'),
      (snapshot) => {
        const list: UnidadeCorreios[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            mcu: String(data.mcu || d.id),
            sto: data.sto ? String(data.sto) : undefined,
            nome: String(data.nome || ''),
            tipoUnidade: (data.tipoUnidade as TipoUnidade) || 'CDD',
            gestorNome: String(data.gestorNome || ''),
            ativa: Boolean(data.ativa),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        setUnidades(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'unidades')
    );

    const unsubFechamentos = onSnapshot(
      collection(db, 'fechamentos_mensais'),
      (snapshot) => {
        const list: FechamentoMensal[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FechamentoMensal, 'id'>),
        }));
        setFechamentos(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'fechamentos_mensais')
    );

    return () => {
      unsubLancamentos();
      unsubMotivos();
      unsubUnidades();
      unsubFechamentos();
    };
  }, []);

  const allMotivos = useMemo(
    () => [...MOTIVOS_PADRAO_CORREIOS, ...customMotivos],
    [customMotivos]
  );

  const isGestorView = operadorConfig.isGestor && gestorScope === 'ALL';

  const { scopedEntries, scopedFechamentos, scopeLabel, activeOperadorForViews } =
    useMemo(() => {
      if (operadorConfig.isGestor) {
        if (gestorScope === 'ALL') {
          return {
            scopedEntries: entries,
            scopedFechamentos: fechamentos,
            scopeLabel: 'Todas as Unidades (Modo Gestor)',
            activeOperadorForViews: operadorConfig,
          };
        }
        const targetUnit = unidades.find((u) => u.mcu === gestorScope);
        const targetNameSeg = targetUnit ? toSafeIdSegment(targetUnit.nome) : '';
        return {
          scopedEntries: entries.filter((e) => {
            if (e.unidadeMcu) return e.unidadeMcu === gestorScope;
            return targetNameSeg
              ? toSafeIdSegment(e.unidadeOperacional) === targetNameSeg
              : false;
          }),
          scopedFechamentos: fechamentos.filter((f) => {
            if (f.unidadeMcu) return f.unidadeMcu === gestorScope;
            return targetNameSeg
              ? toSafeIdSegment(f.unidadeOperacional) === targetNameSeg
              : false;
          }),
          scopeLabel: targetUnit
            ? `MCU ${targetUnit.mcu} — ${targetUnit.nome}`
            : `MCU ${gestorScope}`,
          activeOperadorForViews: targetUnit
            ? {
                ...operadorConfig,
                unidadeMcu: targetUnit.mcu,
                unidadeOperacional: targetUnit.nome,
              }
            : operadorConfig,
        };
      }

      if (operadorConfig.unidadeMcu) {
        const myMcu = operadorConfig.unidadeMcu;
        const myNameSeg = toSafeIdSegment(operadorConfig.unidadeOperacional);
        return {
          scopedEntries: entries.filter((e) => {
            if (e.unidadeMcu) return e.unidadeMcu === myMcu;
            return toSafeIdSegment(e.unidadeOperacional) === myNameSeg;
          }),
          scopedFechamentos: fechamentos.filter((f) => {
            if (f.unidadeMcu) return f.unidadeMcu === myMcu;
            return toSafeIdSegment(f.unidadeOperacional) === myNameSeg;
          }),
          scopeLabel: `MCU ${myMcu} — ${operadorConfig.unidadeOperacional}`,
          activeOperadorForViews: operadorConfig,
        };
      }

      return {
        scopedEntries: entries,
        scopedFechamentos: fechamentos,
        scopeLabel: operadorConfig.unidadeOperacional,
        activeOperadorForViews: operadorConfig,
      };
    }, [operadorConfig, gestorScope, entries, fechamentos, unidades]);

  function handleOpenNew() {
    setEditingEntry(null);
    setRefugoModalOpen(true);
  }

  function handleEditEntry(entry: LancamentoRefugo) {
    setEditingEntry(entry);
    setRefugoModalOpen(true);
  }

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Lançamento Diário';

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Institutional Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] bg-[#003B6F] text-white flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <CorreiosLogo className="w-9 h-9 shrink-0" />
              <div className="min-w-0">
                <span className="block text-sm font-bold tracking-tight text-white truncate">
                  CONTROLE DE REFUGO
                </span>
                <span className="block text-[11px] text-sky-200 truncate">
                  Correios · Gestão Operacional
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-sky-200 hover:text-white cursor-pointer"
              aria-label="Fechar menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Menu principal">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#FFD400] text-[#00274D] font-bold'
                      : 'text-sky-100 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={() => handleToggleGestor(!operadorConfig.isGestor)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer ${
              operadorConfig.isGestor
                ? 'bg-[#FFD400] text-[#00274D]'
                : 'bg-white/10 text-sky-100 hover:bg-white/15'
            }`}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{operadorConfig.isGestor ? 'Modo Gestor Ativo' : 'Opção de Gestor'}</span>
            </span>
            <span className="text-[10px] uppercase tracking-wider opacity-80">
              {operadorConfig.isGestor ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setUnitSelectorOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Trocar Unidade (MCU)</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="w-full text-left p-2.5 rounded-md bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <p className="text-xs font-bold text-white truncate">
              {operadorConfig.displayName}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-sky-200 mt-0.5 truncate">
              <Building2 className="w-3 h-3 text-[#FFD400] shrink-0" />
              <span className="truncate">
                {operadorConfig.unidadeMcu
                  ? `MCU ${operadorConfig.unidadeMcu} · ${operadorConfig.unidadeOperacional}`
                  : operadorConfig.unidadeOperacional}
              </span>
            </div>
            <p className="text-[10px] text-sky-300 mt-1">
              Editar operador, MCU e perfil
            </p>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span>Correios</span>
                <span aria-hidden="true">/</span>
                <span>Controle de Refugo</span>
                <span aria-hidden="true">/</span>
                <span className="font-semibold text-slate-900 truncate">
                  {activeNavLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                {scopeLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setUnitSelectorOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003B6F] bg-sky-50 hover:bg-sky-100 border border-[#00416B]/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Building2 className="w-3.5 h-3.5 text-[#00416B] shrink-0" />
              <span>Trocar Unidade</span>
            </button>

            {operadorConfig.isGestor && (
              <div className="flex items-center gap-1.5 bg-sky-50 border border-[#00416B]/30 rounded-md px-2.5 py-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00416B] shrink-0" />
                <label htmlFor="gestor-scope-select" className="sr-only">
                  Filtro de Unidade (Modo Gestor)
                </label>
                <select
                  id="gestor-scope-select"
                  value={gestorScope}
                  onChange={(e) => setGestorScope(e.target.value)}
                  className="text-xs font-semibold text-[#003B6F] bg-transparent focus:outline-none cursor-pointer max-w-[190px]"
                >
                  <option value="ALL">Todas as Unidades (Gestor)</option>
                  {unidades.map((u) => (
                    <option key={u.id} value={u.mcu}>
                      MCU {u.mcu} — {u.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-md px-2.5 py-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-[#00416B] shrink-0" />
              <label htmlFor="month-selector" className="sr-only">
                Competência Mensal
              </label>
              <input
                id="month-selector"
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="text-xs font-mono font-semibold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={handleOpenNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#FFD400] hover:bg-[#F0C600] text-[#00274D] border border-[#E5BE00] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Lançamento Rápido</span>
              <span className="sm:hidden">Lançar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {toast && (
            <div
              role="status"
              className="mb-5 flex items-center justify-between gap-3 px-4 py-3 bg-[#003B6F] text-white text-xs font-medium rounded-md shadow-sm no-print"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FFD400] shrink-0" />
                <span>{toast}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-sky-200 hover:text-white cursor-pointer"
                aria-label="Fechar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              entries={scopedEntries}
              unidades={unidades}
              selectedMonth={selectedMonth}
              loading={dataLoading}
              isGestorView={isGestorView}
              scopeLabel={scopeLabel}
              onOpenNewModal={handleOpenNew}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'diario' && (
            <DailyLogView
              entries={scopedEntries}
              motivos={allMotivos}
              unidades={unidades}
              selectedMonth={selectedMonth}
              operadorConfig={activeOperadorForViews}
              loading={dataLoading}
              onEdit={handleEditEntry}
              onToast={setToast}
            />
          )}

          {activeTab === 'mensal' && (
            <MonthlyTotalsView
              entries={scopedEntries}
              motivos={allMotivos}
              unidades={unidades}
              fechamentos={scopedFechamentos}
              selectedMonth={selectedMonth}
              operadorConfig={activeOperadorForViews}
              isGestorView={isGestorView}
              scopeLabel={scopeLabel}
              onToast={setToast}
            />
          )}

          {activeTab === 'unidades' && (
            <UnitsManagementView
              unidades={unidades}
              entries={entries}
              selectedMonth={selectedMonth}
              operadorConfig={operadorConfig}
              onSelectUnit={handleSelectUnit}
              onToggleGestor={handleToggleGestor}
              onToast={setToast}
            />
          )}

          {activeTab === 'motivos' && (
            <ReasonsCatalogView
              motivos={allMotivos}
              entries={scopedEntries}
              selectedMonth={selectedMonth}
              onToast={setToast}
            />
          )}
        </main>

        <footer className="px-4 lg:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 no-print">
          <span>
            CONTROLE DE REFUGO – CORREIOS · Competência ativa:{' '}
            <strong className="text-slate-700">{formatMonthLabel(selectedMonth)}</strong>
          </span>
          <span>{scopeLabel}</span>
        </footer>
      </div>

      <RefugoModal
        open={refugoModalOpen}
        editingEntry={editingEntry}
        entries={entries}
        motivos={allMotivos}
        unidades={unidades}
        operadorConfig={activeOperadorForViews}
        defaultMonth={selectedMonth}
        onClose={() => {
          setRefugoModalOpen(false);
          setEditingEntry(null);
        }}
        onSuccess={(msg) => setToast(msg)}
      />

      <ProfileModal
        open={profileModalOpen}
        operadorConfig={operadorConfig}
        unidades={unidades}
        onSave={handleSaveOperadorConfig}
        onClose={() => setProfileModalOpen(false)}
        onSuccess={(msg) => setToast(msg)}
      />

      <UnitSelectorModal
        open={unitSelectorOpen}
        unidades={unidades}
        operadorConfig={operadorConfig}
        onSelectUnit={handleSelectUnit}
        onEnterSystem={() => setUnitSelectorOpen(false)}
        onEnterAsGestor={handleEnterAsGestor}
        onToast={(msg) => setToast(msg)}
        onClose={() => setUnitSelectorOpen(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainWorkspace />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
