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
import {
  LayoutDashboard, Users, Settings, Activity, CalendarHeart,
  Tags, Menu, X, ShieldCheck, LogOut, Globe, User,
  Sparkles, CheckSquare, Eye, Loader2, Home, Clock, BarChart3, HelpCircle
} from 'lucide-react';
import { cn } from './lib/utils';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CareRadarProvider } from './contexts/CareRadarContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { TourProvider, useTour } from './tour/TourProvider';
import TourPrompt from './tour/TourPrompt';
import TourOverlay from './tour/TourOverlay';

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
const Monitoring = lazy(() => import('./pages/Monitoring'));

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
      <span className="hidden sm:inline whitespace-nowrap">অ্যাপ গাইড</span>
    </button>
  );
}

function Sidebar({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, isAdmin, isResponsible, isCoordinator, hasPermission, featureFlags } = useAuth();

  const myTrackLink = {
    href: '/my-track',
    label: 'My Dawah Track | আমার দাওয়াহ ট্র্যাক',
    icon: CheckSquare,
    badge: 'NEW',
  };

  // Navigation Links based on role
  const adminLinks: Array<{ href: string; label: string; icon: any; badge?: string }> = [
    { href: '/', label: 'My Dawah Priority', icon: LayoutDashboard },
    { href: '/monitoring', label: 'Monitoring | মনিটরিং', icon: Eye },
    { href: '/ai-dashboard', label: 'AI Dawah Center', icon: Sparkles },
    ...(featureFlags.featureMyDawahTrack ? [myTrackLink] : []),
    { href: '/my-dashboard', label: 'আমার ড্যাশবোর্ড', icon: User },
    { href: '/contacts', label: 'Dawah Members', icon: Users },
    { href: '/categories', label: 'Brother Categories', icon: Tags },
    { href: '/activities', label: 'Regular Dawah Activity', icon: CalendarHeart },
    { href: '/analytics', label: 'Growth Analytics', icon: Activity },
    { href: '/admin/accounts', label: 'মেম্বার অ্যাকাউন্টস', icon: ShieldCheck },
  ];

  const responsibleLinks: Array<{ href: string; label: string; icon: any; badge?: string }> = [
    { href: '/', label: 'My Dawah Priority', icon: LayoutDashboard },
    { href: '/monitoring', label: 'Monitoring | মনিটরিং', icon: Eye },
    ...(hasPermission('useVoiceUpdate') ? [{ href: '/ai-dashboard', label: 'AI Dawah Center', icon: Sparkles }] : []),
    ...(featureFlags.featureMyDawahTrack ? [myTrackLink] : []),
    { href: '/my-dashboard', label: 'আমার ড্যাশবোর্ড', icon: User },
    { href: '/contacts', label: 'Dawah Members', icon: Users },
    { href: '/categories', label: 'Brother Categories', icon: Tags },
    { href: '/activities', label: 'Regular Dawah Activity', icon: CalendarHeart },
    { href: '/analytics', label: 'Growth Analytics', icon: Activity },
  ];

  const memberLinks: Array<{ href: string; label: string; icon: any; badge?: string }> = [
    { href: '/', label: 'Home | হোম', icon: Home },
    ...(featureFlags.featureMyDawahTrack ? [{ href: '/my-track', label: 'My Dawah Track', icon: CheckSquare }] : []),
    { href: '/my-time', label: 'My Time | সময়', icon: Clock },
    { href: '/my-reports', label: 'My Reports | রিপোর্ট', icon: BarChart3 },
    { href: '/my-dashboard', label: 'My Profile | প্রোফাইল', icon: User },
    { href: '/my-settings', label: 'Settings | সেটিংস', icon: Settings },
    { href: '/ai-dashboard', label: 'AI ভয়েস সেন্টার', icon: Sparkles },
  ];

  const links = isAdmin ? adminLinks : isResponsible ? responsibleLinks : memberLinks;

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-scrim z-40 lg:hidden backdrop-blur-sm transition-opacity"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "w-64 glass flex flex-col fixed top-0 left-0 z-50 h-screen transition-transform duration-300 ease-in-out lg:translate-x-0 lg:top-4 lg:left-4 lg:h-[calc(100vh-2rem)] lg:rounded-[24px] overflow-hidden no-print",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-line-1 flex flex-col items-center justify-center relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-muted hover:text-text lg:hidden rounded-lg hover:bg-surface-1"
          >
            <X className="w-5 h-5" />
          </button>
          <BrandLogo size="md" className="mb-2" />
          <h2 className="text-base font-serif italic tracking-tight text-text leading-tight text-center">
            Kotbari Dawah Movement
          </h2>
          <p className="eyebrow mt-1 text-[9px] text-muted">Dawah Tracking Portal</p>
        </div>

        {/* User Card inside Sidebar */}
        {user && (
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
                    {user.role === 'admin' ? 'Admin' : user.role === 'responsible' ? 'দায়িত্বশীল' : 'Member'}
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
        )}

        {/* Navigation Links */}
        <nav data-tour="sidebar-nav" className="flex-1 p-3 space-y-1 overflow-y-auto mt-1">
          {links.map((link) => {
            const Icon = link.icon;
            const isActive =
              location.pathname === link.href ||
              (link.href !== '/' && location.pathname.startsWith(link.href));

            return (
              <Link
                key={link.href}
                to={link.href}
                onClick={onClose}
                className={cn(
                  "relative flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all",
                  isActive
                    ? "bg-gradient-to-r from-accent/18 to-accent/5 text-text border border-accent/30 shadow-[0_6px_18px_rgba(52,211,153,0.12)]"
                    : "text-muted hover:bg-surface-1 hover:text-text border border-transparent"
                )}
              >
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
                    aria-hidden="true"
                  />
                )}
                <div className="flex items-center space-x-3 min-w-0">
                  <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-accent" : "text-muted")} />
                  <span className="truncate">{link.label}</span>
                </div>
                {link.badge && (
                  <span className="px-1.5 py-0.5 rounded-md bg-accent/20 border border-accent/40 text-accent-strong text-[9px] font-mono shrink-0">
                    {link.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Section: Settings & Logout */}
        <div className="p-3 border-t border-line-1 bg-surface-2 space-y-1">
          {isAdmin && (
            <Link
              to="/settings"
              onClick={onClose}
              className={cn(
                "relative flex items-center space-x-3 px-3.5 py-2 rounded-xl text-xs transition-all",
                location.pathname === '/settings'
                  ? "text-text bg-accent/15 border border-accent/30"
                  : "text-muted hover:text-text hover:bg-surface-1 border border-transparent"
              )}
            >
              <Settings className="w-4 h-4" />
              <span className="font-medium">System Settings</span>
            </Link>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center space-x-3 px-3.5 py-2 rounded-xl text-xs transition-all w-full text-bad hover:text-bad-text hover:bg-bad-soft border border-transparent hover:border-bad-line"
          >
            <LogOut className="w-4 h-4" />
            <span className="font-medium">লগআউট (Sign Out)</span>
          </button>
        </div>
      </aside>
    </>
  );
}

function ProtectedLayout() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const location = useLocation();
  const { user, loading, isAdmin, isCoordinator, hasPermission } = useAuth();

  useEffect(() => {
    setIsMobileMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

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

  const canAiCenter = isAdmin || user.role === 'member' || hasPermission('useVoiceUpdate');

  return (
    <CareRadarProvider>
      <TourProvider onSetMobileMenuOpen={setIsMobileMenuOpen}>
      <div className="min-h-screen flex flex-col text-text font-sans relative">
        <ForestBackdrop />

        <div className="flex flex-1 relative z-10">
          <Sidebar isOpen={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

          <div className="flex-1 lg:pl-[280px] flex flex-col min-w-0">
            {/* Floating Glass Top Header with Global Search Bar & Care Radar Bell */}
            <div className="sticky top-0 z-30 px-4 sm:px-6 md:px-8 pt-3 sm:pt-4 no-print">
              <header className="glass rounded-[20px] flex items-center justify-between gap-3 px-3.5 sm:px-5 py-2.5 max-w-6xl mx-auto">
                <div className="flex items-center gap-2.5 shrink-0 lg:hidden">
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(true)}
                    className="p-2 -ml-1 text-text rounded-xl hover:bg-surface-2 transition-colors"
                    aria-label="Open menu"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <span className="font-serif italic text-accent-strong font-medium text-base whitespace-nowrap truncate max-w-[120px] sm:max-w-none">
                    {user.contact?.name || 'দাওয়াহ মুভমেন্ট'}
                  </span>
                </div>

                <div className="flex-1 flex items-center justify-end lg:justify-between gap-3 min-w-0">
                  <GlobalSearchBar />

                  <div data-tour="header-tools" className="flex items-center gap-2 shrink-0 text-xs">
                    <HeaderTourButton />
                    <ThemeSwitcher />
                    {isCoordinator && <TopCareRadarDropdown />}

                    {canAiCenter && (
                      <Link
                        to="/ai-dashboard"
                        className="hidden md:flex whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full bg-accent/14 hover:bg-accent/22 border border-accent/35 text-accent-strong font-medium items-center gap-1.5 transition-all"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-accent" />
                        <span>AI Center</span>
                      </Link>
                    )}

                    {!isCoordinator && (
                      <Link
                        to="/my-settings"
                        className="lg:hidden p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2 transition-colors"
                        aria-label="Settings"
                      >
                        <Settings className="w-4 h-4" />
                      </Link>
                    )}

                    <span className="hidden xl:inline whitespace-nowrap shrink-0 text-muted font-medium">
                      {user.contact?.name || user.username} · {user.role === 'admin' ? 'Admin' : user.role === 'responsible' ? 'দায়িত্বশীল' : 'Member'}
                    </span>
                  </div>
                </div>
              </header>
            </div>

            <main className={cn("flex-1 px-4 sm:px-6 md:px-8 py-5 sm:py-6 flex flex-col min-w-0 overflow-x-hidden", !isCoordinator && "pb-20 lg:pb-6")}>
              <div className="flex-1 w-full max-w-6xl mx-auto">
                <FirstLoginThemePrompt />
                <Suspense fallback={<PageFallback />}>
                  <Routes>
                    {/* Member Landing defaults to MemberHome; Admin/Responsible gets Priority Dashboard */}
                    <Route path="/" element={isCoordinator ? <Dashboard /> : <MemberHome />} />
                    <Route path="/home" element={<MemberHome />} />
                    <Route path="/my-track" element={<MyDawahTrack />} />
                    <Route path="/my-time" element={<MyTime />} />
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
                    <Route path="/admin/accounts" element={isAdmin ? <AdminAccounts /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="/settings" element={isAdmin ? <SettingsPage /> : <Navigate to="/my-dashboard" replace />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </div>
            </main>
          </div>
        </div>

        {/* Fixed Compact Mobile Bottom Navigation for Member Role (<= 60px height) */}
        {!isCoordinator && (
          <nav
            data-tour="mobile-bottom-nav"
            aria-label="Member mobile navigation"
            className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-[58px] bg-bg/92 backdrop-blur-xl border-t border-line-1 px-1.5 flex items-center justify-around no-print"
          >
            {[
              { href: '/', label: 'Home', icon: Home },
              { href: '/my-track', label: 'Track', icon: CheckSquare },
              { href: '/my-time', label: 'Time', icon: Clock },
              { href: '/my-reports', label: 'Reports', icon: BarChart3 },
              { href: '/my-dashboard', label: 'Profile', icon: User },
            ].map((tab) => {
              const Icon = tab.icon;
              const active =
                tab.href === '/'
                  ? location.pathname === '/' || location.pathname === '/home'
                  : location.pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  to={tab.href}
                  className={cn(
                    "min-w-[56px] min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-colors",
                    active ? "text-accent" : "text-muted hover:text-text"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-medium leading-none">{tab.label}</span>
                </Link>
              );
            })}
          </nav>
        )}

        {/* Care Plan Drawer, In-App Usage Tracker, Voice Command Center & Multi-turn Gemini Dawah Assistant */}
        <PortalUsageTracker />
        <CarePlanDrawer />
        <VoiceCommandCenter />
        <DawahChatbot />
        <TourPrompt />
        <TourOverlay />
      </div>
      </TourProvider>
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
