-- ============================================================================
-- VoxLingua — Complete Supabase / PostgreSQL Schema, RLS, Triggers & Seed SQL
-- ============================================================================
-- Reconciled production schema:
--   1. Extensions & Helper Functions (including recursion-safe is_admin() and
--      SQL-Editor-safe prevent_self_role_escalation())
--   2. Core Tables: profiles, books, chapters, bookmarks, progress, translations, languages
--   3. Automatic Auth Profile Creation & Updated-At Triggers
--   4. Row-Level Security (RLS) Policies on every table (no public writes)
--   5. Private Supabase Storage Bucket ('ebooks') & per-user folder policies
--   6. Idempotent Seed Data for Public-Domain Books & Chapters
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- Note: BYOK API keys remain strictly client-side in browser/device localStorage.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'member' check (role in ('member', 'admin')),
  preferred_language text not null default 'es',
  default_voice_uri text not null default '',
  reader_theme text not null default 'light' check (reader_theme in ('light', 'dark', 'sepia')),
  reader_font_size integer not null default 18 check (reader_font_size between 12 and 32),
  speech_rate numeric(3,2) not null default 1.00 check (speech_rate between 0.50 and 2.00),
  speech_pitch numeric(3,2) not null default 1.00 check (speech_pitch between 0.50 and 1.50),
  bible_translation text not null default 'web' check (bible_translation in ('kjv', 'web')),
  listening_minutes numeric(10,1) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  slug text unique,
  title text not null,
  author text not null,
  translator text,
  credit_line text,
  epub_url text,
  format text not null check (format in ('epub', 'pdf', 'txt', 'builtin')),
  language text not null default 'English',
  description text,
  cover_variant text not null default 'blue' check (cover_variant in ('blue', 'purple', 'orange', 'indigo')),
  cover_image_url text,
  categories text[] not null default '{}',
  featured boolean not null default false,
  is_public_domain boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 0,
  chapter_count integer,
  file_size_bytes bigint,
  storage_path text,
  created_at timestamptz not null default now()
);

alter table public.books add column if not exists translator text;
alter table public.books add column if not exists credit_line text;
alter table public.books add column if not exists epub_url text;
alter table public.books add column if not exists active boolean not null default true;
alter table public.books add column if not exists sort_order integer not null default 0;
alter table public.books add column if not exists chapter_count integer;
alter table public.books add column if not exists categories text[] not null default '{}';

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  title text not null,
  content text not null,
  order_index integer not null,
  unique (book_id, order_index)
);

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  chapter_index integer not null,
  chapter_title text not null,
  excerpt text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  chapter_index integer not null default 0,
  sentence_index integer not null default 0,
  scroll_percent integer not null default 0 check (scroll_percent between 0 and 100),
  overall_percent integer not null default 0 check (overall_percent between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create table if not exists public.translations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_text text not null,
  translated_text text not null,
  target_language_code text not null,
  target_language_name text not null,
  provider text not null check (provider in ('gemini', 'groq', 'openrouter')),
  source_context text,
  created_at timestamptz not null default now()
);

create table if not exists public.languages (
  code text primary key,
  name text not null,
  native_name text not null,
  bcp47 text not null,
  lang_group text not null check (lang_group in ('major', 'global', 'nigerian')),
  enabled boolean not null default true
);

-- ----------------------------------------------------------------------------
-- 2. INDEXES
-- ----------------------------------------------------------------------------

create index if not exists idx_books_user_id on public.books(user_id);
create index if not exists idx_books_public_featured on public.books(is_public_domain, featured);
create index if not exists idx_books_public_sort on public.books(is_public_domain, active, sort_order);
create index if not exists idx_chapters_book_order on public.chapters(book_id, order_index);
create index if not exists idx_bookmarks_user_book on public.bookmarks(user_id, book_id);
create index if not exists idx_bookmarks_book_id on public.bookmarks(book_id);
create index if not exists idx_progress_book_id on public.progress(book_id);
create index if not exists idx_translations_user_created on public.translations(user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

-- Recursion-safe admin check for RLS policies
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_progress_updated_at on public.progress;
create trigger trg_progress_updated_at
  before update on public.progress
  for each row execute function public.set_updated_at();

-- Prevent authenticated non-admin API callers from escalating their own role,
-- while still allowing SQL Editor / service_role migrations to promote the first admin.
create or replace function public.prevent_self_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if coalesce(current_setting('request.jwt.claim.role', true), '') in ('anon', 'authenticated')
       and not public.is_admin() then
      raise exception 'Only administrators can change user roles.';
    end if;
    if (select auth.uid()) is not null and not public.is_admin() then
      raise exception 'Only administrators can change user roles.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_role_guard on public.profiles;
create trigger trg_profiles_role_guard
  before update on public.profiles
  for each row execute function public.prevent_self_role_escalation();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'member'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.prevent_self_role_escalation() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. ROW-LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.chapters enable row level security;
alter table public.bookmarks enable row level security;
alter table public.progress enable row level security;
alter table public.translations enable row level security;
alter table public.languages enable row level security;

-- PROFILES
drop policy if exists "Users read own profile or admin reads all" on public.profiles;
create policy "Users read own profile or admin reads all"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or public.is_admin());

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id and role = 'member');

