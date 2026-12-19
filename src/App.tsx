import { useCallback, useEffect, useState } from 'react';
import {
  Home,
  FolderOpen,
  Wrench,
  Settings,
  ImagePlus,
  Camera,
  Combine,
  Scissors,
  Minimize2,
  IdCard,
  UserSquare2,
  PenTool,
  Lock,
  ScanText,
  FileText,
  ChevronRight,
  Star,
  LogIn,
  LogOut,
} from 'lucide-react';
import { clearSession, type AppUser } from './lib/appAuth';
import { AppSettings, DEFAULT_SETTINGS, PdfFile, RouteId } from './types/models';
import {
  deletePdfFile,
  getPdfBytes,
  listPdfFiles,
  loadSettings,
  saveSettings,
  syncLocalDataToDatabase,
  updatePdfMeta,
} from './services/storageService';
import { formatBytes, formatDate } from './utils/formatters';
import { PhotoToPdfView } from './components/PhotoToPdfView';
import { ScannerView } from './components/ScannerView';
import { PdfLibraryView } from './components/PdfLibraryView';
import {
  CompressPdfView,
  MergePdfView,
  ProtectPdfView,
  SplitPdfView,
} from './components/PdfUtilityViews';
import {
  IdCardView,
  OcrView,
  PassportPhotoView,
  SignatureToolView,
} from './components/SpecialToolsViews';
import { SettingsView } from './components/SettingsView';
import { PdfViewerModal } from './components/PdfViewerModal';
import { AuthModal } from './components/AuthModal';

const TOOL_CATALOG: Array<{
  id: RouteId;
  title: string;
  desc: string;
  group: 'create' | 'manage' | 'special';
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'photo-to-pdf', title: 'Photo to PDF', desc: 'Convert and edit multiple images into a single PDF', group: 'create', icon: ImagePlus },
  { id: 'scanner', title: 'Document Scanner', desc: 'Camera capture with 4-corner perspective correction', group: 'create', icon: Camera },
  { id: 'merge', title: 'Merge PDF', desc: 'Combine multiple PDFs in custom order', group: 'manage', icon: Combine },
  { id: 'split', title: 'Split & Extract', desc: 'Save specific page ranges into a new file', group: 'manage', icon: Scissors },
  { id: 'compress', title: 'Compress PDF', desc: 'Reduce file size with before/after metrics', group: 'manage', icon: Minimize2 },
  { id: 'protect', title: 'Password Protect', desc: 'Encrypt PDFs with standard password protection', group: 'manage', icon: Lock },
  { id: 'id-card', title: 'ID Card Scanner', desc: 'Front and back on a printable A4 sheet', group: 'special', icon: IdCard },
  { id: 'passport', title: 'Passport Photo', desc: 'Configurable millimeter copies on A4 or 4×6', group: 'special', icon: UserSquare2 },
  { id: 'signature', title: 'Signature Tool', desc: 'Draw, save PNG, and place onto PDF pages', group: 'special', icon: PenTool },
  { id: 'ocr', title: 'OCR (English & Hindi)', desc: 'Extract Devanagari/Latin text or searchable PDF', group: 'special', icon: ScanText },
];

