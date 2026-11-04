-- Allow a U.S. five-digit ZIP code as a load endpoint in addition to City, ST.
-- Apply after supabase_load_data_quality_v4_3_15.sql and
-- supabase_load_stops_setup.sql. This changes validation only: no rows,
-- financial formulas, RLS policies, or route-stop structure are modified.

begin;

create or replace function public.milevoxa_normalize_us_location(value text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  cleaned text;
  city_part text;
  state_part text;
  parts text[];
begin
  cleaned := regexp_replace(trim(coalesce(value, '')), '\s+', ' ', 'g');

  if cleaned ~ '^[0-9]{5}$' then
    return cleaned;
  end if;

  parts := regexp_match(cleaned, '^(.+),\s*([A-Za-z]{2})$');
  if parts is null then
    raise exception 'Location must use "City, ST" or a five-digit U.S. ZIP code.';
  end if;

  city_part := initcap(lower(trim(parts[1])));
  state_part := upper(trim(parts[2]));

  if city_part = '' then
    raise exception 'Location city is required.';
  end if;
  if not public.milevoxa_valid_us_state_code(state_part) then
    raise exception 'Invalid U.S. state code: %', state_part;
  end if;

  return city_part || ', ' || state_part;
end;
$$;

comment on function public.milevoxa_normalize_us_location(text) is
  'Normalizes U.S. City, ST load endpoints or accepts a five-digit ZIP code.';

commit;
