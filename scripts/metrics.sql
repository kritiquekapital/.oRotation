-- Rotation: turn raw plays into a stock market.
-- DuckDB SQL. scripts/build.py runs this after loading the raw JSON into a table called raw_plays.
-- Every threshold here is a starting guess: tune it and write down why.

-- 1. plays: real listens only (30 s or more), in Eastern time. Private fields (IP, username) are never selected.
CREATE OR REPLACE TABLE plays AS
SELECT
    (CAST(ts AS TIMESTAMPTZ) AT TIME ZONE 'America/New_York')      AS played_at,
    CAST(played_at AS DATE)                                         AS day,
    master_metadata_album_artist_name                               AS artist,
    master_metadata_track_name                                      AS track,
    ms_played / 60000.0                                             AS minutes
FROM raw_plays
WHERE master_metadata_album_artist_name IS NOT NULL
  AND ms_played >= 30000;

-- 1b. starts_day: every time a track started, including skips. A skip is Spotify's skipped flag,
--     or the track ending because you pressed next (reason_end = 'fwdbtn').
CREATE OR REPLACE TABLE starts_day AS
SELECT master_metadata_album_artist_name AS artist,
       CAST(CAST(ts AS TIMESTAMPTZ) AT TIME ZONE 'America/New_York' AS DATE) AS day,
       COUNT(*) AS starts,
       COUNT(*) FILTER (WHERE COALESCE(skipped, FALSE) OR reason_end = 'fwdbtn') AS skips
FROM raw_plays
WHERE master_metadata_album_artist_name IS NOT NULL
  AND source = 'spotify'   -- Last.fm scrobbles have no skips, so they'd make short interest look too low
GROUP BY 1, 2;

-- 2. artist_day: one row per artist per day from first listen to the last day of data, zeros included,
--    so a price can decay when you stop listening.
CREATE OR REPLACE TABLE artist_day AS
WITH bounds AS (
    SELECT artist, MIN(day) AS first_day, (SELECT MAX(day) FROM plays) AS last_day
    FROM plays GROUP BY artist
),
calendar AS (
    SELECT b.artist, CAST(g.d AS DATE) AS day
    FROM bounds b, generate_series(b.first_day, b.last_day, INTERVAL 1 DAY) AS g(d)
),
daily AS (
    SELECT artist, day, COUNT(*) AS volume, SUM(minutes) AS minutes
    FROM plays GROUP BY artist, day
)
SELECT c.artist, c.day,
       COALESCE(d.volume, 0)  AS volume,
       COALESCE(d.minutes, 0) AS minutes,
       COALESCE(s.starts, 0)  AS starts,
       COALESCE(s.skips, 0)   AS skips,
       ROW_NUMBER() OVER (PARTITION BY c.artist ORDER BY c.day) AS rn
FROM calendar c LEFT JOIN daily d USING (artist, day) LEFT JOIN starts_day s USING (artist, day);

-- 3. price: a blend of 30, 60 and 90-day exponential moving averages of daily minutes
--    (0.5 x EMA30 + 0.3 x EMA60 + 0.2 x EMA90; alpha = 2 / (n + 1)). Listening that comes in binges
--    with weeks off reads as rallies and slow drifts, not a spike and a crash every time.
--    heat: the 7-day EMA (alpha 0.25), the old price, kept as a fast line that shows each binge.
--    Every average starts from zero the day before your first play. Each depends on yesterday's
--    value, so it is a recursive query.
CREATE OR REPLACE TABLE prices AS
WITH RECURSIVE ema AS (
    SELECT artist, rn, day, volume, minutes, starts, skips,
           0.25 * minutes AS e7, minutes * 2 / 31.0 AS e30, minutes * 2 / 61.0 AS e60, minutes * 2 / 91.0 AS e90
    FROM artist_day WHERE rn = 1
    UNION ALL
    SELECT a.artist, a.rn, a.day, a.volume, a.minutes, a.starts, a.skips,
           0.25 * a.minutes + 0.75 * e.e7,
           a.minutes * 2 / 31.0 + e.e30 * 29 / 31.0,
           a.minutes * 2 / 61.0 + e.e60 * 59 / 61.0,
           a.minutes * 2 / 91.0 + e.e90 * 89 / 91.0
    FROM artist_day a JOIN ema e ON a.artist = e.artist AND a.rn = e.rn + 1
)
SELECT artist, rn, day, volume, minutes, starts, skips,
       0.5 * e30 + 0.3 * e60 + 0.2 * e90 AS price, e7 AS heat
