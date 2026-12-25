BEGIN;

-- Prerequisite: 20261124000200_academic_timetable_data_model.sql (adds rooms.category).
-- Seminar halls are rows in public.rooms with category = 'seminar_hall'. They reuse the existing
-- availability engine, reserve_booking, cancel_booking, check_in_booking and search_room_availability
-- paths; no separate booking RPC or reservation table is introduced and no room records are created.

ALTER TABLE public.rooms DROP CONSTRAINT IF EXISTS rooms_category_valid;
ALTER TABLE public.rooms
  ADD CONSTRAINT rooms_category_valid CHECK (
    category IS NULL OR category IN ('classroom', 'laboratory', 'seminar_hall')
  );

COMMIT;
