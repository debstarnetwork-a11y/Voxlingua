# VoxLingua — Universal Ebook Audio Reader & Translator

**VoxLingua** is a privacy-first, PWA-ready ebook audio reader, public-domain Bible studio, and universal language translator built with React, TypeScript, Tailwind CSS, and Supabase by **Deb Angel Digital**.

---

## Implemented Features

- **Library & In-Browser File Parsing**: Upload DRM-free `.epub`, `.pdf`, and `.txt` files directly in the browser using lazy-loaded parsers (`jszip` and `pdfjs-dist`). Includes search, filtering, sorting, delete confirmation, and pre-loaded public-domain classics (*Meditations*, *Aesop's Fables*, *The Art of War*).
- **Supabase Cloud Sync & Local Fallback**:
  - When signed in via Supabase Auth, uploaded EPUB/PDF/TXT binaries are stored in your private per-user folder inside the `ebooks` Storage bucket, and books, parsed chapters, bookmarks, reading progress, translation history, and reader preferences sync across devices via PostgreSQL with Row-Level Security (RLS).
  - When unauthenticated or offline, VoxLingua falls back cleanly to browser `localStorage` in Guest / Local Mode.
- **Reader & Audio Studio**: Chapter list, light/dark/sepia themes, font-size controls, bookmarks, highlight-to-translate, and resume-where-stopped. Text-to-speech uses the browser's **Web Speech API** (`window.speechSynthesis`) with device voice selection, play/pause/resume/stop, speed & pitch controls, animated waveform, sentence-by-sentence highlighting, sleep timer, and next/previous chapter playback.
- **Universal Translator (100+ Languages)**: Major world languages listed first, with global/regional languages and Nigerian languages grouped cleanly. Uses the user's own BYOK Google Gemini API key (plus optional Groq/OpenRouter fallback) stored strictly in browser `localStorage`. Never fakes translations when no key is configured.
- **Public-Domain Bible Studio**: Strictly public-domain translations only (**King James Version (KJV)** and **World English Bible (WEB)**). Includes 66-book navigation, daily verse, bundled offline chapters, live caching via `bible-api.com`, verse audio playback, and instant translation.
- **Protected Admin Console**: Protected `/admin` route backed by Supabase Auth and `public.profiles.role = 'admin'`, with usage metrics, featured book controls, language registry toggles, and user role management.
- **Settings & PWA**: BYOK API key management with key test, default voice/language/theme, JSON export/import/clear, Web App Manifest, PNG icons, and offline service worker caching.

---

## Environment Setup

1. Copy `.env.example` to `.env` locally (never commit `.env`):
   ```env
   VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
   ```
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the **Supabase Dashboard → SQL Editor** to create tables, triggers, RLS policies, the private `ebooks` storage bucket, and public-domain seed data.
3. Sign up in the app with your owner email, then promote your first admin once in the Supabase SQL Editor:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'you@example.com';
   ```
4. Add your deployed Vercel URL under **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).

---

## Local Development

```bash
npm install
npm run lint
npm run build
npm run dev
```

---

## Known Limitations (Honest Disclosure)

1. **Device Voices Vary**: Browser `window.speechSynthesis` relies on voices installed on the user's OS/browser. Availability, accents, and offline voice support differ across Chrome, Safari, Firefox, Windows, macOS, iOS, and Android.
2. **BYOK Quota & Connectivity**: Live translations depend on the user's own Gemini (or Groq/OpenRouter) API key and internet access.
3. **Public-Domain Bible Only**: Copyrighted translations (NIV, ESV, NLT, etc.) are intentionally omitted. Offline Bible access covers bundled chapters plus any chapters previously cached in the browser.
4. **Supabase Free-Tier Pause Policy**: Free-tier Supabase projects pause after 7 days of inactivity and must be resumed from the Supabase dashboard.
