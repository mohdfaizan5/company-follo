-- An expense has a human-readable description plus an optional reusable label
-- used for reporting (for example: Software, Travel, or Meals).
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS category TEXT;
CREATE INDEX IF NOT EXISTS expenses_company_category_idx
  ON expenses (company_id, category)
  WHERE category IS NOT NULL;
