-- ============================================================
-- 0063: ترتيب المخدوم في الأسرة في دالة kid_profile
-- - نفس دالة 0023 بالظبط، وزوّدنا family_rank: { rank, total }
--   (المخدومين اللي فصولهم تحت نفس الأسرة، بنفس نقاط public_leaderboard)
-- - لو الفصل مالهوش أسرة، family_rank بيرجع null
-- - الصورة زي ما هي (للأدمن بس) لحد ما نقرر
-- شغّل الملف ده في Supabase SQL Editor بعد 0062.
-- ============================================================

create or replace function public.kid_profile(p_kid_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kid        public.kids;
  v_cls        text;
  v_family     text;
  v_points     int;
  v_rank       int;
  v_total      int;
  v_fam_rank   int;
  v_fam_total  int;
  v_scans      jsonb;
begin
  if not public.is_staff() then
    raise exception 'not allowed';
  end if;

  select * into v_kid from public.kids where id = p_kid_id and is_active;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  select c.name, c.family_name into v_cls, v_family
  from public.classes c where c.id = v_kid.class_id;

  select total_points into v_points from public.public_leaderboard where kid_id = v_kid.id;
  v_points := coalesce(v_points, 0);

  select count(*) + 1 into v_rank from public.public_leaderboard where total_points > v_points;
  select count(*) into v_total from public.public_leaderboard;

  if nullif(trim(coalesce(v_family, '')), '') is not null then
    select count(*) + 1 into v_fam_rank
    from public.public_leaderboard pl
    join public.kids k on k.id = pl.kid_id and k.is_active
    join public.classes c on c.id = k.class_id
    where c.family_name = v_family and pl.total_points > v_points;

    select count(*) into v_fam_total
    from public.public_leaderboard pl
    join public.kids k on k.id = pl.kid_id and k.is_active
    join public.classes c on c.id = k.class_id
    where c.family_name = v_family;
  end if;

  v_scans := public.kid_points_rows(v_kid.id);

  return jsonb_build_object(
    'found', true,
    'kid_id', v_kid.id,
    'name', v_kid.full_name,
    'class', v_cls,
    'photo', case when public.is_admin() then v_kid.photo_url end,
    'points', v_points,
    'rank', v_rank,
    'total', v_total,
    'family_rank', case
      when nullif(trim(coalesce(v_family, '')), '') is not null
        then jsonb_build_object('rank', v_fam_rank, 'total', v_fam_total)
      else null
    end,
    'scans', v_scans
  );
end;
$$;

revoke execute on function public.kid_profile(bigint) from public, anon;
grant  execute on function public.kid_profile(bigint) to authenticated;
