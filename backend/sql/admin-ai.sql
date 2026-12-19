-- Run with the application database owner. This adds analytical objects only.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sney3i_ai_reader') THEN
    CREATE ROLE sney3i_ai_reader LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;

ALTER ROLE sney3i_ai_reader NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE sney3i_ai_reader SET default_transaction_read_only = on;
ALTER ROLE sney3i_ai_reader SET statement_timeout = '3s';
ALTER ROLE sney3i_ai_reader SET search_path = pg_catalog;

CREATE SCHEMA IF NOT EXISTS ai_analytics;
REVOKE ALL ON SCHEMA ai_analytics FROM PUBLIC;
GRANT USAGE ON SCHEMA ai_analytics TO sney3i_ai_reader;

CREATE OR REPLACE VIEW ai_analytics.providers WITH (security_barrier = true) AS
SELECT
  u.name AS provider_name,
  CASE
    WHEN lower(trim(split_part(coalesce(u.address, ''), ',', 1))) IN (
      'tunis', 'ariana', 'ben arous', 'manouba', 'nabeul', 'zaghouan',
      'bizerte', 'beja', 'jendouba', 'kef', 'siliana', 'sousse',
      'monastir', 'mahdia', 'sfax', 'kairouan', 'kasserine', 'sidi bouzid',
      'gabes', 'medenine', 'tataouine', 'gafsa', 'tozeur', 'kebili'
    ) THEN initcap(trim(split_part(u.address, ',', 1)))
    ELSE 'Non renseigné'
  END AS governorate,
  ratings.average_rating,
  coalesce(ratings.review_count, 0)::integer AS review_count,
  coalesce(service_counts.service_count, 0)::integer AS service_count
FROM public.users u
LEFT JOIN (
  SELECT sr.prestataire_id, round(avg(r.score)::numeric, 2) AS average_rating,
         count(*)::integer AS review_count
  FROM public.reviews r
  JOIN public.service_requests sr ON sr.id = r.service_request_id
  WHERE r.deleted_at IS NULL
  GROUP BY sr.prestataire_id
) ratings ON ratings.prestataire_id = u.id
LEFT JOIN (
  SELECT s.prestataire_id, count(*)::integer AS service_count
  FROM public.services s
  WHERE s.deleted_at IS NULL
  GROUP BY s.prestataire_id
) service_counts ON service_counts.prestataire_id = u.id
WHERE u.role = 'prestataire' AND u.deleted_at IS NULL;

CREATE OR REPLACE VIEW ai_analytics.rated_providers WITH (security_barrier = true) AS
SELECT provider_name, governorate, average_rating, review_count, service_count
FROM ai_analytics.providers
WHERE average_rating IS NOT NULL;

CREATE OR REPLACE VIEW ai_analytics.services WITH (security_barrier = true) AS
SELECT s.title AS service_title, s.status::text AS status, s.price,
       s.created_at, coalesce(c.name, 'Sans catégorie') AS category_name,
       coalesce(sc.name, 'Sans sous-catégorie') AS subcategory_name
FROM public.services s
LEFT JOIN public.sous_categories sc ON sc.id = s.sous_category_id
LEFT JOIN public.categories c ON c.id = sc.category_id
WHERE s.deleted_at IS NULL;

CREATE OR REPLACE VIEW ai_analytics.requests WITH (security_barrier = true) AS
SELECT sr.status::text AS status, sr.created_at,
       coalesce(c.name, 'Sans catégorie') AS category_name,
       coalesce(sc.name, 'Sans sous-catégorie') AS subcategory_name
FROM public.service_requests sr
JOIN public.services s ON s.id = sr.service_id
LEFT JOIN public.sous_categories sc ON sc.id = s.sous_category_id
LEFT JOIN public.categories c ON c.id = sc.category_id;

CREATE OR REPLACE VIEW ai_analytics.reports WITH (security_barrier = true) AS
SELECT status::text AS status, created_at,
       CASE WHEN review_id IS NOT NULL THEN 'review' ELSE 'service' END AS item_type
FROM public.reports;

CREATE OR REPLACE VIEW ai_analytics.categories WITH (security_barrier = true) AS
SELECT c.name AS category_name, c.status AS active,
       coalesce(counts.request_count, 0)::integer AS request_count,
       dense_rank() OVER (ORDER BY coalesce(counts.request_count, 0) DESC)::integer AS popularity_rank
FROM public.categories c
LEFT JOIN (
  SELECT sc.category_id, count(*)::integer AS request_count
  FROM public.service_requests sr
  JOIN public.services s ON s.id = sr.service_id
  JOIN public.sous_categories sc ON sc.id = s.sous_category_id
  GROUP BY sc.category_id
) counts ON counts.category_id = c.id
WHERE c.deleted_at IS NULL;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sney3i_ai_reader;
REVOKE ALL ON SCHEMA public FROM sney3i_ai_reader;
GRANT CONNECT ON DATABASE home_service TO sney3i_ai_reader;
REVOKE ALL ON ALL TABLES IN SCHEMA ai_analytics FROM sney3i_ai_reader;
GRANT SELECT ON ai_analytics.providers, ai_analytics.rated_providers, ai_analytics.services, ai_analytics.requests,
                ai_analytics.reports, ai_analytics.categories TO sney3i_ai_reader;
