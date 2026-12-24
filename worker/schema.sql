-- Rotation shares: one row per listener type a visitor chose to share. No names, dates beyond the month, or IPs.
CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,              -- YYYY-MM it came in
  source TEXT NOT NULL,             -- spotify, lastfm or both
  home1 TEXT, home2 TEXT,           -- home genres, Rotation's own names
  style TEXT NOT NULL,              -- daily, binger, mixed
  time TEXT NOT NULL,               -- night owl, early bird, daytime, evening
  breadth TEXT NOT NULL,            -- explorer, balanced, loyal
  skips TEXT NOT NULL,              -- skipper, average, finisher
  artists INTEGER NOT NULL,         -- to the nearest 10
  minutes_per_day INTEGER NOT NULL, -- to the nearest 5
  skip_pct INTEGER NOT NULL,
  top_artist_pct INTEGER NOT NULL,
  top_10_pct INTEGER NOT NULL
);

-- handy queries for you:
-- SELECT style, time, COUNT(*) FROM shares GROUP BY 1, 2 ORDER BY 3 DESC;
-- SELECT AVG(skip_pct), AVG(top_artist_pct), AVG(minutes_per_day) FROM shares;
