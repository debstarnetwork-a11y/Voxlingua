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
    array[$seed$Classics$seed$, $seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$, $seed$Religion & Spirituality$seed$],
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
    $seed$Complete collection of Aesop’s classic moral fables shared across generations and ready for reading aloud and translating worldwide.$seed$,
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
    array[$seed$Classics$seed$, $seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Nonfiction$seed$, $seed$History$seed$, $seed$Self-Development$seed$],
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
    $seed$Jane Austen’s beloved novel of wit, family dynamics, social expectations, and enduring affection between Elizabeth Bennet and Fitzwilliam Darcy.$seed$,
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
    $seed$Mary Shelley’s pioneering Gothic science-fiction masterpiece examining ambition, responsibility, and the fate of Victor Frankenstein’s creation.$seed$,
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
    $seed$Shakespeare’s sweeping tragedy of power, loyalty, and passion across Rome and Alexandria — complete 5-act text for study and audio listening.$seed$,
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
    $seed$The complete Tragedy of Hamlet, Prince of Denmark — Shakespeare’s landmark drama of conscience, duty, betrayal, and destiny.$seed$,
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
    $seed$Public domain via Project Gutenberg: "She Walks in Beauty" (#19221) & "The Nun’s Priest’s Tale" (#2383)$seed$,
    $seed$/books/JAMB-Poetry-Mini-Collection.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Verified public-domain poetry study collection pairing Lord Byron’s "She Walks in Beauty" with Geoffrey Chaucer’s "The Nun’s Priest’s Prologue & Tale".$seed$,
    $seed$indigo$seed$,
    $seed$/covers/jamb-poetry.png$seed$,
    array[$seed$JAMB Literature$seed$, $seed$Poetry$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    10,
    3
  ),
  (
    $seed$pd-jane-eyre$seed$,
    $seed$Jane Eyre$seed$,
    $seed$Charlotte Brontë$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1260)$seed$,
    $seed$/books/Jane-Eyre-Bronte.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Charlotte Brontë’s classic bildungsroman of courage, independence, moral integrity, and passionate devotion at Thornfield Hall.$seed$,
    $seed$purple$seed$,
    $seed$/covers/jane-eyre.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Romance$seed$, $seed$Horror/Gothic$seed$],
    true,
    true,
    true,
    11,
    40
  ),
  (
    $seed$pd-great-expectations$seed$,
    $seed$Great Expectations$seed$,
    $seed$Charles Dickens$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1400)$seed$,
    $seed$/books/Great-Expectations-Dickens.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Young Pip rises from the Kent marshes into London society, discovering the true measure of wealth, loyalty, and character.$seed$,
    $seed$blue$seed$,
    $seed$/covers/great-expectations.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$],
    false,
    true,
    true,
    12,
    60
  ),
  (
    $seed$pd-little-women$seed$,
    $seed$Little Women$seed$,
    $seed$Louisa May Alcott$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#37106)$seed$,
    $seed$/books/Little-Women-Alcott.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$The beloved chronicle of Meg, Jo, Beth, and Amy March growing from childhood dreams into resilient womanhood.$seed$,
    $seed$orange$seed$,
    $seed$/covers/little-women.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Children$seed$],
    false,
    true,
    true,
    13,
    52
  ),
  (
    $seed$pd-tom-sawyer$seed$,
    $seed$The Adventures of Tom Sawyer$seed$,
    $seed$Mark Twain$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#74)$seed$,
    $seed$/books/Adventures-of-Tom-Sawyer-Twain.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Mark Twain’s timeless Mississippi River adventure following imaginative Tom Sawyer and Huckleberry Finn.$seed$,
    $seed$blue$seed$,
    $seed$/covers/tom-sawyer.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Adventure$seed$, $seed$Children$seed$],
    false,
    true,
    true,
    14,
    35
  ),
  (
    $seed$pd-treasure-island$seed$,
    $seed$Treasure Island$seed$,
    $seed$Robert Louis Stevenson$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#120)$seed$,
    $seed$/books/Treasure-Island-Stevenson.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Young Jim Hawkins sets sail aboard the Hispaniola in pursuit of buried pirate gold and Long John Silver’s crew.$seed$,
    $seed$orange$seed$,
    $seed$/covers/treasure-island.jpg$seed$,
    array[$seed$Classics$seed$, $seed$Fiction$seed$, $seed$Adventure$seed$, $seed$Children$seed$],
    false,
    true,
    true,
    15,
    35
  ),
  (
    $seed$pd-macbeth$seed$,
    $seed$Macbeth$seed$,
    $seed$William Shakespeare$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1533)$seed$,
    $seed$/books/Macbeth-Shakespeare.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Shakespeare’s gripping Scottish tragedy tracing unchecked ambition, prophecy, guilt, and the fall of a crown.$seed$,
    $seed$purple$seed$,
    $seed$/covers/macbeth.jpg$seed$,
    array[$seed$Drama/Shakespeare$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    16,
    28
  ),
  (
    $seed$pd-othello$seed$,
    $seed$Othello$seed$,
    $seed$William Shakespeare$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1531)$seed$,
    $seed$/books/Othello-Shakespeare.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Shakespeare’s devastating tragedy of trust, envy, manipulation by Iago, and tragic devotion between Othello and Desdemona.$seed$,
    $seed$blue$seed$,
    $seed$/covers/othello.jpg$seed$,
    array[$seed$Drama/Shakespeare$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    17,
    15
  ),
  (
    $seed$pd-as-a-man-thinketh$seed$,
    $seed$As a Man Thinketh$seed$,
    $seed$James Allen$seed$,
    null,
    $seed$Public domain edition (1903), via Project Gutenberg (#4507)$seed$,
    $seed$/books/As-a-Man-Thinketh-James-Allen.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Concise classic essay exploring how disciplined thought shapes character, purpose, serenity, and achievement.$seed$,
    $seed$blue$seed$,
    $seed$/covers/as-a-man-thinketh.jpg$seed$,
    array[$seed$Self-Development$seed$, $seed$Philosophy$seed$, $seed$Nonfiction$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    18,
    10
  ),
  (
    $seed$pd-self-help$seed$,
    $seed$Self-Help$seed$,
    $seed$Samuel Smiles$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#935)$seed$,
    $seed$/books/Self-Help-Samuel-Smiles.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Samuel Smiles’ landmark Victorian treatise on perseverance, character, self-reliance, and lifelong learning.$seed$,
    $seed$orange$seed$,
    $seed$/covers/self-help.jpg$seed$,
    array[$seed$Self-Development$seed$, $seed$Nonfiction$seed$, $seed$History$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    19,
    15
  ),
  (
    $seed$pd-the-prophet$seed$,
    $seed$The Prophet$seed$,
    $seed$Kahlil Gibran$seed$,
    null,
    $seed$1923 First Edition · Public domain in the USA, via Project Gutenberg (#58585)$seed$,
    $seed$/books/The-Prophet-Kahlil-Gibran.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Kahlil Gibran’s luminous 28 poetic discourses on love, marriage, children, work, joy and sorrow, prayer, freedom, and farewell.$seed$,
    $seed$purple$seed$,
    $seed$/covers/the-prophet.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Poetry$seed$, $seed$Religion & Spirituality$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    20,
    28
  ),
  (
    $seed$pd-tao-te-ching$seed$,
    $seed$Tao Te Ching$seed$,
    $seed$Laozi$seed$,
    $seed$James Legge$seed$,
    $seed$Translated by James Legge · Public domain, via Project Gutenberg (#216)$seed$,
    $seed$/books/Tao-Te-Ching-Laozi.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$All 81 verses of the foundational Daoist classic on harmony with the Way, humility, effortless action (wu wei), and wisdom.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/tao-te-ching.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Religion & Spirituality$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    21,
    81
  ),
  (
    $seed$pd-origin-of-species$seed$,
    $seed$On the Origin of Species$seed$,
    $seed$Charles Darwin$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1228)$seed$,
    $seed$/books/On-the-Origin-of-Species-Darwin.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Charles Darwin’s foundational work presenting the theory of natural selection, variation, inheritance, and evolutionary biology.$seed$,
    $seed$blue$seed$,
    $seed$/covers/origin-of-species.jpg$seed$,
    array[$seed$Science$seed$, $seed$Nonfiction$seed$, $seed$History$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    22,
    17
  ),
  (
    $seed$pd-story-of-my-life$seed$,
    $seed$The Story of My Life$seed$,
    $seed$Helen Keller$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#2397)$seed$,
    $seed$/books/Story-of-My-Life-Helen-Keller.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Helen Keller’s inspiring autobiography recounting her breakthrough into language with Anne Sullivan and pursuit of education.$seed$,
    $seed$orange$seed$,
    $seed$/covers/story-of-my-life.jpg$seed$,
    array[$seed$Biography$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    23,
    32
  ),
  (
    $seed$pd-wizard-of-oz$seed$,
    $seed$The Wonderful Wizard of Oz$seed$,
    $seed$L. Frank Baum$seed$,
    null,
    $seed$Public domain edition (1900), via Project Gutenberg (#55)$seed$,
    $seed$/books/Wonderful-Wizard-of-Oz-Baum.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Dorothy Gale and Toto travel down the Yellow Brick Road alongside the Scarecrow, Tin Woodman, and Cowardly Lion to the Emerald City.$seed$,
    $seed$orange$seed$,
    $seed$/covers/wizard-of-oz.jpg$seed$,
    array[$seed$Children$seed$, $seed$Fiction$seed$, $seed$Adventure$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    24,
    26
  ),
  (
    $seed$pd-milton-collection$seed$,
    $seed$Paradise Lost & Selected Poems$seed$,
    $seed$John Milton$seed$,
    null,
    $seed$Public domain via Project Gutenberg: Paradise Lost (#26) & Shorter Poems (#1745)$seed$,
    $seed$/books/Milton-Paradise-Lost-and-Poems.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete 12 Books of Milton’s epic Paradise Lost paired with Lycidas, "On His Blindness" ("When I consider how my light is spent"), L’Allegro, and Il Penseroso.$seed$,
    $seed$purple$seed$,
    $seed$/covers/milton-poetry.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Classics$seed$, $seed$Religion & Spirituality$seed$],
    true,
    true,
    true,
    25,
    16
  ),
  (
    $seed$pd-tennyson-collection$seed$,
    $seed$In Memoriam & Ulysses$seed$,
    $seed$Alfred, Lord Tennyson$seed$,
    null,
    $seed$Public domain via Project Gutenberg: In Memoriam (#70950) & Early Poems (#8601)$seed$,
    $seed$/books/Tennyson-In-Memoriam-and-Ulysses.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Tennyson’s celebrated dramatic monologue "Ulysses" followed by his complete elegiac cycle In Memoriam A.H.H.$seed$,
    $seed$blue$seed$,
    $seed$/covers/tennyson-poetry.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    26,
    130
  ),
  (
    $seed$pd-john-donne-collection$seed$,
    $seed$Collected Poems & Holy Sonnets$seed$,
    $seed$John Donne$seed$,
    null,
    $seed$Public domain edition (Grierson), via Project Gutenberg (#48688)$seed$,
    $seed$/books/John-Donne-Collected-Poems.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$John Donne’s metaphysical Songs, Sonnets, and Holy Sonnets — including "The Flea", "A Valediction: Forbidding Mourning", "The Good-Morrow", "Death, be not proud", and "Batter my heart".$seed$,
    $seed$indigo$seed$,
    $seed$/covers/john-donne.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Classics$seed$, $seed$Religion & Spirituality$seed$],
    true,
    true,
    true,
    27,
    92
  ),
  (
    $seed$pd-shakespeare-sonnets$seed$,
    $seed$Shakespeare's Sonnets (Complete 154)$seed$,
    $seed$William Shakespeare$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1041)$seed$,
    $seed$/books/Shakespeare-Sonnets-Complete.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete 154 sonnets by William Shakespeare meditating on time, beauty, love, mortality, and poetic immortality.$seed$,
    $seed$purple$seed$,
    $seed$/covers/shakespeare-sonnets.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Drama/Shakespeare$seed$, $seed$Classics$seed$, $seed$Romance$seed$],
    false,
    true,
    true,
    28,
    154
  ),
  (
    $seed$pd-andrew-marvell$seed$,
    $seed$To His Coy Mistress & Selected Poems$seed$,
    $seed$Andrew Marvell$seed$,
    null,
    $seed$Public domain via Project Gutenberg (#66619, The Oxford Book of English Verse)$seed$,
    $seed$/books/Andrew-Marvell-Selected-Poems.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Andrew Marvell’s finest carpe diem and pastoral verse, featuring "To His Coy Mistress", "Thoughts in a Garden", "An Horatian Ode", and "Bermudas".$seed$,
    $seed$orange$seed$,
    $seed$/covers/andrew-marvell.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    29,
    7
  ),
  (
    $seed$pd-blake-songs$seed$,
    $seed$Songs of Innocence and of Experience$seed$,
    $seed$William Blake$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#1934)$seed$,
    $seed$/books/Blake-Songs-of-Innocence-and-Experience.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$William Blake’s visionary illustrated cycle contrasting childhood wonder with worldly reality — including "The Human Abstract", "The Tyger", "The Lamb", and "London".$seed$,
    $seed$blue$seed$,
    $seed$/covers/blake-songs.jpg$seed$,
    array[$seed$Poetry$seed$, $seed$Classics$seed$, $seed$Religion & Spirituality$seed$],
    false,
    true,
    true,
    30,
    48
  ),
  (
    $seed$pd-plato-apology$seed$,
    $seed$Apology (Defence of Socrates)$seed$,
    $seed$Plato$seed$,
    $seed$Benjamin Jowett$seed$,
    $seed$Translated by Benjamin Jowett · Public domain, via Project Gutenberg (#1656)$seed$,
    $seed$/books/Plato-Apology.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Plato’s account of Socrates’ defence speech in Athens. Socrates wrote nothing himself — his philosophy, questioning method, and voice come down to us through Plato’s dialogues.$seed$,
    $seed$blue$seed$,
    $seed$/covers/plato-apology.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Classics$seed$, $seed$History$seed$],
    true,
    true,
    true,
    31,
    2
  ),
  (
    $seed$pd-plato-republic$seed$,
    $seed$The Republic$seed$,
    $seed$Plato$seed$,
    $seed$Benjamin Jowett$seed$,
    $seed$Translated by Benjamin Jowett · Public domain, via Project Gutenberg (#1497)$seed$,
    $seed$/books/Plato-The-Republic.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Plato’s master dialogue on justice, education, and the ideal state. Because Socrates wrote no works, Plato’s dialogues remain our primary witness to Socrates’ philosophy.$seed$,
    $seed$purple$seed$,
    $seed$/covers/plato-republic.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    32,
    13
  ),
  (
    $seed$pd-nicomachean-ethics$seed$,
    $seed$The Nicomachean Ethics$seed$,
    $seed$Aristotle$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#8438)$seed$,
    $seed$/books/Aristotle-Nicomachean-Ethics.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Aristotle’s cornerstone inquiry into human flourishing (eudaimonia), moral virtue, practical wisdom, friendship, and the good life.$seed$,
    $seed$blue$seed$,
    $seed$/covers/nicomachean-ethics.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Classics$seed$, $seed$Self-Development$seed$],
    false,
    true,
    true,
    33,
    127
  ),
  (
    $seed$pd-aristotle-politics$seed$,
    $seed$Politics: A Treatise on Government$seed$,
    $seed$Aristotle$seed$,
    $seed$William Ellis$seed$,
    $seed$Translated by William Ellis · Public domain, via Project Gutenberg (#6762)$seed$,
    $seed$/books/Aristotle-Politics.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Aristotle’s classical study of citizenship, constitutions, law, civic virtue, and the governance of political communities.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/aristotle-politics.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$History$seed$, $seed$Nonfiction$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    34,
    106
  ),
  (
    $seed$pd-epictetus-enchiridion$seed$,
    $seed$The Enchiridion (Manual)$seed$,
    $seed$Epictetus$seed$,
    $seed$Thomas Wentworth Higginson$seed$,
    $seed$Translated by Thomas Wentworth Higginson · Public domain, via Project Gutenberg (#45109)$seed$,
    $seed$/books/Epictetus-Enchiridion.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Classic Stoic handbook distinguishing what lies within our control from what lies outside it, cultivating inner freedom and composure.$seed$,
    $seed$orange$seed$,
    $seed$/covers/epictetus-enchiridion.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Self-Development$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    35,
    52
  ),
  (
    $seed$pd-seneca-morals$seed$,
    $seed$Seneca's Morals of a Happy Life, Benefits, Anger and Clemency$seed$,
    $seed$Lucius Annaeus Seneca$seed$,
    $seed$Sir Roger L'Estrange$seed$,
    $seed$Abstracted & translated by Sir Roger L'Estrange · Public domain, via Project Gutenberg (#56075)$seed$,
    $seed$/books/Seneca-Morals-and-Epistles.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$L’Estrange’s classic English Stoic compilation drawn from Seneca’s Epistles and moral treatises on a happy life, gratitude, anger, and clemency.$seed$,
    $seed$purple$seed$,
    $seed$/covers/seneca-morals.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Self-Development$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    36,
    63
  ),
  (
    $seed$pd-descartes-discourse$seed$,
    $seed$Discourse on Method$seed$,
    $seed$René Descartes$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#59)$seed$,
    $seed$/books/Descartes-Discourse-on-Method.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Descartes’ landmark philosophical and scientific treatise introducing methodical doubt and "I think, therefore I am."$seed$,
    $seed$blue$seed$,
    $seed$/covers/descartes-discourse.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Science$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    37,
    7
  ),
  (
    $seed$pd-descartes-meditations$seed$,
    $seed$Meditations on First Philosophy$seed$,
    $seed$René Descartes$seed$,
    $seed$William Molyneux (1680)$seed$,
    $seed$Six Metaphysical Meditations (tr. William Molyneux) · Public domain, via Project Gutenberg (#70091)$seed$,
    $seed$/books/Descartes-Meditations-on-First-Philosophy.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Descartes’ Six Metaphysical Meditations examining certainty, mind and body, perception, and existence alongside Hobbes’s objections.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/descartes-meditations.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    38,
    41
  ),
  (
    $seed$pd-confucius-analects$seed$,
    $seed$The Analects of Confucius$seed$,
    $seed$Confucius$seed$,
    $seed$James Legge$seed$,
    $seed$Translated by James Legge · Public domain, via Project Gutenberg (#3330)$seed$,
    $seed$/books/Confucius-Analects.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$All 20 Books of Confucius’s collected teachings on benevolence (ren), filial duty, learning, leadership, and ethical conduct.$seed$,
    $seed$orange$seed$,
    $seed$/covers/confucius-analects.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Religion & Spirituality$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    39,
    20
  ),
  (
    $seed$pd-augustine-confessions$seed$,
    $seed$The Confessions of St. Augustine$seed$,
    $seed$St. Augustine of Hippo$seed$,
    $seed$E. B. Pusey$seed$,
    $seed$Translated by E. B. Pusey · Public domain, via Project Gutenberg (#3296)$seed$,
    $seed$/books/Augustine-Confessions.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$St. Augustine’s 13-Book spiritual autobiography and philosophical meditation on memory, time, grace, and truth.$seed$,
    $seed$purple$seed$,
    $seed$/covers/augustine-confessions.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Religion & Spirituality$seed$, $seed$Biography$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    40,
    14
  ),
  (
    $seed$pd-mill-on-liberty$seed$,
    $seed$On Liberty$seed$,
    $seed$John Stuart Mill$seed$,
    null,
    $seed$Public domain edition (1859), via Project Gutenberg (#34901)$seed$,
    $seed$/books/Mill-On-Liberty.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$John Stuart Mill’s enduring defence of freedom of thought, open debate, individuality, and the limits of authority.$seed$,
    $seed$blue$seed$,
    $seed$/covers/mill-on-liberty.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Nonfiction$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    41,
    9
  ),
  (
    $seed$pd-rousseau-social-contract$seed$,
    $seed$The Social Contract & Discourses$seed$,
    $seed$Jean-Jacques Rousseau$seed$,
    $seed$G. D. H. Cole$seed$,
    $seed$Translated by G. D. H. Cole · Public domain, via Project Gutenberg (#46333)$seed$,
    $seed$/books/Rousseau-Social-Contract.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Rousseau’s foundational work on popular sovereignty, civic liberty, the general will, and political philosophy.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/rousseau-social-contract.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$History$seed$, $seed$Nonfiction$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    42,
    65
  ),
  (
    $seed$pd-nietzsche-zarathustra$seed$,
    $seed$Thus Spoke Zarathustra$seed$,
    $seed$Friedrich Nietzsche$seed$,
    $seed$Thomas Common$seed$,
    $seed$Translated by Thomas Common · Public domain, via Project Gutenberg (#1998)$seed$,
    $seed$/books/Nietzsche-Thus-Spoke-Zarathustra.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Nietzsche’s philosophical poem-novel exploring self-overcoming, creative values, and eternal recurrence.$seed$,
    $seed$purple$seed$,
    $seed$/covers/nietzsche-zarathustra.jpg$seed$,
    array[$seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Fiction$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    43,
    144
  ),
  (
    $seed$pd-quiller-couch-writing$seed$,
    $seed$On the Art of Writing$seed$,
    $seed$Arthur Quiller-Couch$seed$,
    null,
    $seed$Public domain Cambridge lectures (1916), via Project Gutenberg (#17470)$seed$,
    $seed$/books/Quiller-Couch-On-the-Art-of-Writing.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Sir Arthur Quiller-Couch’s celebrated Cambridge lectures on craft, style, verse vs prose, and murdering your darlings.$seed$,
    $seed$orange$seed$,
    $seed$/covers/art-of-writing.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$, $seed$Classics$seed$],
    true,
    true,
    true,
    44,
    14
  ),
  (
    $seed$pd-aristotle-poetics$seed$,
    $seed$The Poetics of Aristotle$seed$,
    $seed$Aristotle$seed$,
    $seed$S. H. Butcher$seed$,
    $seed$Translated by S. H. Butcher · Public domain, via Project Gutenberg (#1974)$seed$,
    $seed$/books/Aristotle-Poetics.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$The earliest surviving treatise on dramatic theory and storytelling — plot, character, catharsis, and tragedy.$seed$,
    $seed$blue$seed$,
    $seed$/covers/aristotle-poetics.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Philosophy$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Drama/Shakespeare$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    45,
    15
  ),
  (
    $seed$pd-horace-ars-poetica$seed$,
    $seed$Ars Poetica & The Works of Horace$seed$,
    $seed$Horace$seed$,
    null,
    $seed$Public domain edition, via Project Gutenberg (#14020)$seed$,
    $seed$/books/Horace-Ars-Poetica-and-Works.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Complete Works of Roman poet Horace featuring his influential treatise on writing and poetry craft, Ars Poetica ("Horace’s Book Upon the Art of Poetry"), plus Odes, Satires, and Epistles.$seed$,
    $seed$purple$seed$,
    $seed$/covers/horace-ars-poetica.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Poetry$seed$, $seed$Ancient & Classic Philosophers$seed$, $seed$Classics$seed$],
    false,
    true,
    true,
    46,
    11
  ),
  (
    $seed$pd-elements-of-style$seed$,
    $seed$The Elements of Style (1918)$seed$,
    $seed$William Strunk Jr.$seed$,
    null,
    $seed$1918 Cornell original · Public domain, via Project Gutenberg (#37134)$seed$,
    $seed$/books/Strunk-Elements-of-Style-1918.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$William Strunk Jr.’s crisp original 1918 guide to clear English prose: elementary rules of usage, active voice, and omitting needless words.$seed$,
    $seed$blue$seed$,
    $seed$/covers/elements-of-style.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$],
    true,
    true,
    true,
    47,
    27
  ),
  (
    $seed$pd-philosophy-of-style$seed$,
    $seed$The Philosophy of Style$seed$,
    $seed$Herbert Spencer$seed$,
    null,
    $seed$Public domain essay, via Project Gutenberg (#5849)$seed$,
    $seed$/books/Spencer-Philosophy-of-Style.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Herbert Spencer’s concise classic essay arguing that effective prose economy conserves the reader’s mental energy.$seed$,
    $seed$indigo$seed$,
    $seed$/covers/philosophy-of-style.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Nonfiction$seed$, $seed$Philosophy$seed$],
    false,
    true,
    true,
    48,
    10
  ),
  (
    $seed$pd-cody-writing-speaking$seed$,
    $seed$The Art of Writing & Speaking the English Language$seed$,
    $seed$Sherwin Cody$seed$,
    null,
    $seed$Public domain classic rhetoric manual (1903), via Project Gutenberg (#19719)$seed$,
    $seed$/books/Cody-Art-of-Writing-and-Speaking.epub$seed$,
    $seed$epub$seed$,
    $seed$English$seed$,
    $seed$Practical public-domain manual on word study, English composition, clear paragraph structure, and persuasive rhetoric.$seed$,
    $seed$orange$seed$,
    $seed$/covers/cody-writing-speaking.jpg$seed$,
    array[$seed$Writing & Creativity$seed$, $seed$Nonfiction$seed$, $seed$Self-Development$seed$],
    false,
    true,
    true,
    49,
    29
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
