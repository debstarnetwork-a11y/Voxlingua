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
  format text not null check (format in ('epub', 'pdf', 'txt', 'builtin')),
  language text not null default 'English',
  description text,
  cover_variant text not null default 'blue' check (cover_variant in ('blue', 'purple', 'orange', 'indigo')),
  cover_image_url text,
  featured boolean not null default false,
  is_public_domain boolean not null default false,
  file_size_bytes bigint,
  storage_path text,
  created_at timestamptz not null default now()
);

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
create index if not exists idx_chapters_book_order on public.chapters(book_id, order_index);
create index if not exists idx_bookmarks_user_book on public.bookmarks(user_id, book_id);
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
  using (is_public_domain = true or (select auth.uid()) = user_id or public.is_admin());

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
        and (b.is_public_domain = true or b.user_id = (select auth.uid()) or public.is_admin())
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

-- ----------------------------------------------------------------------------
-- 6. IDEMPOTENT PUBLIC-DOMAIN SEED DATA (Books + Chapters)
-- ----------------------------------------------------------------------------

insert into public.books (
  slug, title, author, format, language, description,
  cover_variant, cover_image_url, featured, is_public_domain
)
values
  (
    $seed$pd-meditations$seed$,
    $seed$Meditations$seed$,
    $seed$Marcus Aurelius (Trans. George Long)$seed$,
    $seed$builtin$seed$,
    $seed$English$seed$,
    $seed$Personal reflections of Roman Emperor Marcus Aurelius on Stoic philosophy, resilience, clarity of mind, and service to humanity. Public Domain.$seed$,
    $seed$blue$seed$,
    $seed$https://i.postimg.cc/rK82FySR/Meditations-A-Roman-Sage-at-Sunset.png$seed$,
    true,
    true
  ),
  (
    $seed$pd-aesop$seed$,
    $seed$Aesop's Fables$seed$,
    $seed$Aesop (Classic Public Domain Edition)$seed$,
    $seed$builtin$seed$,
    $seed$English$seed$,
    $seed$Timeless short moral tales shared across continents and translated into hundreds of languages for listeners of every age. Public Domain.$seed$,
    $seed$orange$seed$,
    $seed$https://i.postimg.cc/MfYkbg87/Aesop-s-Fables-Classic-Animal-Tales.png$seed$,
    true,
    true
  ),
  (
    $seed$pd-art-of-war$seed$,
    $seed$The Art of War$seed$,
    $seed$Sun Tzu (Trans. Lionel Giles)$seed$,
    $seed$builtin$seed$,
    $seed$English$seed$,
    $seed$Classical Chinese treatise on strategy, foresight, adaptability, and preparation. Translated into English in the Public Domain.$seed$,
    $seed$purple$seed$,
    $seed$https://i.postimg.cc/CdCVgnfC/The-Art-of-War-Timeless-Strategy.png$seed$,
    true,
    true
  )
on conflict (slug) do nothing;

