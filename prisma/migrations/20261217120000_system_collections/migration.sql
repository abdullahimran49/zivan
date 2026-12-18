-- The shop's own collections (New in, Bestsellers, and the occasion and recipient gift edits):
-- their pages and badges exist from the start, so a new database gets them empty and hand-picked
-- for staff to fill. Ones that already exist (the demo seed) are left as they are.
INSERT INTO "Collection" ("id", "name", "slug", "kind", "isFeatured", "sortOrder", "updatedAt") VALUES
  ('zvsysnewin00', 'New in', 'new-in', 'MANUAL', false, 0, CURRENT_TIMESTAMP),
  ('zvsysbestsellers', 'Bestsellers', 'bestsellers', 'MANUAL', false, 1, CURRENT_TIMESTAMP),
  ('zvsyseid0000', 'Eid', 'eid', 'MANUAL', false, 2, CURRENT_TIMESTAMP),
  ('zvsyswedding', 'Wedding', 'wedding', 'MANUAL', false, 3, CURRENT_TIMESTAMP),
  ('zvsysbirthday', 'Birthday', 'birthday', 'MANUAL', false, 4, CURRENT_TIMESTAMP),
  ('zvsysanniversary', 'Anniversary', 'anniversary', 'MANUAL', false, 5, CURRENT_TIMESTAMP),
  ('zvsysforher0', 'For her', 'for-her', 'MANUAL', false, 6, CURRENT_TIMESTAMP),
  ('zvsysforhim0', 'For him', 'for-him', 'MANUAL', false, 7, CURRENT_TIMESTAMP),
  ('zvsysformum0', 'For mum', 'for-mum', 'MANUAL', false, 8, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
