import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Play,
  Smartphone,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { AppSettings, AuthSessionInfo, BibleTranslationId, LanguageOption, ReaderTheme, VoiceRole } from '../types';
import { resolveVoicePlaybackParams } from '../services/voiceRoles';
import { authService, settingsService, translationService, ttsService } from '../services/voxService';
import { LanguageSelector } from './LanguageSelector';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  settings: AppSettings;
  languages: LanguageOption[];
  session: AuthSessionInfo | null;
  onSaveSettings: (next: AppSettings) => void;
  onDataChanged: () => void;
  onOpenAuth: () => void;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  languages,
  session,
  onSaveSettings,
  onDataChanged,
  onOpenAuth,
  onSignOut,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showKeys, setShowKeys] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [previewingRole, setPreviewingRole] = useState<VoiceRole | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const handlePreviewRole = (role: VoiceRole) => {
    if (previewingRole === role) {
      ttsService.stop();
      setPreviewingRole(null);
      return;
    }
    const samples: Record<VoiceRole, string> = {
      narrator: 'In the beginning was the Word, and the narrator sets the scene.',
      jesus: 'Peace I leave with you, my peace I give unto you.',
      dialogue: 'Where are you travelling so early this morning?',
    };
    const resolved = resolveVoicePlaybackParams(role, draft, voices);
    setPreviewingRole(role);
    ttsService.speakText(samples[role], {
      voiceURI: resolved.voiceURI,
      rate: resolved.rate,
      pitch: resolved.pitch,
      cancelPrevious: true,
      onEnd: () => setPreviewingRole(null),
      onError: () => setPreviewingRole(null),
    });
  };

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    const loadVoices = () => setVoices(ttsService.getDeviceVoices());
    loadVoices();
    if (ttsService.isSupported()) {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      return () =>
        window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    }
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSavedNotice('Settings saved locally in your browser.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const handleTestKey = async () => {
    onSaveSettings(draft);
    setTesting(true);
    setTestResult(null);
    const target = languages.find((l) => l.code === 'es') || languages[0];
    const res = await translationService.translateText('Hello world.', target, 'Key Test');
    setTesting(false);
    if (res.ok) {
      setTestResult({
        ok: true,
        msg: `Verified via ${res.provider}: "${res.translatedText}"`,
      });
    } else {
      setTestResult({ ok: false, msg: res.message });
    }
  };

  const handleExport = () => {
    const json = settingsService.exportAllData(false);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voxlingua-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const res = settingsService.importData(text);
      onDataChanged();
      setSavedNotice(
        `Restored ${res.booksImported} books and ${res.bookmarksImported} bookmarks.`
      );
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Failed to import backup file.',
      });
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div className="animate-page-enter mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Settings &amp; API Keys
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Your BYOK translation API keys stay strictly in browser localStorage. Account preferences, books, bookmarks, and reading progress sync to Supabase when signed in.
        </p>
      </div>

      {/* Install App (PWA) */}
      <section className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50/70 via-white to-orange-50/70 p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Smartphone className="h-5 w-5 shrink-0 mt-0.5 text-orange-500" aria-hidden="true" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Install VoxLingua App (PWA &amp; Offline)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Install VoxLingua to your Home Screen or desktop app launcher to read all 49 bundled books, offline Bibles, uploaded books, and device voices without an active browser bar.
              </p>
            </div>
          </div>
        </div>
        <PWAInstallButton variant="settings" />
      </section>

      {/* Account & Cloud Sync Status */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Cloud
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                session ? 'text-blue-700' : 'text-orange-500'
              }`}
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {session
                  ? 'Supabase Cloud Sync Active'
                  : 'Guest / Local Browser Mode'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {session
                  ? `Signed in as ${session.email} (Role: ${session.profile?.role ?? 'member'}).`
                  : authService.isConfigured()
                  ? 'Sign in or create an account to sync your uploaded books, bookmarks, progress, and translations across devices.'
                  : authService.getConfigMessage()}
              </p>
            </div>
          </div>

          {session ? (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-orange-400 hover:text-orange-600"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-700"
            >
              <LogIn className="h-3.5 w-3.5" /> Sign In / Register
            </button>
          )}
        </div>
      </section>

      <form onSubmit={handleSave} className="space-y-6">
        {/* BYOK API Keys */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-orange-500" aria-hidden="true" />
              <h2 className="text-lg font-bold text-slate-900">
                Translation API Keys (Bring Your Own Key)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowKeys(!showKeys)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
            >
              {showKeys ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" /> Hide Keys
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" /> Show Keys
                </>
              )}
            </button>
          </div>

          <p className="text-xs text-slate-600">
            Get a free Gemini API key at{' '}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-blue-700 underline"
            >
              Google AI Studio
            </a>
            . Optional Groq or OpenRouter keys act as automatic fallbacks if provided.
          </p>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label
                htmlFor="gemini-key-input"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Google Gemini API Key (Primary)
              </label>
              <input
                id="gemini-key-input"
                type={showKeys ? 'text' : 'password'}
                autoComplete="off"
                value={draft.apiKeys.geminiKey}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    apiKeys: { ...draft.apiKeys, geminiKey: e.target.value },
                  })
                }
                placeholder="Paste your Gemini API key..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="groq-key-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Groq API Key (Optional Fallback)
                </label>
                <input
                  id="groq-key-input"
                  type={showKeys ? 'text' : 'password'}
                  autoComplete="off"
                  value={draft.apiKeys.groqKey}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      apiKeys: { ...draft.apiKeys, groqKey: e.target.value },
                    })
                  }
                  placeholder="Optional Groq key..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="openrouter-key-input"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  OpenRouter API Key (Optional Fallback)
                </label>
                <input
                  id="openrouter-key-input"
                  type={showKeys ? 'text' : 'password'}
                  autoComplete="off"
                  value={draft.apiKeys.openrouterKey}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      apiKeys: { ...draft.apiKeys, openrouterKey: e.target.value },
                    })
                  }
                  placeholder="Optional OpenRouter key..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <span>Preferred Provider:</span>
                <select
                  value={draft.apiKeys.preferredProvider}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      apiKeys: {
                        ...draft.apiKeys,
                        preferredProvider: e.target.value as 'gemini' | 'groq' | 'openrouter',
                      },
                    })
                  }
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="gemini">Google Gemini (Recommended)</option>
                  <option value="groq">Groq</option>
                  <option value="openrouter">OpenRouter</option>
                </select>
              </label>

              <button
                type="button"
                onClick={() => void handleTestKey()}
                disabled={testing}
                className="rounded-lg border border-blue-300 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
              >
                {testing ? 'Testing Connection...' : 'Test Translation Key'}
              </button>
            </div>
          </div>

          {testResult && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                testResult.ok
                  ? 'border-blue-200 bg-blue-50 text-blue-950'
                  : 'border-orange-300 bg-orange-50 text-slate-900'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-orange-600 shrink-0" />
              )}
              <span>{testResult.msg}</span>
            </div>
          )}
        </section>

        {/* Voice, Language & Reader Defaults */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            Voice, Language &amp; Reader Defaults
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="default-voice-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Default Device Voice (Narrator Fallback)
              </label>
              <select
                id="default-voice-select"
                value={draft.voiceRoles?.narratorURI || draft.defaultVoiceURI}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultVoiceURI: e.target.value,
                    voiceRoles: {
                      ...(draft.voiceRoles || { narratorURI: '', jesusURI: '', dialogueURI: '' }),
                      narratorURI: e.target.value,
                    },
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="">Auto-select browser default</option>
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>

            <LanguageSelector
              languages={languages}
              value={draft.defaultTargetLanguageCode}
              onChange={(code) =>
                setDraft({ ...draft, defaultTargetLanguageCode: code })
              }
              label="Default Target Language"
            />

            <div>
              <label
                htmlFor="default-theme-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Default Reader Theme
              </label>
              <select
                id="default-theme-select"
                value={draft.readerTheme}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    readerTheme: e.target.value as ReaderTheme,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="light">Light</option>
                <option value="sepia">Sepia</option>
                <option value="dark">Dark</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="default-bible-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Default Public-Domain Bible
              </label>
              <select
                id="default-bible-select"
                value={draft.bibleTranslation}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    bibleTranslation: e.target.value as BibleTranslationId,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="web">World English Bible (WEB)</option>
                <option value="kjv">King James Version (KJV)</option>
              </select>
            </div>
          </div>

          {/* Character Voices Stage 1 (Device Voices Only, Free, Offline) */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Volume2 className="h-4 w-4 text-purple-700" aria-hidden="true" />
                  <span>Character Voices — Stage 1 (Installed Device Voices)</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Automatically switches between <strong>Narrator</strong>, <strong>Jesus</strong>, and <strong>Dialogue</strong> using installed offline device voices. Turning this off reads everything in the Narrator voice.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.characterVoicesEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, characterVoicesEnabled: e.target.checked })
                  }
                  className="h-4 w-4 accent-purple-700"
                />
                <span>Character voices</span>
              </label>
            </div>

            {voices.length <= 1 && (
              <div
                role="status"
                className="rounded-lg border border-orange-300 bg-orange-50/70 p-3 text-xs text-slate-800"
              >
                <strong>Single usable device voice detected:</strong> Only{' '}
                {voices.length === 1 ? 'one installed voice' : 'the browser default voice'} is
                available on this device. All three roles fall back to that voice with small pitch
                and speed offsets so speakers still sound slightly distinct.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    role: 'narrator' as const,
                    label: 'Narrator Voice',
                    hint: 'Main prose & Bible narration',
                    value: draft.voiceRoles?.narratorURI || draft.defaultVoiceURI,
                  },
                  {
                    role: 'jesus' as const,
                    label: 'Jesus Voice (Bible)',
                    hint: 'Words of Jesus in Bible chapters',
                    value: draft.voiceRoles?.jesusURI || '',
                  },
                  {
                    role: 'dialogue' as const,
                    label: 'Dialogue Voice (Books)',
                    hint: 'Quoted speakers in books (best-effort)',
                    value: draft.voiceRoles?.dialogueURI || '',
                  },
                ] as const
              ).map((item) => (
                <div
                  key={item.role}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`role-voice-${item.role}`}
                      className="text-xs font-bold text-slate-900"
                    >
                      {item.label}
                    </label>
                    <button
                      type="button"
                      onClick={() => handlePreviewRole(item.role)}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      {previewingRole === item.role ? (
                        <>
                          <Square className="h-3 w-3 fill-current" /> Stop
                        </>
                      ) : (
                        <>
                          <Play className="h-3 w-3 fill-current" /> Preview
                        </>
                      )}
                    </button>
                  </div>
                  <select
                    id={`role-voice-${item.role}`}
                    value={item.value}
                    disabled={!draft.characterVoicesEnabled}
                    onChange={(e) => {
                      const val = e.target.value;
                      const prevRoles = draft.voiceRoles || {
                        narratorURI: draft.defaultVoiceURI || '',
                        jesusURI: '',
                        dialogueURI: '',
                      };
                      const nextRoles = {
                        ...prevRoles,
                        [item.role === 'narrator'
                          ? 'narratorURI'
                          : item.role === 'jesus'
                          ? 'jesusURI'
                          : 'dialogueURI']: val,
                      };
                      setDraft({
                        ...draft,
                        defaultVoiceURI:
                          item.role === 'narrator' ? val : draft.defaultVoiceURI,
                        voiceRoles: nextRoles,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 disabled:opacity-50"
                  >
                    <option value="">
                      {item.role === 'narrator'
                        ? 'Auto-select browser default'
                        : 'Fallback to Narrator voice (+ pitch/rate distinction)'}
                    </option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500">{item.hint}</p>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-600 space-y-1">
              <p>
                <strong>How speaker detection works:</strong> KJV uses the bundled CC0-1.0 Pure
                Cambridge Edition red-letter dataset for exact words-of-Jesus spans. WEB uses
                canonical red-letter verse membership plus quoted-speech detection (
                <strong>best-effort fallback</strong>, as WEB lacks native markup). Book dialogue
                uses quoted-speech (<code>&ldquo;...&rdquo;</code>) detection (
                <strong>best-effort</strong>).
              </p>
              <p>
                <strong>Stage 2 scope note:</strong> Per-character casting (named voices for Peter,
                Moses, Paul, or novel characters) requires BYOK AI voices in Stage 2 and is not
                included in Stage 1.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Keep Screen Awake While Listening (Screen Wake Lock)
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Requests the browser Wake Lock API during playback and integrates Media Session lock-screen controls. If your phone or OS pauses speech on manual screen lock, exact reading position is saved for instant Resume.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.keepScreenAwake ?? true}
                  onChange={(e) =>
                    setDraft({ ...draft, keepScreenAwake: e.target.checked })
                  }
                  className="h-4 w-4 accent-blue-700"
                />
                <span>Keep screen awake</span>
              </label>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            {savedNotice ? (
              <span className="text-xs font-semibold text-blue-700">
                {savedNotice}
              </span>
            ) : (
              <span className="text-xs text-slate-500">
                Changes apply immediately upon saving.
              </span>
            )}
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-blue-700 to-purple-700 px-6 py-2.5 text-sm font-semibold text-white hover:from-blue-800 hover:to-purple-800"
            >
              Save Settings
            </button>
          </div>
        </section>
      </form>

      {/* Data Export, Import & Clear */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Backup, Restore &amp; Local Storage
        </h2>
        <p className="text-sm text-slate-600">
          Export your books, reading progress, bookmarks, and translation history as a portable JSON file (API keys are excluded from exports for safety).
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-blue-400"
          >
            <Download className="h-4 w-4 text-blue-700" /> Export Data (JSON)
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-purple-400"
          >
            <Upload className="h-4 w-4 text-purple-700" /> Import Backup
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => void handleImport(e.target.files?.[0])}
          />

          {confirmClear ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  settingsService.clearAllData();
                  setConfirmClear(false);
                  onDataChanged();
                  setSavedNotice('All local data reset to defaults.');
                }}
                className="rounded-lg bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
              >
                Confirm Clear Everything
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-100"
            >
              <Trash2 className="h-4 w-4" /> Clear Local Data
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
