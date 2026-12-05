import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BrainCircuit,
  CheckSquare,
  FilePenLine,
  LayoutDashboard,
  Loader2,
  LogOut,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ZynexaLogo } from './components/ZynexaLogo';
import { CreateModule } from './components/modules/CreateModule';
import { ExecuteModule } from './components/modules/ExecuteModule';
import { ImproveModule } from './components/modules/ImproveModule';
import { PlanModule } from './components/modules/PlanModule';
import { ThinkModule } from './components/modules/ThinkModule';
import { ZynexaProvider, useZynexa } from './context/ZynexaContext';
import { signOutUser } from './lib/firebase';
import type { ModuleView } from './types/zynexa';

const NAV_ITEMS: {
  id: ModuleView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'think', label: 'THINK', shortLabel: 'Think', icon: BrainCircuit },
  { id: 'plan', label: 'PLAN', shortLabel: 'Plan', icon: CheckSquare },
  { id: 'create', label: 'CREATE', shortLabel: 'Create', icon: FilePenLine },
  { id: 'execute', label: 'EXECUTE', shortLabel: 'Execute', icon: ShieldCheck },
  { id: 'improve', label: 'IMPROVE', shortLabel: 'Improve', icon: TrendingUp },
];

const ZynexaShell: React.FC = () => {
  const { user, profile, authLoading, emailVerificationRequired } = useZynexa();
  const [activeView, setActiveView] = useState<ModuleView>('dashboard');
  const [pendingThinkPrompt, setPendingThinkPrompt] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const photoURL = profile?.photoURL || user?.photoURL || '';

  useEffect(() => {
    setAvatarFailed(false);
  }, [photoURL]);

  if (authLoading) {
    return (
      <div className="min-h-screen zynexa-canvas flex flex-col items-center justify-center gap-4 p-6">
        <ZynexaLogo size={52} />
        <div className="inline-flex items-center gap-2 text-sm text-slate-300">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
          <span>Initializing ZYNEXA...</span>
        </div>
      </div>
    );
  }

  if (!user || emailVerificationRequired) {
    return <AuthGate />;
  }

  const handleLaunchThinkPrompt = async (prompt: string) => {
    setPendingThinkPrompt(prompt);
    setActiveView('think');
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOutUser();
    } finally {
      setSigningOut(false);
    }
  };

  const displayName = profile?.displayName || user.displayName || 'ZYNEXA Member';
  const email = profile?.email || user.email || '';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="min-h-screen zynexa-canvas text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-[#060A15]/88 backdrop-blur-xl z-30">
        <div className="px-6 py-6 border-b border-slate-800/70">
          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <ZynexaLogo size={38} />
            <div className="min-w-0">
              <div className="font-display text-lg font-semibold tracking-wider text-white">
                ZYNEXA
              </div>
              <div className="text-[11px] text-cyan-300/90 tracking-[0.14em]">AI LIFE OS</div>
            </div>
          </button>
        </div>

        <nav className="flex-1 px-4 py-5 space-y-1.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600/25 via-cyan-500/15 to-purple-500/15 border border-cyan-400/35 text-white'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/45 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/70 space-y-3">
          <div className="flex items-center gap-3 px-2">
            {photoURL && !avatarFailed ? (
              <img
                src={photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-full object-cover border border-cyan-400/30 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-blue-600/25 border border-cyan-400/30 flex items-center justify-center text-xs font-semibold text-cyan-200 shrink-0">
                {initials || 'Z'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{displayName}</p>
              <p className="text-[11px] text-slate-400 truncate">{email}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3 border-b border-slate-800/80 bg-[#060A15]/92 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setActiveView('dashboard')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ZynexaLogo size={30} />
          <span className="font-display text-base font-semibold tracking-wider text-white">
            ZYNEXA
          </span>
        </button>

        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {photoURL && !avatarFailed ? (
              <img
                src={photoURL}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-7 h-7 rounded-full object-cover border border-cyan-400/35 shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-blue-600/25 border border-cyan-400/35 flex items-center justify-center text-[11px] font-semibold text-cyan-200 shrink-0">
                {initials || 'Z'}
              </div>
            )}
            <div className="hidden sm:block min-w-0 max-w-[180px]">
              <p className="text-xs font-semibold text-white truncate leading-tight">
                {displayName}
              </p>
              {email && (
                <p className="text-[11px] text-slate-400 truncate leading-tight">{email}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 xl:pl-72 pb-20 lg:pb-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'dashboard' && (
                <DashboardView
                  onNavigate={setActiveView}
                  onLaunchThinkPrompt={handleLaunchThinkPrompt}
                />
              )}
              {activeView === 'think' && (
                <ThinkModule
                  pendingPrompt={pendingThinkPrompt}
                  onConsumePendingPrompt={() => setPendingThinkPrompt(null)}
                />
              )}
              {activeView === 'plan' && <PlanModule />}
              {activeView === 'create' && <CreateModule />}
              {activeView === 'execute' && <ExecuteModule />}
              {activeView === 'improve' && <ImproveModule onNavigate={setActiveView} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile / Tablet Bottom Thumb Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 px-1.5 border-t border-slate-800/85 bg-[#060A15]/95 backdrop-blur-xl grid grid-cols-6 items-center"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-lg transition-colors cursor-pointer ${
                isActive ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium leading-none truncate">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ZynexaProvider>
        <ZynexaShell />
      </ZynexaProvider>
    </ErrorBoundary>
  );
}