drop policy if exists "Users update own profile or admin updates all" on public.profiles;
create policy "Users update own profile or admin updates all"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id or public.is_admin())
  with check ((select auth.uid()) = id or public.is_admin());

-- BOOKS
drop policy if exists "Read own or public-domain books" on public.books;
create policy "Read own or public-domain books"
  on public.books for select
  to anon, authenticated
  using ((is_public_domain = true and active = true) or (select auth.uid()) = user_id or public.is_admin());

drop policy if exists "Insert own books or admin inserts any" on public.books;
create policy "Insert own books or admin inserts any"
  on public.books for insert
  to authenticated
  with check (
    ((select auth.uid()) = user_id and is_public_domain = false)
    or public.is_admin()
  );

drop policy if exists "Update own books or admin updates any" on public.books;
create policy "Update own books or admin updates any"
  on public.books for update
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin())
  with check ((select auth.uid()) = user_id or public.is_admin());

drop policy if exists "Delete own books or admin deletes any" on public.books;
create policy "Delete own books or admin deletes any"
  on public.books for delete
  to authenticated
  using ((select auth.uid()) = user_id or public.is_admin());

-- CHAPTERS
drop policy if exists "Read chapters of accessible books" on public.chapters;
create policy "Read chapters of accessible books"
  on public.chapters for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id
        and ((b.is_public_domain = true and b.active = true) or b.user_id = (select auth.uid()) or public.is_admin())
    )
  );

drop policy if exists "Manage chapters of own books or admin" on public.chapters;
create policy "Manage chapters of own books or admin"
  on public.chapters for all
  to authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id
        and (b.user_id = (select auth.uid()) or public.is_admin())
    )
  )
  with check (
    exists (
      select 1 from public.books b
      where b.id = book_id
        and (b.user_id = (select auth.uid()) or public.is_admin())
    )
  );

-- BOOKMARKS
drop policy if exists "Users manage own bookmarks" on public.bookmarks;
create policy "Users manage own bookmarks"
  on public.bookmarks for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- PROGRESS
drop policy if exists "Users manage own reading progress" on public.progress;
create policy "Users manage own reading progress"
  on public.progress for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- TRANSLATIONS
drop policy if exists "Users manage own translations" on public.translations;
create policy "Users manage own translations"
  on public.translations for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- LANGUAGES
drop policy if exists "Anyone can read enabled languages" on public.languages;
create policy "Anyone can read enabled languages"
  on public.languages for select
  to anon, authenticated
  using (enabled = true or public.is_admin());

drop policy if exists "Admins manage languages registry" on public.languages;
create policy "Admins manage languages registry"
  on public.languages for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. SUPABASE STORAGE BUCKET & POLICIES (for EPUB / PDF / TXT uploads)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ebooks',
  'ebooks',
  false,
  52428800,
  array['application/epub+zip', 'application/pdf', 'text/plain']
)
on conflict (id) do nothing;

drop policy if exists "Users access own ebook files" on storage.objects;
create policy "Users access own ebook files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'ebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users upload own ebook files" on storage.objects;
create policy "Users upload own ebook files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'ebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users update own ebook files" on storage.objects;
create policy "Users update own ebook files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'ebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'ebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users delete own ebook files" on storage.objects;
create policy "Users delete own ebook files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'ebooks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Shared public-domain default books bucket (stored once, read by all, admin write only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'default-books',
  'default-books',
  true,
  52428800,
  array['application/epub+zip', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "Anyone can read shared default book files" on storage.objects;
create policy "Anyone can read shared default book files"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'default-books');

