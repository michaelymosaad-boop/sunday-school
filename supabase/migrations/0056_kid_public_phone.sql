-- ============================================================
-- 0056: رقم التليفون في صفحة المخدوم بالكارت (kid_lookup)
-- بيتشغل بعد 0055. بيعيد كتابة kid_lookup ومعاه phone من kid_details.
-- ============================================================

create or replace function public.kid_lookup(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kid       public.kids;
  v_cls       text;
  v_family    text;
  v_points    int;
  v_rank      int;
  v_total     int;
  v_fam_rank  int;
  v_scans     jsonb;
  v_device_id text;
  v_phone     text;
begin
  if p_code is null or char_length(trim(p_code)) < 4 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_kid from public.kids
    where (card_code = trim(p_code) or short_code = upper(trim(p_code))) and is_active;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  select c.name, nullif(btrim(coalesce(c.family_name, '')), '')
    into v_cls, v_family
  from public.classes c where c.id = v_kid.class_id;

  select total_points into v_points from public.public_leaderboard where kid_id = v_kid.id;
  v_points := coalesce(v_points, 0);

  select count(*) + 1 into v_rank from public.public_leaderboard where total_points > v_points;
  select count(*) into v_total from public.public_leaderboard;

  -- ترتيبه في الأسرة: بين المخدومين اللي فصولهم في نفس الأسرة
  if v_family is not null then
    select count(*) + 1 into v_fam_rank
    from public.public_leaderboard pl
    join public.kids k on k.id = pl.kid_id
    join public.classes c on c.id = k.class_id
    where c.family_name = v_family and pl.total_points > v_points;
  else
    v_fam_rank := null;
  end if;

  v_scans := public.kid_points_rows(v_kid.id);

  select phone into v_phone from public.kid_details where kid_id = v_kid.id;

  select device_id into v_device_id
  from public.device_identities
  where kid_id = v_kid.id
  limit 1;

  return jsonb_build_object(
    'found',       true,
    'kid_id',      v_kid.id,
    'name',        v_kid.full_name,
    'class',       v_cls,
    'family',      v_family,
    'phone',       v_phone,
    'family_rank', v_fam_rank,
    'short_code',  v_kid.short_code,
    'photo',       v_kid.photo_url,
    'points',      v_points,
    'rank',        v_rank,
    'total',       v_total,
    'scans',       v_scans,
    'device_id',   v_device_id
  );
end;
$$;

notify pgrst, 'reload schema';
