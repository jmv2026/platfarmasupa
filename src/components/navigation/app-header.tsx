'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { UserProfile } from '@/lib/supabase/types';
import { useLanguage, normalizeUserIdioma, SESSION_USER_LANG_INIT_KEY } from '@/lib/i18n/context';
import SignOutButton from '@/app/dashboard/sign-out-button';
import AlterarPasswordModal from '@/components/auth/alterar-password-modal';
import InactivityGuard from './inactivity-guard';

export type NavTab =
  | 'dashboard'
  | 'stocks'
  | 'pedidos'
  | 'historico-pedidos'
  | 'logistica-inversa'
  | 'valorizacao'
  | 'proc-pedidos'
  | 'configuracao';

interface AppHeaderProps {
  userProfile: UserProfile | null;
  userEmail?: string;
  activeTab?: NavTab;
}

interface HeaderShellContextValue {
  isShellMounted: boolean;
  userProfile: UserProfile | null;
  userEmail?: string;
  syncHeaderState: (profile: UserProfile | null, email?: string) => void;
}

const SESSION_HEADER_CACHE_KEY = 'platfarma_header_profile_cache_v1';

const HeaderShellContext = createContext<HeaderShellContextValue>({
  isShellMounted: false,
  userProfile: null,
  userEmail: undefined,
  syncHeaderState: () => {},
});

function resolveTabFromPathname(pathname: string): NavTab {
  const lower = pathname.toLowerCase();
  if (lower.includes('/stocks')) return 'stocks';
  if (lower.includes('/proc_pedidos') || lower.includes('/proc-pedidos')) return 'proc-pedidos';
  if (lower.includes('/logistica-inversa') || lower.includes('/logistica_inversa')) return 'logistica-inversa';
  if (lower.includes('/valorizacao')) return 'valorizacao';
  if (lower.includes('/historico-pedidos')) return 'historico-pedidos';
  if (lower.includes('/pedidos')) return 'pedidos';
  if (lower.includes('/configuracao')) return 'configuracao';
  return 'dashboard';
}