FROM ema;

-- 4. The other metrics, all window functions over the price table.
CREATE OR REPLACE TABLE metrics AS
WITH economy AS (
    SELECT day, SUM(minutes) AS total_minutes FROM artist_day GROUP BY day
),
pm AS (   -- minutes over the last 7 days, for weekly volatility
    SELECT p.*, SUM(p.minutes) OVER (PARTITION BY p.artist ORDER BY p.day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS minutes_7
    FROM prices p
),
w AS (
    SELECT p.*,
        -- VWAP (30-day): price weighted by volume
        SUM(p.price * p.volume) OVER m30 / NULLIF(SUM(p.volume) OVER m30, 0)        AS vwap_30,
        SUM(p.price * p.volume) OVER m90 / NULLIF(SUM(p.volume) OVER m90, 0)        AS vwap_90,
        -- 30 and 90-day returns (left empty when the old price is under 0.1 min a day, so a first play
        -- doesn't show a 10,000% move)
        CASE WHEN LAG(p.price, 30) OVER byday >= 0.1
             THEN p.price / LAG(p.price, 30) OVER byday - 1 END                     AS return_30,
        CASE WHEN LAG(p.price, 90) OVER byday >= 0.1
             THEN p.price / LAG(p.price, 90) OVER byday - 1 END                     AS return_90,
        -- Volatility: how much your week-to-week listening swings over 90 days (coefficient of variation
        -- of 7-day minutes). Under 1 is a steady fan; 2 and up comes in binges.
        STDDEV_POP(p.minutes_7) OVER m90 / NULLIF(AVG(p.minutes_7) OVER m90, 0)      AS volatility_90,
        SUM(p.minutes) OVER m90                                                      AS minutes_90,
        -- Short interest: share of track starts you skipped over 30 days (needs 10+ starts to count)
        CASE WHEN SUM(p.starts) OVER m30 >= 10
             THEN SUM(p.skips) OVER m30 / SUM(p.starts) OVER m30 END                AS short_interest_30,
        SUM(p.volume)  OVER m90                                                      AS plays_90,
        SUM(e.total_minutes) OVER m90                                                AS economy_90
    FROM pm p JOIN economy e USING (day)
    WINDOW byday AS (PARTITION BY p.artist ORDER BY p.day),
           m30   AS (PARTITION BY p.artist ORDER BY p.day ROWS BETWEEN 29 PRECEDING AND CURRENT ROW),
           m90   AS (PARTITION BY p.artist ORDER BY p.day ROWS BETWEEN 89 PRECEDING AND CURRENT ROW)
),
weeks AS (
    -- distinct listening weeks in each 90-day window
    SELECT a.artist, a.day, COUNT(DISTINCT date_trunc('week', b.day)) AS weeks_90
    FROM artist_day a JOIN artist_day b
      ON a.artist = b.artist AND b.day BETWEEN a.day - 89 AND a.day AND b.volume > 0
    GROUP BY a.artist, a.day
)
SELECT w.artist, w.day, w.volume, w.minutes, w.price, w.heat, w.vwap_30, w.return_30, w.return_90, w.volatility_90,
       w.minutes_90 / NULLIF(w.economy_90, 0) AS market_share_90,
       w.minutes_90, w.plays_90, COALESCE(k.weeks_90, 0) AS weeks_90, w.short_interest_30,
       -- Fiery run: a real binge. Heat (the 7-day line) at least 3x the 90-day VWAP and at least
       -- 5 minutes a day, 5 days in a row.
       MIN(LEAST(w.heat / NULLIF(w.vwap_90, 0), CASE WHEN w.heat >= 5 THEN 99 ELSE 0 END))
           OVER (PARTITION BY w.artist ORDER BY w.day ROWS BETWEEN 4 PRECEDING AND CURRENT ROW) >= 3 AS fiery,
       -- Listing tiers scale with how much you listen: listed = at least 0.4% of your last 90 days
       -- of listening, spread over 3+ weeks. Delisted = no plays in 90 days. Everything else trades OTC.
       CASE
           WHEN w.plays_90 = 0 AND w.rn > 90 THEN 'delisted'
           WHEN w.minutes_90 >= 0.004 * w.economy_90 AND COALESCE(k.weeks_90, 0) >= 3 THEN 'listed'
           ELSE 'otc'
       END AS tier
FROM w LEFT JOIN weeks k USING (artist, day);

-- 5. Co-listening edges for the node view: two artists played back to back, under 30 minutes apart.
CREATE OR REPLACE TABLE edges AS
WITH seq AS (
    SELECT artist, played_at,
           LAG(artist)    OVER (ORDER BY played_at) AS prev_artist,
           LAG(played_at) OVER (ORDER BY played_at) AS prev_at
    FROM plays
)
SELECT LEAST(artist, prev_artist) AS a, GREATEST(artist, prev_artist) AS b, COUNT(*) AS weight
FROM seq
WHERE prev_artist IS NOT NULL AND artist <> prev_artist
  AND played_at - prev_at < INTERVAL 30 MINUTE
GROUP BY 1, 2;

-- 6. Genre indexes (ETFs) and a total-market index.
--    An index's "cap" is the sum of its members' prices. Its level is that cap rebased so 100 = its
--    average over every day with listening. (A first-30-days base blew up while prices warm up from zero.)
--    artist_info(artist, ticker, genre) comes from data/artists.csv (build.py loads it).
CREATE OR REPLACE TABLE index_day AS
WITH tagged AS (
    SELECT m.*, COALESCE(i.genre, 'Untagged') AS genre
    FROM metrics m LEFT JOIN artist_info i USING (artist)
),
caps AS (
    SELECT genre AS idx, day, SUM(price) AS cap, SUM(volume) AS volume, SUM(minutes) AS minutes,
           COUNT(*) FILTER (WHERE tier <> 'delisted') AS members
    FROM tagged GROUP BY genre, day
    UNION ALL
    SELECT 'Total market', day, SUM(price), SUM(volume), SUM(minutes),
           COUNT(*) FILTER (WHERE tier <> 'delisted')
    FROM tagged GROUP BY day
),
base AS (
    SELECT idx, AVG(cap) AS base_cap FROM caps WHERE cap > 0 GROUP BY idx
),
levels AS (
    SELECT c.*, 100 * c.cap / b.base_cap AS level
    FROM caps c JOIN base b USING (idx)
)
SELECT *,
    SUM(level * volume) OVER m30 / NULLIF(SUM(volume) OVER m30, 0) AS vwap_30,
    level / NULLIF(LAG(level, 30) OVER (PARTITION BY idx ORDER BY day), 0) - 1 AS return_30
FROM levels
WINDOW m30 AS (PARTITION BY idx ORDER BY day ROWS BETWEEN 29 PRECEDING AND CURRENT ROW);

-- 7. Each artist's weight in its genre index over the last 90 days.
CREATE OR REPLACE TABLE index_weights AS
WITH last AS (SELECT MAX(day) AS day FROM metrics)
SELECT m.artist, COALESCE(i.genre, 'Untagged') AS genre,
       m.minutes_90 / NULLIF(SUM(m.minutes_90) OVER (PARTITION BY COALESCE(i.genre, 'Untagged')), 0) AS weight
FROM metrics m JOIN last USING (day) LEFT JOIN artist_info i USING (artist);