const NAV_ITEMS: Array<{ id: RouteId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: FolderOpen },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [route, setRoute] = useState<RouteId>('home');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [files, setFiles] = useState<PdfFile[]>([]);
  const [viewerTarget, setViewerTarget] = useState<{ file: PdfFile; bytes: Uint8Array } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [toast]);

  const refreshFiles = useCallback(async () => {
    try {
      const items = await listPdfFiles();
      setFiles(items);
    } catch {
      showToast('Could not load saved documents.');
    }
  }, [showToast]);

  useEffect(() => {
    loadSettings().then(setSettings).catch(() => {});
    refreshFiles();
  }, [refreshFiles]);

  const handleOpenAuth = async () => {
    setAuthModalOpen(true);
  };

  const handleAuthenticated = async (user: AppUser) => {
    setUserEmail(user.email);
    setUserName(user.displayName?.trim() || user.email.split('@')[0] || user.email);
    try {
      const { syncedPdfs, syncedSignatures } = await syncLocalDataToDatabase();
      if (syncedPdfs > 0 || syncedSignatures > 0) {
        showToast('Signed in and synced your saved items to your account.');
      } else {
        showToast(`Signed in as ${user.displayName || user.email}.`);
      }
    } catch {
      showToast(`Signed in as ${user.displayName || user.email}.`);
    }
    loadSettings().then(setSettings).catch(() => {});
    await refreshFiles();
  };

  const handleSignOut = async () => {
    clearSession();
    setUserEmail(null);
    setUserName(null);
    loadSettings().then(setSettings).catch(() => {});
    await refreshFiles();
    showToast('Signed out.');
  };

  // Apply light/dark/system theme cleanly via Tailwind v4 .dark class
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const useDark =
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', useDark);
    };

    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme]);

  const handleSettingsChange = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handlePdfCreated = async (file: PdfFile, bytes: Uint8Array, openViewer: boolean) => {
    await refreshFiles();
    showToast(userEmail ? `Saved "${file.name}" to your account.` : `Saved "${file.name}" locally.`);
    if (openViewer) {
      setViewerTarget({ file, bytes });
    }
  };

  const handleOpenViewer = async (file: PdfFile) => {
    const bytes = await getPdfBytes(file.id);
    if (!bytes) {
      showToast('File data is no longer available on this device.');
      return;
    }
    setViewerTarget({ file, bytes });
  };

  const handleToggleFavorite = async (file: PdfFile) => {
    await updatePdfMeta(file.id, { isFavorite: !file.isFavorite });
    await refreshFiles();
  };

  const handleRename = async (file: PdfFile, newName: string) => {
    await updatePdfMeta(file.id, { name: newName });
    await refreshFiles();
    showToast(`Renamed to "${newName}".`);
  };

  const handleDelete = async (file: PdfFile) => {
    await deletePdfFile(file.id);
    await refreshFiles();
    showToast(`Deleted "${file.name}".`);
  };

  const isNavActive = (id: RouteId) => {
    if (route === id) return true;
    if (id === 'tools' && TOOL_CATALOG.some((t) => t.id === route)) return true;
    return false;
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0F1521]">
        <div className="px-6 py-5 border-b border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={() => setRoute('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
              PDF wala
            </span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center gap-3 min-h-[42px] px-3.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-red-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
          {userEmail ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{userEmail}</p>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleOpenAuth}
              className="w-full inline-flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in / Register
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1521]/95 backdrop-blur-md px-4">
        <button
          type="button"
          onClick={() => setRoute('home')}
          className="flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-red-600 text-white">
            <FileText className="h-3.5 w-3.5" />
          </div>
          <span className="font-display text-base font-bold tracking-tight">PDF wala</span>
        </button>

        <button
          type="button"
          onClick={() => setRoute('photo-to-pdf')}
          className="min-h-[34px] px-3.5 rounded-lg bg-slate-900 dark:bg-red-600 text-white text-xs font-medium whitespace-nowrap shrink-0"
        >
          New PDF
        </button>
      </header>

      {/* Main Content */}
      <main className="lg:pl-60 pb-24 lg:pb-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          {route === 'home' && (
            <HomeView
              files={files}
              userName={userName}
              onNavigate={setRoute}
              onOpenViewer={handleOpenViewer}
              onToggleFavorite={handleToggleFavorite}
            />
          )}

          {route === 'photo-to-pdf' && (
            <PhotoToPdfView
              settings={settings}
              onBack={() => setRoute('home')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'scanner' && (
            <ScannerView
              settings={settings}
              onBack={() => setRoute('home')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'library' && (
            <PdfLibraryView
              files={files}
              onRefresh={refreshFiles}
              onOpenViewer={handleOpenViewer}
              onToggleFavorite={handleToggleFavorite}
              onRename={handleRename}
              onDelete={handleDelete}
              onToast={showToast}
            />
          )}

          {route === 'tools' && <ToolsDashboardView onNavigate={setRoute} />}

          {route === 'merge' && (
            <MergePdfView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'split' && (
            <SplitPdfView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'compress' && (
            <CompressPdfView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'protect' && (
            <ProtectPdfView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
            />
          )}

          {route === 'id-card' && (
            <IdCardView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
              onToast={showToast}
            />
          )}

          {route === 'passport' && (
            <PassportPhotoView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
              onToast={showToast}
            />
          )}

          {route === 'signature' && (
            <SignatureToolView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
              onToast={showToast}
            />
          )}

          {route === 'ocr' && (
            <OcrView
              libraryFiles={files}
              settings={settings}
              onBack={() => setRoute('tools')}
              onPdfCreated={handlePdfCreated}
              onToast={showToast}
            />
          )}

          {route === 'settings' && (
            <SettingsView
              settings={settings}
              userEmail={userEmail}
              onSignIn={handleOpenAuth}
              onSignOut={handleSignOut}
              onChange={handleSettingsChange}
              onToast={showToast}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation (64px) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1521]/95 backdrop-blur-md grid grid-cols-4 items-center">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoute(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* In-App Sign In / Register Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />

      {/* Full PDF Viewer Modal */}
      <PdfViewerModal
        file={viewerTarget?.file ?? null}
        bytes={viewerTarget?.bytes ?? null}
        onClose={() => setViewerTarget(null)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 max-w-sm rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-medium text-white dark:text-slate-900 shadow-lg animate-modal-enter"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function HomeView({
  files,
  userName,
  onNavigate,
  onOpenViewer,
  onToggleFavorite,
}: {
  files: PdfFile[];
  userName: string | null;
  onNavigate: (r: RouteId) => void;
  onOpenViewer: (f: PdfFile) => void;
  onToggleFavorite: (f: PdfFile) => void;
}) {
  const recent = files.slice(0, 5);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-orange-500 dark:text-orange-400">
        hlw, {userName || 'Guest'}
      </h1>

      {/* Hero Workspace */}
      <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('photo-to-pdf')}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[48px] px-2.5 sm:px-4 rounded-xl bg-slate-900 dark:bg-red-600 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-red-700 transition-colors whitespace-nowrap"
          >
            <ImagePlus className="h-4 w-4 shrink-0" />
            <span className="truncate">Photo to PDF</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[48px] px-2.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span className="truncate">Scan Document</span>
          </button>
        </div>

      </section>

      {/* Recent Documents */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Recent Documents</h2>
          {files.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline whitespace-nowrap"
            >
              Open library
            </button>
          )}
        </div>

        {recent.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#111827] px-6 py-12 text-center">
            <FileText className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
              No PDFs yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create your first document with Photo to PDF or import an existing PDF inside the Library.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {recent.map((file) => (
              <div
                key={file.id}
                className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenViewer(file)}
                  className="flex flex-1 min-w-0 items-center gap-3.5 text-left"
                >
                  <div className="h-12 w-9 shrink-0 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center">
                    {file.thumbnailDataUrl ? (
                      <img src={file.thumbnailDataUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <FileText className="h-4 w-4 text-red-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {file.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {file.sourceTool} · {file.pageCount > 0 ? `${file.pageCount}p · ` : ''}{formatBytes(file.sizeBytes)} · {formatDate(file.createdAt)}
                    </p>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(file)}
                    className={`flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      file.isFavorite ? 'text-amber-500' : 'text-slate-400'
                    }`}
                    aria-label="Favorite"
                  >
                    <Star className={`h-4 w-4 ${file.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                  <ChevronRight className="h-4 w-4 text-slate-400 hidden sm:block" />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ToolsDashboardView({ onNavigate }: { onNavigate: (r: RouteId) => void }) {
  const groups: Array<{ key: 'create' | 'manage' | 'special'; label: string }> = [
    { key: 'create', label: 'Create & Scan' },
    { key: 'manage', label: 'Organize & Secure' },
    { key: 'special', label: 'Specialized Tools' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">All PDF Tools</h1>
      </div>

      {groups.map((g) => (
        <section key={g.key} className="space-y-3.5">
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">{g.label}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {TOOL_CATALOG.filter((t) => t.group === g.key).map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onNavigate(tool.id)}
                  className="group flex items-start gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 text-left hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 group-hover:bg-red-600 group-hover:text-white transition-colors">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{tool.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{tool.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