function HeaderBarUI({
  userProfile,
  userEmail,
  activeTab,
}: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { language, setLanguage, t } = useLanguage();
  const [optimisticTab, setOptimisticTab] = useState<NavTab | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [prefetchedRoutes, setPrefetchedRoutes] = useState<Set<string>>(() => new Set());

  const officialTab = activeTab || resolveTabFromPathname(pathname);

  // Limpa o estado otimista e fecha o menu móvel assim que o pathname oficial alcança o destino
  useEffect(() => {
    setOptimisticTab(null);
    setMobileMenuOpen(false);
  }, [pathname]);

  // Ao iniciar a sessão / aplicação, aplicar o idioma predefinido do utilizador (tabela public.users.idioma)
  useEffect(() => {
    if (!userProfile?.id) return;
    try {
      const initializedForUser = sessionStorage.getItem(SESSION_USER_LANG_INIT_KEY);
      if (initializedForUser !== userProfile.id) {
        const userLang = normalizeUserIdioma(userProfile.idioma);
        if (userLang) {
          setLanguage(userLang);
        }
        sessionStorage.setItem(SESSION_USER_LANG_INIT_KEY, userProfile.id);
      }
    } catch {
      // Ignorar caso sessionStorage não esteja disponível
    }
  }, [userProfile?.id, userProfile?.idioma, setLanguage]);

  // Prefetch inteligente por intenção (hover/focus/touch)
  const handleIntentPrefetch = useCallback(
    (href: string) => {
      if (prefetchedRoutes.has(href)) return;
      setPrefetchedRoutes((prev) => {
        const next = new Set(prev);
        next.add(href);
        return next;
      });
      router.prefetch(href);
    },
    [prefetchedRoutes, router]
  );

  // Pré-carregamento em segundo plano (Idle Prefetch) das rotas principais quando o browser estiver ocioso
  useEffect(() => {
    const coreRoutes = ['/dashboard', '/stocks', '/pedidos', '/historico-pedidos'].filter(
      (route) => route !== pathname && !prefetchedRoutes.has(route)
    );
    if (coreRoutes.length === 0) return;

    const runIdlePrefetch = () => {
      coreRoutes.forEach((route, index) => {
        setTimeout(() => {
          handleIntentPrefetch(route);
        }, index * 250);
      });
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleId = (window as any).requestIdleCallback(runIdlePrefetch, { timeout: 2000 });
      return () => (window as any).cancelIdleCallback(idleId);
    } else {
      const timerId = setTimeout(runIdlePrefetch, 1200);
      return () => clearTimeout(timerId);
    }
  }, [pathname, prefetchedRoutes, handleIntentPrefetch]);

  const currentTab = optimisticTab || officialTab;
  const isTransitioning = optimisticTab !== null && optimisticTab !== officialTab;

  const languagesList = [
    { code: 'pt' as const, label: 'PT', full: t.nav.ptFull },
    { code: 'es' as const, label: 'ES', full: t.nav.esFull },
    { code: 'en' as const, label: 'EN', full: t.nav.enFull },
  ];

  const canSeeProcPedidos =
    userProfile?.role === 'gestor' ||
    userProfile?.role === 'admin' ||
    userProfile?.email === 'admin@sermail.pt' ||
    userEmail === 'admin@sermail.pt';

  const canSeeConfiguracao =
    userProfile?.role === 'admin' ||
    userProfile?.email === 'admin@sermail.pt' ||
    userEmail === 'admin@sermail.pt';

  const navItems: Array<{
    tab: NavTab;
    href: string;
    icon: string;
    label: string;
    visible: boolean;
  }> = [
    {
      tab: 'dashboard',
      href: '/dashboard',
      icon: 'dashboard',
      label: t.nav.dashboard,
      visible: true,
    },
    {
      tab: 'stocks',
      href: '/stocks',
      icon: 'inventory_2',
      label: t.nav.stocks,
      visible: true,
    },
    {
      tab: 'pedidos',
      href: '/pedidos',
      icon: 'add_shopping_cart',
      label: t.nav.criarPedido,
      visible: true,
    },
    {
      tab: 'historico-pedidos',
      href: '/historico-pedidos',
      icon: 'receipt_long',
      label: t.nav.historicoPedidos,
      visible: true,
    },
    {
      tab: 'logistica-inversa',
      href: '/logistica-inversa',
      icon: 'assignment_return',
      label: t.nav.logisticaInversa,
      visible:
        userProfile?.role === 'admin' ||
        userProfile?.role === 'gestor' ||
        userProfile?.role === 'user3',
    },
    {
      tab: 'valorizacao',
      href: '/valorizacao',
      icon: 'euro',
      label: language === 'en' ? 'Valuation' : language === 'es' ? 'Valoración' : 'Valorização',
      visible: true,
    },
    {
      tab: 'proc-pedidos',
      href: '/Proc_Pedidos',
      icon: 'fact_check',
      label: t.nav.procPedidos,
      visible: canSeeProcPedidos,
    },
    {
      tab: 'configuracao',
      href: '/configuracao',
      icon: 'settings',
      label: t.nav.configuracao,
      visible: canSeeConfiguracao,
    },
  ];

  return (
    <header className="bg-white border-b border-slate-200/80 shadow-[0_1px_3px_0_rgba(0,40,30,0.03)] sticky top-0 z-30 transition-all">
      {/* Top Menu Row */}
      <div className="w-full px-3 sm:px-6 min-h-14 sm:min-h-16 py-2 xl:py-1.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-5 min-w-0 flex-1">
          {/* Botão Menu Mobile (< 768px) à esquerda com texto "Menu" acima */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Fechar Menu Principal' : 'Abrir Menu Principal'}
            className="md:hidden inline-flex flex-col items-center justify-center px-2 py-1 rounded-lg border border-lime-400 bg-slate-50 hover:bg-slate-100 text-sermail-green-dark transition-colors cursor-pointer shrink-0"
          >
            <span className="text-[9px] font-bold uppercase tracking-wider leading-none mb-0.5">Menu</span>
            <span className="material-symbols-outlined text-lg leading-none" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>

          <div className="flex flex-col items-start gap-0.5 shrink-0">
            <img
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuCnkcXW31nD71g-vuvCogM_z_BQZYp3SeYlcPR9lObd0zi9HRBQLH095qBoZinA-Ox1WGs2p4GnbxdG6x_SyJacxhAEC8ePoOTFdVI_u8bi5Jz8urQ-1CGoQ-GLBrcYgguObeMYGS3nk6bnr3sz5sBFS2jgvNJ4q2dD3yvulEH__TQ89del8tYF83X-KLnVQ8LmQORLqrmMFqwy3hANJ47Ndo2MfkhLHNWlMpcIv_xjQCfIXFJ6ZrBmF-2FQOqHQLzu"
              alt="Sermail Logo"
              className="h-7 sm:h-8 max-w-[120px] sm:max-w-[140px] object-contain"
            />
            <div className="flex items-center gap-1.5">
              <span className="font-headline font-bold text-sermail-green-dark text-xs tracking-tight whitespace-nowrap">
                {t.nav.plataformaFarma}
              </span>
              <span
                className="w-2 h-2 rounded-full bg-sermail-lime-vibrant animate-pulse shrink-0"
                title="Sistema Online"
              ></span>
            </div>
          </div>

          {/* Navigation Links (Desktop/Tablet >= 768px, com wrap fluido) */}
          <nav className="hidden md:flex items-center gap-1.5 flex-wrap" aria-label="Menu Principal">
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const isActive = currentTab === item.tab;
                const isLoadingThisTab = isTransitioning && optimisticTab === item.tab;
                return (
                  <Link
                    key={item.tab}
                    href={item.href}
                    prefetch="auto"
                    onMouseEnter={() => handleIntentPrefetch(item.href)}
                    onFocus={() => handleIntentPrefetch(item.href)}
                    onTouchStart={() => handleIntentPrefetch(item.href)}
                    onClick={() => {
                      if (officialTab !== item.tab) {
                        setOptimisticTab(item.tab);
                      }
                    }}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 leading-none border border-lime-400 transition-all whitespace-nowrap ${
                      isActive
                        ? 'bg-sermail-green text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-sermail-green-dark hover:bg-slate-100/90 font-medium'
                    }`}
                  >
                    {isLoadingThisTab ? (
                      <span
                        className="w-3.5 h-3.5 border-2 border-sermail-lime-border border-t-transparent rounded-full animate-spin shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={`material-symbols-outlined text-sm ${
                          isActive ? 'text-sermail-lime-border' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    )}
                    {item.label}
                  </Link>
                );
              })}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="text-right hidden sm:block max-w-[160px] truncate">
            <p className="text-xs font-semibold text-slate-900 leading-tight truncate">
              {userProfile?.full_name || userEmail}
            </p>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5 truncate">
              {userProfile?.empresa || 'Sermail'}
            </p>
          </div>

          <div className="flex flex-col items-end gap-1">
            <SignOutButton />

            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-400 bg-slate-100 border border-slate-200 rounded-lg opacity-60 cursor-not-allowed"
              title={`${t.nav.alterarPassword} (Inativo)`}
            >
              <span className="material-symbols-outlined text-sm text-slate-400">lock_reset</span>
              <span className="hidden lg:inline">{t.nav.alterarPassword}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Menu Desdobrável Responsivo para Mobile, Tablet e Janelas Estreitas */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="md:hidden border-t border-slate-200/80 bg-white px-3 sm:px-6 py-3 shadow-inner"
        >
          <div className="sm:hidden pb-2.5 mb-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {userProfile?.full_name || userEmail}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {userProfile?.empresa || 'Sermail'}
              </p>
            </div>
          </div>

          <nav className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2" aria-label="Menu Principal Responsivo">
            {navItems
              .filter((item) => item.visible)
              .map((item) => {
                const isActive = currentTab === item.tab;
                const isLoadingThisTab = isTransitioning && optimisticTab === item.tab;
                return (
                  <Link
                    key={`mobile-${item.tab}`}
                    href={item.href}
                    prefetch="auto"
                    onMouseEnter={() => handleIntentPrefetch(item.href)}
                    onTouchStart={() => handleIntentPrefetch(item.href)}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (officialTab !== item.tab) {
                        setOptimisticTab(item.tab);
                      }
                    }}
                    className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 border border-lime-400 transition-all ${
                      isActive
                        ? 'bg-sermail-green text-white shadow-xs font-bold'
                        : 'bg-slate-50/70 text-slate-700 hover:text-sermail-green-dark hover:bg-slate-100'
                    }`}
                  >
                    {isLoadingThisTab ? (
                      <span
                        className="w-3.5 h-3.5 border-2 border-sermail-lime-border border-t-transparent rounded-full animate-spin shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className={`material-symbols-outlined text-base ${
                          isActive ? 'text-sermail-lime-border' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    )}
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
          </nav>
        </div>
      )}

      {/* Sub-bar abaixo do menu de topo com os 3 botões de idioma */}
      <div className="bg-slate-50/90 border-t border-slate-200/60 px-3 sm:px-6 py-1.5 transition-colors">
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          {/* Indicador de navegação contextual */}
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="material-symbols-outlined text-xs text-sermail-green">domain</span>
            <span className="hidden sm:inline font-medium">Sermail Farma</span>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="font-semibold text-slate-900">
              {currentTab === 'dashboard' && t.nav.dashboard}
              {currentTab === 'stocks' && t.nav.stocks}
              {currentTab === 'pedidos' && t.nav.criarPedido}
              {currentTab === 'historico-pedidos' && t.nav.historicoPedidos}
              {currentTab === 'logistica-inversa' && t.nav.logisticaInversa}
              {currentTab === 'proc-pedidos' && t.nav.procPedidos}
              {currentTab === 'configuracao' && t.nav.configuracao}
            </span>
          </div>

          {/* Grupo com os 3 botões de alteração de língua: PT, ES, EN */}
          <div className="flex items-center gap-1.5" role="group" aria-label="Seleção de Idioma">
            <span className="text-[11px] font-semibold text-slate-500 mr-1 hidden xs:inline">
              {t.nav.languageLabel}
            </span>

            {languagesList.map((lang) => {
              const isActive = language === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  title={`${lang.full} (${lang.label})`}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-bold inline-flex items-center justify-center border border-lime-400 transition-all cursor-pointer select-none ${
                    isActive
                      ? 'bg-sermail-green text-white shadow-xs scale-105'
                      : 'bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="tracking-wide">{lang.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal de Alteração de Password acessível a partir da barra de navegação */}
      <AlterarPasswordModal
        isOpen={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        userEmail={userProfile?.email || userEmail}
      />
    </header>
  );
}

/**
 * Shell persistente montado no RootLayout: mantém a barra de navegação viva e interativa
 * durante todas as transições de página (incluindo durante a exibição de loading.tsx).
 */
export function PersistentAppShell({
  initialProfile,
  initialEmail,
  initialInactivityMinutes = 60,
  children,
}: {
  initialProfile: UserProfile | null;
  initialEmail?: string;
  initialInactivityMinutes?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [userProfile, setUserProfile] = useState<UserProfile | null>(initialProfile);
  const [userEmail, setUserEmail] = useState<string | undefined>(initialEmail);

  // Sincronizar quando as props do servidor mudam (ex: após login/refresh)
  useEffect(() => {
    if (initialProfile) {
      setUserProfile(initialProfile);
    }
    if (initialEmail) {
      setUserEmail(initialEmail);
    }
  }, [initialProfile, initialEmail]);

  // Restaurar cache de sessão se necessário durante transições rápidas após login
  useEffect(() => {
    if (userProfile || typeof window === 'undefined') return;
    try {
      const raw = sessionStorage.getItem(SESSION_HEADER_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.profile) setUserProfile(parsed.profile);
        if (parsed?.email) setUserEmail(parsed.email);
      }
    } catch {
      // Ignorar
    }
  }, [userProfile]);

  const syncHeaderState = useCallback((profile: UserProfile | null, email?: string) => {
    if (profile) {
      setUserProfile((prev) => {
        if (
          prev?.id === profile.id &&
          prev?.role === profile.role &&
          prev?.full_name === profile.full_name &&
          prev?.empresa === profile.empresa &&
          prev?.idioma === profile.idioma
        ) {
          return prev;
        }
        return profile;
      });
    }
    if (email) {
      setUserEmail((prev) => (prev === email ? prev : email));
    }
    try {
      if (profile || email) {
        sessionStorage.setItem(
          SESSION_HEADER_CACHE_KEY,
          JSON.stringify({ profile, email })
        );
      }
    } catch {
      // Ignorar
    }
  }, []);

  const isLoginRoute = pathname.startsWith('/login');

  return (
    <HeaderShellContext.Provider
      value={{
        isShellMounted: true,
        userProfile,
        userEmail,
        syncHeaderState,
      }}
    >
      {!isLoginRoute && (
        <HeaderBarUI userProfile={userProfile} userEmail={userEmail} />
      )}
      {!isLoginRoute && (userProfile || userEmail) && (
        <InactivityGuard
          initialMinutes={initialInactivityMinutes}
          userId={userProfile?.id}
          enabled={!isLoginRoute}
        />
      )}
      {children}
    </HeaderShellContext.Provider>
  );
}

/**
 * Componente usado pelas páginas: se o PersistentAppShell estiver ativo no RootLayout,
 * apenas sincroniza os dados de perfil sem duplicar o <header> dentro do limite de <Suspense>.
 */
export default function AppHeader({
  userProfile,
  userEmail,
  activeTab,
}: AppHeaderProps) {
  const { isShellMounted, syncHeaderState } = useContext(HeaderShellContext);

  useEffect(() => {
    if (isShellMounted && (userProfile || userEmail)) {
      syncHeaderState(userProfile, userEmail);
    }
  }, [isShellMounted, userProfile, userEmail, syncHeaderState]);

  if (isShellMounted) {
    return null;
  }

  return (
    <HeaderBarUI
      userProfile={userProfile}
      userEmail={userEmail}
      activeTab={activeTab}
    />
  );
}