drop policy if exists "Admins upload shared default book files" on storage.objects;
create policy "Admins upload shared default book files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'default-books'
    and public.is_admin()
  );

drop policy if exists "Admins update shared default book files" on storage.objects;
create policy "Admins update shared default book files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'default-books'
    and public.is_admin()
  )
  with check (
    bucket_id = 'default-books'
    and public.is_admin()
  );

drop policy if exists "Admins delete shared default book files" on storage.objects;
create policy "Admins delete shared default book files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'default-books'
    and public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 6. IDEMPOTENT PUBLIC-DOMAIN CATALOGUE SEED DATA (Metadata Only; EPUBs Bundled)
-- ----------------------------------------------------------------------------

insert into public.books (
  slug, title, author, translator, credit_line, epub_url, format, language, description,
  cover_variant, cover_image_url, categories, featured, is_public_domain, active, sort_order, chapter_count
)
values
  (
    $seed$pd-meditations$seed$,
    $seed$Meditations$seed$,
    $seed$Marcus Aurelius$seed$,
    $seed$George Long$seed$,
    $seed$Translated by George Long · Public domain, via Project Gutenberg (#15877)$seed$,
    $seed$/books/Meditations-Marcus-Aurelius.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete 12 Books of personal reflections by Roman Emperor Marcus Aurelius on Stoic philosophy, resilience, clarity of mind, and service to humanity.$seed$,
    $seed$blue$seed$,
    $seed$/covers/meditations.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Philosophy$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$, $seed$Religion & Spirituality$seed$],
    true,
    true,
    true,
    1,
    12
  ),
  (
    $seed$pd-aesop$seed$,
    $seed$Aesop's Fables$seed$,
    $seed$Aesop$seed$,
    $seed$George Fyler Townsend$seed$,
    $seed$Translated by George Fyler Townsend · Public domain, via Project Gutenberg (#21)$seed$,
    $seed$/books/Aesops-Fables-Aesop.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete collection of Aesop's classic moral fables shared across generations and ready for reading aloud and translating worldwide.$seed$,
    $seed$orange$seed$,
    $seed$/covers/aesop.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Children$seed$, $seed$Philosophy$seed$],
    true,
    true,
    true,
    2,
    313
  ),
  (
    $seed$pd-art-of-war$seed$,
    $seed$The Art of War$seed$,
    $seed$Sun Tzu$seed$,
    $seed$Lionel Giles$seed$,
    $seed$Translated by Lionel Giles · Public domain, via Project Gutenberg (#17405, text only)$seed$,
    $seed$/books/The-Art-of-War-Sun-Tzu.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete 13 chapters of the classical Chinese treatise on strategy, foresight, adaptability, and preparation.$seed$,
    $seed$purple$seed$,
    $seed$/covers/art-of-war.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Philosophy$seed$, $seed$Nonfiction$seed$, $seed$History$seed$, $seed$Self-Development$seed$],
    true,
    true,
    true,
    3,
    13
  ),
  (
    $seed$pd-pride-and-prejudice$seed$,
    $seed$Pride and Prejudice$seed$,
    $seed$Jane Austen$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1342)$seed$,
    $seed$/books/Pride-and-Prejudice-Jane-Austen.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Jane Austen's beloved novel of wit, family dynamics, social expectations, and enduring affection between Elizabeth Bennet and Fitzwilliam Darcy.$seed$,
    $seed$blue$seed$,
    $seed$/covers/pride-and-prejudice.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Romance$seed$],
    true,
    true,
    true,
    4,
    61
  ),
  (
    $seed$pd-sherlock-holmes$seed$,
    $seed$The Adventures of Sherlock Holmes$seed$,
    $seed$Arthur Conan Doyle$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1661)$seed$,
    $seed$/books/Adventures-of-Sherlock-Holmes-Doyle.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$All twelve classic detective stories featuring Sherlock Holmes and Dr. John Watson solving mysteries in Victorian London.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/sherlock-holmes.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Mystery$seed$, $seed$Adventure$seed$],
    false,
    true,
    true,
    5,
    12
  ),
  (
    $seed$pd-alice-wonderland$seed$,
    $seed$Alice's Adventures in Wonderland$seed$,
    $seed$Lewis Carroll$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#11)$seed$,
    $seed$/books/Alices-Adventures-in-Wonderland-Carroll.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Alice tumbles down a rabbit-hole into a whimsical world of riddles, unforgettable characters, and imaginative adventures.$seed$,
    $seed$orange$seed$,
    $seed$/covers/alice-wonderland.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Children$seed$, $seed$Adventure$seed$],
    false,
    true,
    true,
    6,
    12
  ),
  (
    $seed$pd-frankenstein$seed$,
    $seed$Frankenstein$seed$,
    $seed$Mary Shelley$seed$,
    null,
    $seed$Public domain edition (1818/1831), via Project Gutenberg (#84)$seed$,
    $seed$/books/Frankenstein-Mary-Shelley.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Mary Shelley's pioneering Gothic science-fiction masterpiece examining ambition, responsibility, and the fate of Victor Frankenstein's creation.$seed$,
    $seed$purple$seed$,
    $seed$/covers/frankenstein.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Horror/Gothic$seed$, $seed$Science$seed$],
    false,
    true,
    true,
    7,
    28
  ),
  (
    $seed$pd-antony-and-cleopatra$seed$,
    $seed$Antony and Cleopatra$seed$,
    $seed$William Shakespeare$seed$,
    null,
    $seed$Current JAMB literature set text · Public domain edition, via Project Gutenberg (#1534)$seed$,
    $seed$/books/Antony-and-Cleopatra-Shakespeare.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Shakespeare's sweeping tragedy of power, loyalty, and passion across Rome and Alexandria — complete 5-act text for study and audio listening.$seed$,
    $seed$purple$seed$,
    $seed$/covers/antony-and-cleopatra.jpg$seed$,
    array[$seed$JAMB Literature$seed$, $seed$Drama/Shakespeare$seed$, $seed$Classics$seed$, $seed$History$seed$],
    true,
    true,
    true,
    8,
    42
  ),
  (
    $seed$pd-hamlet$seed$,
    $seed$Hamlet$seed$,
    $seed$William Shakespeare$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1524)$seed$,
    $seed$/books/Hamlet-Shakespeare.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$The complete Tragedy of Hamlet, Prince of Denmark — Shakespeare's landmark drama of conscience, duty, betrayal, and destiny.$seed$,
    $seed$blue$seed$,
    $seed$/covers/hamlet.jpg$seed$,
    array[$seed$Drama/Shakespeare$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    9,
    20
  ),
  (
    $seed$pd-jamb-poetry$seed$,
    $seed$JAMB Poetry Mini-Collection$seed$,
    $seed$Lord Byron & Geoffrey Chaucer$seed$,
    null,
    $seed$Public domain via Project Gutenberg: "She Walks in Beauty" (#19221) & "The Nun's Priest's Tale" (#2383)$seed$,
    $seed$/books/JAMB-Poetry-Mini-Collection.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Verified public-domain poetry study collection pairing Lord Byron's "She Walks in Beauty" with Geoffrey Chaucer's "The Nun's Priest's Prologue & Tale".$seed$,
    $seed$indigo$seed$,
    $seed$/covers/jamb-poetry.png$seed$,
    array[$seed$JAMB Literature$seed$, $seed$Poetry$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    10,
    3
  )
on conflict (slug) do update set
  title = excluded.title,
  author = excluded.author,
  translator = excluded.translator,
  credit_line = excluded.credit_line,
  epub_url = excluded.epub_url,
  format = excluded.format,
  cover_image_url = excluded.cover_image_url,
  categories = excluded.categories,
  description = excluded.description,
  chapter_count = excluded.chapter_count,
  sort_order = excluded.sort_order,
  active = excluded.active,
  is_public_domain = true;

-- Ensure no old 2-3 chapter stubs remain in public.chapters for default EPUB books
delete from public.chapters
where book_id in (
  select id from public.books where slug in ('pd-meditations', 'pd-aesop', 'pd-art-of-war')
);

-- ----------------------------------------------------------------------------
-- 7. FIRST ADMIN PROMOTION & VERIFICATION QUERIES
-- ----------------------------------------------------------------------------
-- Promote your first admin user AFTER signing up via Supabase Auth:
--   update public.profiles set role = 'admin' where email = 'you@example.com';
--
-- Verification queries (run in Supabase SQL Editor after executing this file):
--   select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;
--   select id, name, public, file_size_limit from storage.buckets where id in ('ebooks', 'default-books');
--   select slug, title, chapter_count, active, sort_order from public.books where is_public_domain = true order by sort_order;
