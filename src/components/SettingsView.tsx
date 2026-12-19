import React from 'react';
import { Sun, Moon, Monitor, ShieldCheck, LogIn, LogOut } from 'lucide-react';
import { AppSettings, MarginSize, OcrLanguage, PageOrientation, PageSize, ThemeMode } from '../types/models';

interface SettingsViewProps {
  settings: AppSettings;
  userEmail: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onChange: (next: AppSettings) => Promise<void>;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  userEmail,
  onSignIn,
  onSignOut,
  onChange,
  onToast,
}) => {
  const update = async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    const next = { ...settings, [key]: value };
    await onChange(next);
    onToast(userEmail ? 'Preferences saved to your account.' : 'Preferences saved locally.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Customize theme, PDF defaults, naming preferences, and review offline privacy details.
        </p>
      </div>

      {/* Account */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Account</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
              {userEmail
                ? `Signed in as ${userEmail}`
                : 'Sign in or create an account to save your PDFs, signatures, and settings.'}
            </p>
          </div>
          {userEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-red-600 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-red-700 transition-colors whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in / Register
            </button>
          )}
        </div>
      </section>

      {/* Theme */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Appearance</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {([
            { id: 'light', label: 'Light', icon: Sun },
            { id: 'dark', label: 'Dark', icon: Moon },
            { id: 'system', label: 'System', icon: Monitor },
          ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>).map(
            (opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update('theme', opt.id)}
                  className={`flex flex-col items-center justify-center gap-2 min-h-[72px] rounded-xl border text-xs font-medium transition-colors ${
                    active
                      ? 'border-red-600 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {opt.label}
                </button>
              );
            }
          )}
        </div>
      </section>

      {/* Defaults */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Document Defaults</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default page size</span>
            <select
              value={settings.defaultPageSize}
              onChange={(e) => update('defaultPageSize', e.target.value as PageSize)}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="LETTER">Letter (8.5 × 11 in)</option>
              <option value="LEGAL">Legal (8.5 × 14 in)</option>
              <option value="FIT">Fit Image Size</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default orientation</span>
            <select
              value={settings.defaultOrientation}
              onChange={(e) => update('defaultOrientation', e.target.value as PageOrientation)}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            >
              <option value="auto">Auto-detect</option>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default margin</span>
            <select
              value={settings.defaultMargin}
              onChange={(e) => update('defaultMargin', e.target.value as MarginSize)}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            >
              <option value="none">None</option>
              <option value="small">Small</option>
              <option value="medium">Medium</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Default OCR language</span>
            <select
              value={settings.defaultOcrLanguage}
              onChange={(e) => update('defaultOcrLanguage', e.target.value as OcrLanguage)}
              className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            >
              <option value="eng">English</option>
              <option value="hin">Hindi (Devanagari)</option>
              <option value="eng+hin">English + Hindi</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Default image quality</span>
            <span className="font-mono tabular-nums">{Math.round(settings.defaultQuality * 100)}%</span>
          </span>
          <input
            type="range"
            min={45}
            max={95}
            step={5}
            value={Math.round(settings.defaultQuality * 100)}
            onChange={(e) => update('defaultQuality', Number(e.target.value) / 100)}
            className="mt-2 w-full accent-red-600"
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Filename prefix</span>
          <input
            type="text"
            value={settings.filenamePrefix}
            onChange={(e) => update('filenamePrefix', e.target.value)}
            placeholder="PDFMaker"
            className="mt-1.5 w-full max-w-xs min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm"
          />
        </label>
      </section>

      {/* Privacy & Security */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-sm font-semibold">Privacy & Security</h2>
        </div>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          PDF wala handles editing, scanning, and OCR on your device. When you sign in, your saved PDFs, signatures, and preferences sync securely to your private account.
        </p>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Visual signatures drawn inside the Signature Tool are transparent graphic stamps placed onto PDF pages—they are not cryptographic digital signatures (X.509/PKI). PDF passwords are used strictly during encryption/decryption in memory and are never stored.
        </p>
      </section>
    </div>
  );
};
