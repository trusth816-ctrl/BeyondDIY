-- =============================================================================
-- Beyond DIY - Part 11, FIRST STEP (run this on its own, before schema-part-11.sql)
--
-- Adds a new kind of plan, "agency". PostgreSQL won't let one script add a new
-- choice like this and use it straight away, and the Supabase SQL Editor runs a
-- whole file in one go, so this line has to be run by itself first.
-- Safe to run more than once.
-- =============================================================================
alter type public.plan_audience add value if not exists 'agency';
