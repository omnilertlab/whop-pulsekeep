-- 0003: store the member's goal-picker track choice on their progress row.
-- Before this, POST /goal saved only the goal text and the member's picked
-- preset was never sent to the server, so GET /api/experience fell back to a
-- hardcoded "coaching" default for every company with no active track.
ALTER TABLE member_progress ADD COLUMN preset TEXT;
