import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation, Navigate, useNavigate } from 'react-router';
import GlobalSearchBar from './components/GlobalSearchBar';
import DawahChatbot from './components/DawahChatbot';
import VoiceCommandCenter from './components/VoiceCommandCenter';
import TopCareRadarDropdown from './components/TopCareRadarDropdown';
import CarePlanDrawer from './components/CarePlanDrawer';
import PortalUsageTracker from './components/PortalUsageTracker';
import { BrandLogo } from './components/BrandLogo';
import { ThemeSwitcher, FirstLoginThemePrompt } from './components/ThemeSwitcher';
import QuickAddMenu, { MobileLauncherSheet, MobileQuickAddSheet, renderMenuIcon } from './components/QuickAddMenu';
import { getSidebarMenuItems } from './lib/menuConfig';
import { apiFetch } from './lib/api';
import { toBanglaDigits } from './lib/dhakaTime';
import {
  Menu, X, LogOut, Globe, Sparkles, Loader2, Home, Settings,
  HelpCircle, Plus, LayoutGrid, CheckSquare, Users, Clock, LayoutDashboard, BookOpen
} from 'lucide-react';
import { cn } from './lib/utils';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CareRadarProvider, useCareRadar } from './contexts/CareRadarContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { TourProvider, useTour } from './tour/TourProvider';
import TourPrompt from './tour/TourPrompt';
import TourOverlay from './tour/TourOverlay';

