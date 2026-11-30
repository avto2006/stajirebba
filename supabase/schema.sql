create extension if not exists "uuid-ossp";

create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  email text not null,
  full_name text,
  role text not null check (role in ('organizer', 'admin')) default 'organizer',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.students (
  id uuid default uuid_generate_v4() primary key,
  full_name text not null,
  grade_or_track text not null,
  email text not null,
  telegram_chat_id text,
  phone text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

insert into public.students (id, full_name, grade_or_track, email, telegram_chat_id, phone) values
('d0600000-0000-0000-0000-000000000001', 'ნიკოლოზ ბერიძე', 'Python Track - Grade 10', 'nikoloz.beridze@example.com', '123456781', '+995599112233'),
('d0600000-0000-0000-0000-000000000002', 'მარიამ დოლიძე', 'Web Development - Grade 11', 'mariam.dolidze@example.com', '123456782', '+995599223344'),
('d0600000-0000-0000-0000-000000000003', 'გიორგი ჩიქოვანი', 'AI & Data Science - Grade 12', 'giorgi.chikovani@example.com', '123456783', '+995599334455'),
('d0600000-0000-0000-0000-000000000004', 'ანასტასია მამულაშვილი', 'Python Track - Grade 9', 'anastasia.mamulashvili@example.com', '123456784', '+995599445566'),
('d0600000-0000-0000-0000-000000000005', 'ლუკა კვარაცხელია', 'Web Development - Grade 10', 'luka.kvaratskhelia@example.com', '123456785', '+995599556677'),
('d0600000-0000-0000-0000-000000000006', 'თამარ გელაშვილი', 'UI/UX Design - Grade 11', 'tamar.gelashvili@example.com', '123456786', '+995599667788'),
('d0600000-0000-0000-0000-000000000007', 'საბა წერეთელი', 'AI & Data Science - Grade 11', 'saba.tsereteli@example.com', '123456787', '+995599778899'),
('d0600000-0000-0000-0000-000000000008', 'ნინო შენგელია', 'Python Track - Grade 12', 'nino.shengelia@example.com', '123456788', '+995599889900'),
('d0600000-0000-0000-0000-000000000009', 'დავით ქავთარაძე', 'Web Development - Grade 9', 'davit.kavtaradze@example.com', '123456789', '+995599990011'),
('d0600000-0000-0000-0000-000000000010', 'ელიზაბედ ჯაფარიძე', 'UI/UX Design - Grade 10', 'elene.japaridze@example.com', '123456790', '+995599001122')
on conflict (id) do nothing;

create table if not exists public.campaigns (
  id uuid default uuid_generate_v4() primary key,
  title text not null,
  message_template text not null,
  channel text not null check (channel in ('email', 'telegram', 'sms')),
  recipient_ids uuid[] not null,
  status text not null check (status in ('pending_approval', 'approved', 'completed')) default 'pending_approval',
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.notification_logs (
  id uuid default uuid_generate_v4() primary key,
  campaign_id uuid references public.campaigns(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  student_name text not null,
  channel text not null check (channel in ('email', 'telegram', 'sms')),
  recipient_contact text not null,
  rendered_message text not null,
  status text not null check (status in ('sent', 'failed')),
  error_message text,
  idempotency_key text not null unique,
  sent_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.campaigns enable row level security;
alter table public.notification_logs enable row level security;

create or replace function public.fn_is_admin() returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
end;
$$ language plpgsql security definer;

create or replace function public.fn_is_authenticated() returns boolean as $$
begin
  return auth.uid() is not null;
end;
$$ language plpgsql security definer;

create policy "Profiles viewable by auth users" on public.profiles for select using (public.fn_is_authenticated());
create policy "Admins full CRUD profiles" on public.profiles for all using (public.fn_is_admin()) with check (public.fn_is_admin());

create policy "Read students" on public.students for select using (public.fn_is_authenticated());
create policy "Admins full CRUD students" on public.students for all using (public.fn_is_admin()) with check (public.fn_is_admin());

create policy "Read campaigns" on public.campaigns for select using (public.fn_is_authenticated());
create policy "Organizers insert pending campaigns" on public.campaigns for insert with check (public.fn_is_authenticated() and status = 'pending_approval');
create policy "Admins full CRUD campaigns" on public.campaigns for all using (public.fn_is_admin()) with check (public.fn_is_admin());

create policy "Read logs" on public.notification_logs for select using (public.fn_is_authenticated());
create policy "System and admins insert logs" on public.notification_logs for all using (public.fn_is_authenticated()) with check (public.fn_is_authenticated());

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name', coalesce(new.raw_user_meta_data->>'role', 'organizer'));
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