insert into public.chapters (book_id, title, content, order_index)
select b.id, v.title, v.content, v.order_index
from public.books b
join (
  values
    (
      $seed$pd-meditations$seed$,
      $seed$Book I: Debts and Lessons$seed$,
      $seed$From my grandfather Verus I learned good morals and the government of my temper. From the reputation and remembrance of my father, modesty and a manly character. From my mother, piety and beneficence, and abstinence, not only from evil deeds, but even from evil thoughts; and further, simplicity in my way of living, far removed from the habits of the rich.

From my governor, to be neither of the green nor of the blue party at the games in the Circus, nor a partisan either of the Parmularius or the Scutarius at the gladiators fights; from him too I learned endurance of labor, and to want little, and to work with my own hands, and not to meddle with other people affairs, and not to be ready to listen to slander.$seed$,
      0
    ),
    (
      $seed$pd-meditations$seed$,
      $seed$Book II: On Morning Resolve$seed$,
      $seed$Begin the morning by saying to yourself, I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial. All these things happen to them by reason of their ignorance of what is good and evil. But I who have seen the nature of the good that it is beautiful, and of the bad that it is ugly, and the nature of him who does wrong, that it is akin to me, not only of the same blood or seed, but that it participates in the same intelligence and the same portion of the divinity, I can neither be injured by any of them, for no one can fix on me what is ugly, nor can I be angry with my kinsman, nor hate him.

We are made for cooperation, like feet, like hands, like eyelids, like the rows of the upper and lower teeth. To act against one another then is contrary to nature; and it is acting against one another to be vexed and to turn away.$seed$,
      1
    ),
    (
      $seed$pd-meditations$seed$,
      $seed$Book IV: The Inner Citadel$seed$,
      $seed$Men seek retreats for themselves, houses in the country, seashores, and mountains; and you too are wont to desire such things very much. But this is altogether a mark of the most common sort of men, for it is in your power whenever you shall choose to retire into yourself. For nowhere either with more quiet or more freedom from trouble does a man retire than into his own soul, particularly when he has within him such thoughts that by looking into them he is immediately in perfect tranquility.

The universe is transformation: life is opinion. Waste no more time arguing about what a good person should be. Be one.$seed$,
      2
    ),
    (
      $seed$pd-aesop$seed$,
      $seed$The Tortoise and the Hare$seed$,
      $seed$A Hare was making fun of the Tortoise one day for being so slow. Do you ever get anywhere? he asked with a mocking laugh. Yes, replied the Tortoise, and I get there sooner than you think. I will run you a race and prove it.

The Hare was much amused at the idea of running a race with the Tortoise, but for the fun of the thing he agreed. So the Fox, who had consented to act as judge, marked the distance and started the runners off. The Hare was soon far out of sight, and to make the Tortoise feel very deeply how ridiculous it was for him to try a race with a Hare, he lay down beside the course to take a nap until the Tortoise should catch up.

The Tortoise meanwhile kept going slowly but steadily, and, after a time, passed the place where the Hare was sleeping. But the Hare slept on very peacefully; and when at last he did wake up, the Tortoise was near the goal. The Hare now ran his swiftest, but he could not overtake the Tortoise in time. Slow and steady wins the race.$seed$,
      0
    ),
    (
      $seed$pd-aesop$seed$,
      $seed$The Lion and the Mouse$seed$,
      $seed$A Lion lay asleep in the forest, his great head resting on his paws. A timid little Mouse came upon him unexpectedly, and in her fright and haste to get away, ran across the Lion nose. Roused from his nap, the Lion laid his huge paw angrily on the tiny creature to kill her.

Spare me! begged the poor Mouse. Please let me go and some day I will surely repay you. The Lion was much amused to think that a Mouse could ever help him. But he was generous and finally let the Mouse go.

Some days later, while stalking his prey in the forest, the Lion was caught in the toils of a hunter net. Unable to free himself, he filled the forest with his angry roaring. The Mouse knew the voice and quickly found the Lion struggling in the net. Running to one of the great ropes that bound him, she gnawed it until it parted, and soon the Lion was free. Little friends may prove great friends.$seed$,
      1
    ),
    (
      $seed$pd-aesop$seed$,
      $seed$The Wind and the Sun$seed$,
      $seed$The North Wind and the Sun were disputing which was the stronger, when a traveler came along wrapped in a warm cloak. They agreed that the one who first succeeded in making the traveler take his cloak off should be considered stronger than the other.

Then the North Wind blew as hard as he could, but the more he blew the more closely did the traveler fold his cloak around him; and at last the North Wind gave up the attempt. Then the Sun shined out warmly, and immediately the traveler took off his cloak. And so the North Wind was obliged to confess that the Sun was the stronger of the two. Gentleness and kind persuasion win where force and bluster fail.$seed$,
      2
    ),
    (
      $seed$pd-art-of-war$seed$,
      $seed$Chapter I: Laying Plans$seed$,
      $seed$Sun Tzu said: The art of war is of vital importance to the State. It is a matter of life and death, a road either to safety or to ruin. Hence it is a subject of inquiry which can on no account be neglected.

The art of war, then, is governed by five constant factors, to be taken into account in one deliberations, when seeking to determine the conditions obtaining in the field. These are: The Moral Law; Heaven; Earth; The Commander; Method and discipline. Every general has heard of these five heads: he who knows them will be victorious; he who knows them not will fail.$seed$,
      0
    ),
    (
      $seed$pd-art-of-war$seed$,
      $seed$Chapter III: Attack by Stratagem$seed$,
      $seed$In the practical art of war, the best thing of all is to take the enemy country whole and intact; to shatter and destroy it is not so good. Hence to fight and conquer in all your battles is not supreme excellence; supreme excellence consists in breaking the enemy resistance without fighting.

Know the enemy and know yourself; in a hundred battles you will never be in peril. When you are ignorant of the enemy but know yourself, your chances of winning or losing are equal. If ignorant both of your enemy and of yourself, you are certain in every battle to be in peril.$seed$,
      1
    )
) as v(slug, title, content, order_index) on b.slug = v.slug
on conflict (book_id, order_index) do nothing;

-- ----------------------------------------------------------------------------
-- 7. FIRST ADMIN PROMOTION & VERIFICATION QUERIES
-- ----------------------------------------------------------------------------
-- Promote your first admin user AFTER signing up via Supabase Auth:
--   update public.profiles set role = 'admin' where email = 'you@example.com';
--
-- Verification queries (run in Supabase SQL Editor after executing this file):
--   select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;
--   select id, name, public, file_size_limit from storage.buckets where id = 'ebooks';
--   select slug, title from public.books where is_public_domain = true order by slug;