const HomeLauncher = lazy(() => import('./pages/HomeLauncher'));
const HelpAndTour = lazy(() => import('./pages/HelpAndTour'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Contacts = lazy(() => import('./pages/Contacts'));
const ContactProfile = lazy(() => import('./pages/ContactProfile'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Activities = lazy(() => import('./pages/Activities'));
const Categories = lazy(() => import('./pages/Categories'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Login = lazy(() => import('./pages/Login'));
const MemberHome = lazy(() => import('./pages/MemberHome'));
const MemberDashboard = lazy(() => import('./pages/MemberDashboard'));
const PublicProfile = lazy(() => import('./pages/PublicProfile'));
const AdminAccounts = lazy(() => import('./pages/AdminAccounts'));
const AIDashboard = lazy(() => import('./pages/AIDashboard'));
const MyDawahTrack = lazy(() => import('./pages/MyDawahTrack'));
const MyTime = lazy(() => import('./pages/MyTime'));
const MyCircle = lazy(() => import('./pages/MyCircle'));
const MyCirclePerson = lazy(() => import('./pages/MyCirclePerson'));
const Monitoring = lazy(() => import('./pages/Monitoring'));
const IslamicQa = lazy(() => import('./pages/IslamicQa'));
const AdminKnowledgeBase = lazy(() => import('./pages/AdminKnowledgeBase'));

function PageFallback() {
  return (
    <div className="py-16 flex items-center justify-center">
      <div className="glass px-5 py-3 rounded-2xl flex items-center gap-2.5 text-xs text-muted">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        <span>লোড হচ্ছে...</span>
      </div>
    </div>
  );
}

function ForestBackdrop() {
  const { resolvedTheme } = useTheme();
  if (resolvedTheme !== 'forest') return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
      {/* Ambient glowing forest orbs */}
      <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-accent/12 blur-[120px]" />
      <div className="absolute top-12 -right-24 w-[420px] h-[420px] rounded-full bg-moss/30 blur-[130px]" />
      <div className="absolute -bottom-32 right-10 w-[440px] h-[440px] rounded-full bg-copper/12 blur-[130px]" />

      {/* Distant misty mountain ridge silhouette */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-full h-56 opacity-40"
      >
        <path
          d="M0,256L96,218.7C192,181,384,107,576,117.3C768,128,960,224,1152,234.7C1344,245,1440,171,1440,171L1440,320L0,320Z"
          fill="rgba(14, 34, 28, 0.55)"
        />
        <path
          d="M0,288L120,245.3C240,203,480,117,720,138.7C960,160,1200,288,1320,298.7L1440,309L1440,320L0,320Z"
          fill="rgba(8, 19, 15, 0.72)"
        />
      </svg>
    </div>
  );
}

function HeaderTourButton() {
  const { startTour } = useTour();
  return (
    <button
      type="button"
      onClick={() => startTour()}
      title="অ্যাপ গাইড — ইন্টারেক্টিভ ওয়াকথ্রু"
      aria-label="অ্যাপ গাইড"
      className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-full glass-2 hover:border-accent/45 text-xs font-medium text-accent-strong flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
    >
      <HelpCircle className="w-3.5 h-3.5 text-accent shrink-0" />
      <span className="hidden 2xl:inline whitespace-nowrap">অ্যাপ গাইড</span>
    </button>
  );
}

function Sidebar({
  isOpen,
  onClose,
  badgeCounts,
}: {
  isOpen: boolean;
  onClose: () => void;
  badgeCounts: { care: number; reports: number; voice: number };
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, featureFlags } = useAuth();

  if (!user) return null;

  const { main, footer } = getSidebarMenuItems({
    role: user.role,
    permissions: user.permissions,
    featureFlags,
  });

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const renderBadge = (badgeType?: 'care' | 'voice' | 'reports') => {
    if (!badgeType) return null;
    const count =
      badgeType === 'care'
        ? badgeCounts.care
        : badgeType === 'voice'
        ? badgeCounts.voice
        : badgeCounts.reports;
    if (!count || count <= 0) return null;
    return (
      <span className="px-1.5 py-0.5 rounded-full bg-bad-soft border border-bad-line text-bad-text text-[10px] font-bold tabular-nums shrink-0">
        {toBanglaDigits(count)}
      </span>
    );
  };

  const isMenuActive = (itemRoute: string) => {
    if (itemRoute === '/') return location.pathname === '/';
    const [basePath, queryStr] = itemRoute.split('?');
    if (queryStr) {
      return location.pathname === basePath && location.search === `?${queryStr}`;
    }
    return location.pathname === basePath || location.pathname.startsWith(`${basePath}/`);
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-scrim z-[65] lg:hidden backdrop-blur-sm transition-opacity"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "w-[280px] max-w-[85vw] lg:w-64 max-lg:bg-surface-solid max-lg:border-r max-lg:border-line-2 max-lg:shadow-2xl lg:glass flex flex-col fixed top-0 left-0 z-[70] lg:z-50 h-dvh transition-transform duration-300 ease-in-out lg:translate-x-0 lg:top-4 lg:left-4 lg:h-[calc(100vh-2rem)] lg:rounded-[24px] overflow-hidden no-print",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand Header */}
        <div className="p-4 border-b border-line-1 flex flex-col items-center justify-center relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3.5 right-3.5 p-2 text-muted hover:text-text lg:hidden rounded-lg hover:bg-surface-1"
            aria-label="মেনু বন্ধ করুন"
          >
            <X className="w-5 h-5" />
          </button>
          <BrandLogo size="md" className="mb-1.5" />
          <h2 className="text-sm font-serif italic tracking-tight text-text leading-tight text-center">
            Kotbari Dawah Movement
          </h2>
          <p className="eyebrow mt-0.5 text-[9px] text-muted">কোটবাড়ি দাওয়াহ পোর্টাল</p>
        </div>

        {/* User Card inside Sidebar */}
        <div className="p-3 mx-3 mt-3 rounded-2xl glass-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-accent/30 to-accent-deep/10 border border-accent/35 flex items-center justify-center text-accent-strong font-bold text-sm shrink-0">
              {user.contact?.name ? user.contact.name.charAt(0) : user.username.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-text truncate">
                {user.contact?.name || user.username}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium border ${
                    user.role === 'admin'
                      ? 'bg-accent/15 text-accent-strong border-accent/30'
                      : user.role === 'responsible'
                      ? 'bg-soon/15 text-soon border-soon/30'
                      : 'bg-surface-2 text-text border-line-2'
                  }`}
                >
                  {user.role === 'admin' ? 'অ্যাডমিন' : user.role === 'responsible' ? 'দায়িত্বশীল' : 'সদস্য'}
                </span>
                {user.isPublic && (
                  <Link
                    to={`/p/${user.shareSlug || user.username}`}
                    target="_blank"
                    className="text-[10px] text-accent hover:underline flex items-center gap-0.5"
                    title="পাবলিক প্রোফাইল প্রিভিউ"
                  >
                    <Globe className="w-2.5 h-2.5" />
                    Public
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links from menuConfig */}
        <nav data-tour="sidebar-nav" className="flex-1 p-3 space-y-1.5 overflow-y-auto mt-1">
          {main.map((item) => {
            const active = isMenuActive(item.route);
            return (
              <Link
                key={item.id}
                to={item.route}
                onClick={onClose}
                title={item.englishTooltip}
                data-menu-id={item.id}
                className={cn(
                  "relative flex items-center justify-between gap-2.5 px-3 py-2.5 min-h-[46px] rounded-xl transition-all",
                  active
                    ? "bg-accent/18 text-text border border-accent/40 shadow-[0_4px_14px_rgba(52,211,153,0.14)]"
                    : "text-text/85 hover:bg-surface-2 hover:text-text border border-transparent"
                )}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-full bg-accent"
                    aria-hidden="true"
                  />
                )}
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={cn(
                      "w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                      active ? "bg-accent text-accent-ink" : "bg-surface-2 text-accent"
                    )}
                  >
                    {renderMenuIcon(item.iconName, "w-4 h-4")}
                  </span>
                  <div className="min-w-0">
                    <div className={cn("text-[13px] lg:text-xs font-semibold truncate", active ? "text-text" : "text-text")}>
                      {item.titleBn}
                    </div>
                    <div className="text-[11px] lg:text-[10px] text-text/70 lg:text-muted truncate leading-tight mt-0.5">
                      {item.actionSubtitleBn}
                    </div>
                  </div>
                </div>
                {renderBadge(item.badgeType)}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Section: Footer Menu Items & Logout */}
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-line-2 bg-surface-2/85 space-y-1">
          {footer.map((item) => {
            const active = isMenuActive(item.route);
            return (
              <Link
                key={item.id}
                to={item.route}
                onClick={onClose}
                title={item.englishTooltip}
                data-menu-id={item.id}
                className={cn(
                  "relative flex items-center gap-2.5 px-3 py-2 min-h-[42px] rounded-xl text-[13px] lg:text-xs transition-all",
                  active
                    ? "text-text bg-accent/18 border border-accent/35 font-semibold"
                    : "text-text/85 hover:text-text hover:bg-surface-2 border border-transparent font-medium"
                )}
              >
                {renderMenuIcon(item.iconName, "w-4 h-4 shrink-0 text-accent")}
                <span className="truncate">{item.titleBn}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2.5 px-3 py-2 min-h-[42px] rounded-xl text-[13px] lg:text-xs transition-all w-full text-bad-text hover:bg-bad-soft border border-transparent hover:border-bad-line cursor-pointer font-semibold"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>লগআউট</span>
          </button>
        </div>
      </aside>
    </>
  );
}

function ProtectedShellInner() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mobileLauncherOpen, setMobileLauncherOpen] = useState(false);
  const [mobileQuickAddOpen, setMobileQuickAddOpen] = useState(false);
  const [badgeCounts, setBadgeCounts] = useState({ care: 0, reports: 0, voice: 0 });

  const location = useLocation();
  const { user, isAdmin, isCoordinator, hasPermission, featureFlags } = useAuth();
  const { stats: careStats } = useCareRadar();

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setMobileLauncherOpen(false);
    setMobileQuickAddOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!user || !isCoordinator) return;
    const loadCounts = async () => {
      try {
        const res = await apiFetch('/api/portal/home-summary');
        if (res.ok) {
          const data = await res.json();
          setBadgeCounts({
            care: (data.urgentCareCount ?? 0) + (data.soonCareCount ?? 0),
            reports: data.newReportsTodayCount ?? 0,
            voice: data.pendingVoiceReviewsCount ?? 0,
          });
        }
      } catch {
        // ignore
      }
    };
    loadCounts();
    window.addEventListener('voice-data-mutated', loadCounts);
    return () => window.removeEventListener('voice-data-mutated', loadCounts);
  }, [user, isCoordinator, careStats.urgent, careStats.soon]);

  if (!user) return null;

  const canAiCenter = isAdmin || user.role === 'member' || hasPermission('useVoiceUpdate');
  const memberFourthRoute = featureFlags.featureIslamicQa ? '/islamic-qa' : '/my-time';
  const memberFourthActive = featureFlags.featureIslamicQa
    ? location.pathname.startsWith('/islamic-qa')
    : location.pathname.startsWith('/my-time');

  return (
    <TourProvider onSetMobileMenuOpen={setIsMobileMenuOpen}>
      <div className="min-h-screen flex flex-col text-text font-sans relative overflow-x-clip">
        <ForestBackdrop />

        <div className="flex flex-1 relative">
          <Sidebar
            isOpen={isMobileMenuOpen}
            onClose={() => setIsMobileMenuOpen(false)}
            badgeCounts={badgeCounts}
          />

          <div className="flex-1 lg:pl-[280px] flex flex-col min-w-0">
            {/* Floating Glass Top Header with ⌘K Search, Permanent + নতুন যোগ করুন & Tools */}
            <div className="sticky top-0 z-30 px-3 sm:px-6 md:px-8 pt-2.5 sm:pt-4 no-print">
              <header className="max-lg:bg-surface-solid/95 max-lg:backdrop-blur-md max-lg:border max-lg:border-line-2 max-lg:shadow-lg lg:glass rounded-[20px] flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-5 py-2 max-w-6xl mx-auto">
                <div className="flex items-center gap-2 shrink-0 lg:hidden">
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(true)}
                    className="min-w-[40px] min-h-[40px] px-2 text-text bg-surface-2/80 border border-line-1 rounded-xl hover:bg-surface-3 transition-colors flex items-center justify-center gap-1.5"
                    aria-label="মেনু খুলুন"
                  >
                    <Menu className="w-5 h-5" />
                    <span className="text-xs font-semibold sm:hidden">মেনু</span>
                  </button>
                </div>

                <div className="flex-1 flex items-center justify-end lg:justify-between gap-1.5 sm:gap-3 min-w-0">
                  <GlobalSearchBar />

                  <div data-tour="header-tools" className="flex items-center gap-1.5 sm:gap-2 shrink-0 text-xs">
                    <QuickAddMenu />
                    <HeaderTourButton />
                    <ThemeSwitcher />
                    {isCoordinator && <TopCareRadarDropdown />}

                    {canAiCenter && (
                      <Link
                        to="/ai-dashboard"
                        className="hidden 2xl:flex whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full bg-accent/14 hover:bg-accent/22 border border-accent/35 text-accent-strong font-medium items-center gap-1.5 transition-all"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-accent" />
                        <span>ভয়েস ও এআই</span>
                      </Link>
                    )}

                    <span className="hidden 2xl:inline whitespace-nowrap shrink-0 text-muted font-medium">
                      {user.contact?.name || user.username} · {user.role === 'admin' ? 'অ্যাডমিন' : user.role === 'responsible' ? 'দায়িত্বশীল' : 'সদস্য'}
                    </span>
                  </div>
                </div>
              </header>
            </div>

            <main className="relative z-10 flex-1 px-4 sm:px-6 md:px-8 py-5 sm:py-6 pb-36 lg:pb-8 flex flex-col min-w-0 overflow-x-hidden">
              <div className="flex-1 w-full max-w-6xl mx-auto">
                <FirstLoginThemePrompt />
                <Suspense fallback={<PageFallback />}>
                  <Routes>
                    <Route path="/" element={<HomeLauncher />} />
                    <Route path="/today" element={isCoordinator ? <Dashboard /> : <Navigate to="/my-track" replace />} />
                    <Route path="/home" element={<MemberHome />} />
                    <Route path="/help" element={<HelpAndTour />} />
                    <Route path="/my-track" element={<MyDawahTrack />} />
                    <Route path="/my-time" element={<MyTime />} />
                    <Route path="/my-circle" element={<MyCircle />} />
                    <Route path="/my-circle/:contactId" element={<MyCirclePerson />} />
                    <Route path="/my-reports" element={<MyDawahTrack initialTab="weekly" />} />
                    <Route path="/my-settings" element={<MyDawahTrack initialTab="privacy" />} />
                    <Route path="/monitoring" element={isCoordinator ? <Monitoring /> : <Navigate to="/my-track" replace />} />
                    <Route path="/ai-dashboard" element={canAiCenter ? <AIDashboard /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="/my-dashboard" element={<MemberDashboard />} />
                    <Route path="/contacts" element={<Contacts />} />
                    <Route path="/contacts/:id" element={<ContactProfile />} />
                    <Route path="/categories" element={<Categories />} />
                    <Route path="/activities" element={<Activities />} />
                    <Route path="/analytics" element={<Analytics />} />
                    <Route path="/islamic-qa" element={<IslamicQa />} />
                    <Route path="/knowledge-base" element={(isAdmin || featureFlags.featureIslamicQa) ? <AdminKnowledgeBase /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="/admin/accounts" element={isAdmin ? <AdminAccounts /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="/admin/knowledge-base" element={(isAdmin || featureFlags.featureIslamicQa) ? <AdminKnowledgeBase /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="/settings" element={isAdmin ? <SettingsPage /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </div>
            </main>
          </div>
        </div>

        {/* High-Contrast Mobile Bottom Navigation for ALL roles with Center Floating + Button */}
        <nav
          data-tour="mobile-bottom-nav"
          aria-label="মোবাইল নেভিগেশন"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-[64px] pb-[env(safe-area-inset-bottom)] bg-surface-solid/98 backdrop-blur-xl border-t border-line-2 shadow-[0_-8px_28px_rgba(0,0,0,0.28)] px-1.5 flex items-center justify-around no-print"
        >
          <Link
            to="/"
            className={cn(
              "flex-1 max-w-[74px] min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 transition-colors",
              location.pathname === '/'
                ? "bg-accent/16 text-accent-strong font-bold"
                : "text-text/80 hover:text-text font-medium"
            )}
          >
            <Home className={cn("w-5 h-5", location.pathname === '/' ? "text-accent" : "text-text/75")} />
            <span className="text-[11px] leading-none whitespace-nowrap">হোম</span>
          </Link>

          <Link
            to={isCoordinator ? '/today' : '/my-track'}
            className={cn(
              "flex-1 max-w-[78px] min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 transition-colors",
              (isCoordinator ? location.pathname === '/today' : location.pathname.startsWith('/my-track'))
                ? "bg-accent/16 text-accent-strong font-bold"
                : "text-text/80 hover:text-text font-medium"
            )}
          >
            {isCoordinator ? (
              <LayoutDashboard
                className={cn("w-5 h-5", location.pathname === '/today' ? "text-accent" : "text-text/75")}
              />
            ) : (
              <CheckSquare
                className={cn("w-5 h-5", location.pathname.startsWith('/my-track') ? "text-accent" : "text-text/75")}
              />
            )}
            <span className="text-[11px] leading-none whitespace-nowrap">
              {isCoordinator ? 'আজকের কাজ' : 'আমার আমল'}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileQuickAddOpen(true)}
            aria-label="দ্রুত নতুন যোগ করুন"
            className="-mt-5 w-12 h-12 rounded-full bg-accent text-accent-ink hover:bg-accent-strong shadow-lg flex items-center justify-center ring-4 ring-surface-solid cursor-pointer shrink-0 transition-transform active:scale-95"
          >
            <Plus className="w-5 h-5" />
          </button>

          <Link
            to={isCoordinator ? '/contacts' : memberFourthRoute}
            className={cn(
              "flex-1 max-w-[78px] min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 transition-colors",
              (isCoordinator ? location.pathname.startsWith('/contacts') : memberFourthActive)
                ? "bg-accent/16 text-accent-strong font-bold"
                : "text-text/80 hover:text-text font-medium"
            )}
          >
            {isCoordinator ? (
              <Users
                className={cn("w-5 h-5", location.pathname.startsWith('/contacts') ? "text-accent" : "text-text/75")}
              />
            ) : featureFlags.featureIslamicQa ? (
              <BookOpen className={cn("w-5 h-5", memberFourthActive ? "text-accent" : "text-text/75")} />
            ) : (
              <Clock className={cn("w-5 h-5", memberFourthActive ? "text-accent" : "text-text/75")} />
            )}
            <span className="text-[11px] leading-none whitespace-nowrap">
              {isCoordinator ? 'সদস্য' : featureFlags.featureIslamicQa ? 'মাসআলা' : 'আমার সময়'}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileLauncherOpen(true)}
            className={cn(
              "flex-1 max-w-[74px] min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 transition-colors cursor-pointer",
              mobileLauncherOpen
                ? "bg-accent/16 text-accent-strong font-bold"
                : "text-text/80 hover:text-text font-medium"
            )}
          >
            <LayoutGrid className={cn("w-5 h-5", mobileLauncherOpen ? "text-accent" : "text-text/75")} />
            <span className="text-[11px] leading-none whitespace-nowrap">আরও</span>
          </button>
        </nav>

        <MobileQuickAddSheet open={mobileQuickAddOpen} onClose={() => setMobileQuickAddOpen(false)} />
        <MobileLauncherSheet open={mobileLauncherOpen} onClose={() => setMobileLauncherOpen(false)} />

        {/* Care Plan Drawer, In-App Usage Tracker, Voice Command Center & Multi-turn Gemini Dawah Assistant */}
        <PortalUsageTracker />
        <CarePlanDrawer />
        <VoiceCommandCenter />
        <DawahChatbot />
        <TourPrompt />
        <TourOverlay />
      </div>
    </TourProvider>
  );
}

function ProtectedLayout() {
  const location = useLocation();
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center text-muted relative">
        <ForestBackdrop />
        <div className="glass px-5 py-3.5 rounded-2xl flex items-center gap-3 relative z-10">
          <div className="w-4 h-4 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium text-text">লোড হচ্ছে...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <CareRadarProvider>
      <ProtectedShellInner />
    </CareRadarProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              {/* Public Routes (No Auth Required) */}
              <Route path="/login" element={<Login />} />
              <Route path="/p/:slug" element={<PublicProfile />} />
              <Route path="/public/member/:slug" element={<PublicProfile />} />

              {/* All other routes protected */}
              <Route path="/*" element={<ProtectedLayout />} />
            </Routes>
          </Suspense>
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
