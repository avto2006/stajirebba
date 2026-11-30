import React from 'react';
import { Language, translations } from '../translations';
import { Sun, Moon, Languages, LogOut, Shield, User, Users, Megaphone, History } from 'lucide-react';

interface HeaderProps {
  totalStudents: number;
  selectedCount: number;
  historyCount: number;
  onResetData: () => void;
  onScrollTo: (sectionId: string) => void;
  lang: Language;
  onToggleLang: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  userRole?: 'admin' | 'organizer';
  userEmail?: string;
  onLogout: () => void | Promise<void>;
}

export const Header: React.FC<HeaderProps> = ({
  totalStudents: _totalStudents,
  selectedCount: _selectedCount,
  historyCount: _historyCount,
  onResetData: _onResetData,
  onScrollTo,
  lang,
  onToggleLang,
  theme,
  onToggleTheme,
  userRole,
  userEmail,
  onLogout,
}) => {
  const t = translations[lang];

  return (
    <header className="sticky top-0 z-40 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand / Logo */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <img
            src="/logo.png"
            alt="Young Leaders Academy"
            className="w-10 h-10 rounded-full object-cover shadow-sm flex-shrink-0"
            onError={(event) => {
              event.currentTarget.onerror = null;
              event.currentTarget.src = '/logo-original.jpg';
            }}
          />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight leading-none">
              {t.appTitle}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t.appSubtitle} {userEmail ? `(${userEmail})` : ''}
            </p>
          </div>
        </div>

        {/* Nav Buttons */}
        <nav className="hidden lg:flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => onScrollTo('students-section')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-all flex items-center gap-1.5"
          >
            <Users className="w-3.5 h-3.5 text-blue-500" />
            <span>{t.navStudents}</span>
          </button>
          <button
            onClick={() => onScrollTo('announcement-section')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-all flex items-center gap-1.5"
          >
            <Megaphone className="w-3.5 h-3.5 text-indigo-500" />
            <span>{t.navAnnouncement}</span>
          </button>
          <button
            onClick={() => onScrollTo('history-section')}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 rounded-lg transition-all flex items-center gap-1.5"
          >
            <History className="w-3.5 h-3.5 text-emerald-500" />
            <span>{t.navHistory}</span>
          </button>
        </nav>

        {/* Controls & User Profile & Auth */}
        <div className="flex items-center justify-end gap-1 sm:gap-2 flex-shrink-0">
          {/* Role Badge */}
          <div className={`hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${
            userRole === 'admin'
              ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
              : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
          }`}>
            {userRole === 'admin' ? <Shield className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
            <span>{userRole === 'admin' ? (t.roleAdmin || 'Admin') : (t.roleOrganizer || 'Organizer')}</span>
          </div>

          {/* Lang Toggle */}
          <button
            onClick={onToggleLang}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors text-xs font-bold flex items-center gap-1"
            title="Toggle Language"
          >
            <Languages className="w-4 h-4 text-blue-500" />
            <span>{lang === 'ka' ? 'EN' : 'KA'}</span>
          </button>

          {/* Theme Toggle */}
          <button
            onClick={onToggleTheme}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
            title="Toggle Theme"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          </button>

          {/* Logout button */}
          <button
            onClick={onLogout}
            title={t.signOut || 'Sign Out'}
            className="p-2 rounded-xl bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-900/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 transition-colors flex items-center gap-1"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline text-xs font-semibold">{t.signOut || 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
