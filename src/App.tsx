import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ActiveTab,
  BOOTSTRAPPED_ADMIN_EMAIL,
  CategoriaMotivo,
  FechamentoMensal,
  LancamentoRefugo,
  MOTIVOS_PADRAO_CORREIOS,
  MotivoRefugo,
  UserProfile,
} from './types/refugo';
import { formatMonthLabel, getCurrentMonthISO } from './utils/formatters';
import { CorreiosLogo } from './components/CorreiosLogo';
import { DailyLogView } from './components/DailyLogView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { MonthlyTotalsView } from './components/MonthlyTotalsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReasonsCatalogView } from './components/ReasonsCatalogView';
import { RefugoModal } from './components/RefugoModal';

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'diario', label: 'Lançamento Diário', icon: ClipboardList },
  { id: 'mensal', label: 'Totais Mensais', icon: BarChart3 },
  { id: 'motivos', label: 'Motivos de Refugo', icon: FolderKanban },
];

function MainWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('diario');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthISO());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [entries, setEntries] = useState<LancamentoRefugo[]>([]);
  const [customMotivos, setCustomMotivos] = useState<MotivoRefugo[]>([]);
  const [fechamentos, setFechamentos] = useState<FechamentoMensal[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [refugoModalOpen, setRefugoModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LancamentoRefugo | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // 1. Auth Listener & Profile Bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setEntries([]);
        setCustomMotivos([]);
        setFechamentos([]);
        setAuthReady(true);
        setDataLoading(false);
        return;
      }

      const isAdmin =
        user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;
      const profileRef = doc(db, 'users', user.uid);

      try {
        const snap = await getDoc(profileRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setUserProfile(data);
        } else {
          const newProfile: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'Operador Correios',
            email: user.email || '',
            matricula: '',
            unidadeOperacional: 'CDD Centro',
            role: isAdmin ? 'admin' : 'operador',
          };
          await setDoc(profileRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile(newProfile);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // 2. Real-time Firestore Listeners
  useEffect(() => {
    if (!authReady || !firebaseUser || !userProfile) return;

    setDataLoading(true);
    const isAdminUser =
      firebaseUser.emailVerified &&
      firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

    const unsubProfile = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setUserProfile(snap.data() as UserProfile);
        }
      },
      (err) =>
        handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`)
    );

    const lancamentosQuery = isAdminUser
      ? collection(db, 'lancamentos_refugo')
      : query(
          collection(db, 'lancamentos_refugo'),
          where('ownerId', '==', firebaseUser.uid)
        );

    const unsubLancamentos = onSnapshot(
      lancamentosQuery,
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

    const motivosQuery = isAdminUser
      ? collection(db, 'motivos_refugo')
      : query(
          collection(db, 'motivos_refugo'),
          where('ownerId', '==', firebaseUser.uid)
        );

    const unsubMotivos = onSnapshot(
      motivosQuery,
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
            ownerId: String(data.ownerId || ''),
          };
        });
        setCustomMotivos(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'motivos_refugo')
    );

    const fechamentosQuery = isAdminUser
      ? collection(db, 'fechamentos_mensais')
      : query(
          collection(db, 'fechamentos_mensais'),
          where('ownerId', '==', firebaseUser.uid)
        );

    const unsubFechamentos = onSnapshot(
      fechamentosQuery,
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
      unsubProfile();
      unsubLancamentos();
      unsubMotivos();
      unsubFechamentos();
    };
  }, [authReady, firebaseUser, userProfile?.uid]);

  const allMotivos = useMemo(
    () => [...MOTIVOS_PADRAO_CORREIOS, ...customMotivos],
    [customMotivos]
  );

  function handleOpenNew() {
    setEditingEntry(null);
    setRefugoModalOpen(true);
  }

  function handleEditEntry(entry: LancamentoRefugo) {
    setEditingEntry(entry);
    setRefugoModalOpen(true);
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center">
        <div className="text-center space-y-3">
          <CorreiosLogo className="w-11 h-11 mx-auto animate-pulse" />
          <p className="text-sm font-medium text-slate-600">
            Carregando Controle de Refugo...
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <LoginView />;
  }

  const activeNavLabel =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Lançamento Diário';

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex">
      {/* Mobile Backdrop */}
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
          {/* Brand Lockup */}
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

          {/* Primary Navigation */}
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

        {/* Operator & Unit Footer */}
        <div className="p-4 border-t border-white/10 space-y-2.5">
          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="w-full text-left p-2.5 rounded-md bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <p className="text-xs font-bold text-white truncate">
              {userProfile.displayName}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-sky-200 mt-0.5 truncate">
              <Building2 className="w-3 h-3 text-[#FFD400] shrink-0" />
              <span className="truncate">{userProfile.unidadeOperacional}</span>
            </div>
            <p className="text-[10px] text-sky-300 mt-1">
              Editar unidade e matrícula
            </p>
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-sky-100 hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair do Sistema</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20">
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
                Gestão e acompanhamento de objetos destinados a refugo.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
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

        {/* Viewport */}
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
              entries={entries}
              selectedMonth={selectedMonth}
              loading={dataLoading}
              onOpenNewModal={handleOpenNew}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'diario' && (
            <DailyLogView
              entries={entries}
              motivos={allMotivos}
              selectedMonth={selectedMonth}
              userProfile={userProfile}
              loading={dataLoading}
              onEdit={handleEditEntry}
              onToast={setToast}
            />
          )}

          {activeTab === 'mensal' && (
            <MonthlyTotalsView
              entries={entries}
              motivos={allMotivos}
              fechamentos={fechamentos}
              selectedMonth={selectedMonth}
              userProfile={userProfile}
              onToast={setToast}
            />
          )}

          {activeTab === 'motivos' && (
            <ReasonsCatalogView
              motivos={allMotivos}
              entries={entries}
              selectedMonth={selectedMonth}
              userProfile={userProfile}
              onToast={setToast}
            />
          )}
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="px-4 lg:px-8 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 no-print">
          <span>
            CONTROLE DE REFUGO – CORREIOS · Competência ativa:{' '}
            <strong className="text-slate-700">{formatMonthLabel(selectedMonth)}</strong>
          </span>
          <span>Unidade: {userProfile.unidadeOperacional}</span>
        </footer>
      </div>

      {/* Modals */}
      <RefugoModal
        open={refugoModalOpen}
        editingEntry={editingEntry}
        entries={entries}
        motivos={allMotivos}
        userProfile={userProfile}
        defaultMonth={selectedMonth}
        onClose={() => {
          setRefugoModalOpen(false);
          setEditingEntry(null);
        }}
        onSuccess={(msg) => setToast(msg)}
      />

      <ProfileModal
        open={profileModalOpen}
        userProfile={userProfile}
        onClose={() => setProfileModalOpen(false)}
        onSuccess={(msg) => setToast(msg)}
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
