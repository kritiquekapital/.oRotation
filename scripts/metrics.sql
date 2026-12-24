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

-- 3. price: two parts that reward two kinds of fan, then two small adjustments.
--    Minutes (loading up on an artist): your listening pace as a 30-day figure, so 1 minute a day reads
--      as 30. The pace is 70% a blend of 30, 60 and 90-day exponential moving averages of daily minutes
--      (0.5 x EMA30 + 0.3 x EMA60 + 0.2 x EMA90; alpha = 2 / (n + 1)) and 30% the 365-day EMA, so an
--      artist you play all year keeps a floor between binges.
--    Days heard (showing up often): 120 x the share of recent days you played the artist (90-day EMA of
--      played-or-not), so it climbs while you keep coming back and fades when you stop.
--    Song depth: up to 20% off for one song on repeat, up to 20% on for 30+ different songs in the last
--      365 days (log scale, about even at 5 songs).
--    Skips: up to 20% on for never skipping, even at a 25% skip rate, up to 20% off at 50% and over
--      (last 90 days, once there are 10 starts).
--    heat: the same formula with the 7-day EMA (alpha 0.25) in place of the pace, a fast line that shows
--      each binge. pace: the raw 7-day EMA in minutes a day, used for fiery runs and "quiet lately".
--    Every average starts from zero the day before your first play. Each depends on yesterday's value,
--    so it is a recursive query.
CREATE OR REPLACE TABLE ema AS
WITH RECURSIVE ema AS (
    SELECT artist, rn, day, volume, minutes, starts, skips,
           0.25 * minutes AS e7, minutes * 2 / 31.0 AS e30, minutes * 2 / 61.0 AS e60, minutes * 2 / 91.0 AS e90,
           minutes * 2 / 366.0 AS e365, CASE WHEN volume > 0 THEN 2 / 91.0 ELSE 0 END AS h90
    FROM artist_day WHERE rn = 1
    UNION ALL
    SELECT a.artist, a.rn, a.day, a.volume, a.minutes, a.starts, a.skips,
           0.25 * a.minutes + 0.75 * e.e7,
           a.minutes * 2 / 31.0 + e.e30 * 29 / 31.0,
           a.minutes * 2 / 61.0 + e.e60 * 59 / 61.0,
           a.minutes * 2 / 91.0 + e.e90 * 89 / 91.0,
           a.minutes * 2 / 366.0 + e.e365 * 364 / 366.0,
           CASE WHEN a.volume > 0 THEN 2 / 91.0 ELSE 0 END + e.h90 * 89 / 91.0
    FROM artist_day a JOIN ema e ON a.artist = e.artist AND a.rn = e.rn + 1
)
SELECT * FROM ema;

CREATE OR REPLACE TABLE song_depth AS   -- different songs played in each artist's last 365 days
WITH sd AS (SELECT DISTINCT artist, track, day FROM plays WHERE track IS NOT NULL)
SELECT a.artist, a.day, COUNT(DISTINCT s.track) AS songs_365
FROM artist_day a JOIN sd s ON s.artist = a.artist AND s.day BETWEEN a.day - 364 AND a.day
GROUP BY 1, 2;

-- Sector mood: how much you're playing each genre lately (7-day EMA) against its usual (90-day EMA),
-- leaving the artist itself out. On a country day every country artist gets a lift; when a whole genre
-- goes unplayed, all of it slides, even the artists you didn't touch. Untagged artists have no sector.
CREATE OR REPLACE TABLE genre_series AS
WITH g AS (
    SELECT a.day, i.genre, SUM(a.minutes) AS minutes
    FROM artist_day a JOIN artist_info i USING (artist)
    WHERE COALESCE(i.genre, '') NOT IN ('', 'Untagged')
    GROUP BY 1, 2
),
cal AS (
    SELECT x.genre, CAST(d.d AS DATE) AS day
    FROM (SELECT DISTINCT genre FROM g) x,
         generate_series((SELECT MIN(day) FROM artist_day), (SELECT MAX(day) FROM artist_day), INTERVAL 1 DAY) AS d(d)
)
SELECT c.genre, c.day, COALESCE(g.minutes, 0) AS minutes, ROW_NUMBER() OVER (PARTITION BY c.genre ORDER BY c.day) AS rn
FROM cal c LEFT JOIN g USING (genre, day);

CREATE OR REPLACE TABLE genre_mood AS
WITH RECURSIVE r AS (
    SELECT genre, rn, day, 0.25 * minutes AS g7, minutes * 2 / 91.0 AS g90 FROM genre_series WHERE rn = 1
    UNION ALL
    SELECT s.genre, s.rn, s.day, 0.25 * s.minutes + 0.75 * r.g7, s.minutes * 2 / 91.0 + r.g90 * 89 / 91.0
    FROM genre_series s JOIN r ON s.genre = r.genre AND s.rn = r.rn + 1
)
SELECT genre, day, g7, g90 FROM r;

CREATE OR REPLACE TABLE prices AS
WITH win AS (
    SELECT e.*, COALESCE(d.songs_365, 0) AS songs_365,
           -- sector multiplier: 1 + 0.25 x (mood - 1), mood held between 0.5 and 2, so 0.875 to 1.25;
           -- left at 1 until the rest of the genre averages a minute a day
           CASE WHEN gm.g90 - e.e90 >= 1
                THEN 1 + 0.25 * (LEAST(2.0, GREATEST(0.5, (gm.g7 - e.e7) / (gm.g90 - e.e90))) - 1)
                ELSE 1 END AS sector,
           SUM(CASE WHEN e.volume > 0 THEN 1 ELSE 0 END) OVER y365 AS days_365,
           SUM(e.starts) OVER y90 AS starts_90, SUM(e.skips) OVER y90 AS skips_90
    FROM ema e LEFT JOIN song_depth d USING (artist, day)
         LEFT JOIN artist_info i ON i.artist = e.artist
         LEFT JOIN genre_mood gm ON gm.genre = i.genre AND gm.day = e.day
    WINDOW y365 AS (PARTITION BY e.artist ORDER BY e.day ROWS BETWEEN 364 PRECEDING AND CURRENT ROW),
           y90  AS (PARTITION BY e.artist ORDER BY e.day ROWS BETWEEN 89 PRECEDING AND CURRENT ROW)
),
adj AS (
    SELECT *,
           (0.8 + 0.4 * LEAST(1.0, LN(GREATEST(songs_365, 1)) / LN(30)))
         * (CASE WHEN starts_90 >= 10 THEN LEAST(1.2, GREATEST(0.8, 1.2 - 0.8 * skips_90 / starts_90)) ELSE 1.0 END)
         * sector AS k
    FROM win
)
SELECT artist, rn, day, volume, minutes, starts, skips, songs_365, days_365, sector,
       (30 * (0.7 * (0.5 * e30 + 0.3 * e60 + 0.2 * e90) + 0.3 * e365) + 120 * h90) * k AS price,
       (30 * e7 + 120 * h90) * k AS heat,
       30 * (0.7 * (0.5 * e30 + 0.3 * e60 + 0.2 * e90) + 0.3 * e365) AS minutes_part,
       e7 AS pace
FROM adj;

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
        -- 30 and 90-day returns (left empty when the old price is under 3, so a first play
        -- doesn't show a 10,000% move)
        CASE WHEN LAG(p.price, 30) OVER byday >= 3
             THEN p.price / LAG(p.price, 30) OVER byday - 1 END                     AS return_30,
        CASE WHEN LAG(p.price, 90) OVER byday >= 3
             THEN p.price / LAG(p.price, 90) OVER byday - 1 END                     AS return_90,
        -- Volatility: how much your week-to-week listening swings over 90 days (coefficient of variation
        -- of 7-day minutes). Under 1 is a steady fan; 2 and up comes in binges.
        STDDEV_POP(p.minutes_7) OVER m90 / NULLIF(AVG(p.minutes_7) OVER m90, 0)      AS volatility_90,
        SUM(p.minutes) OVER m90                                                      AS minutes_90,
        AVG(p.minutes) OVER m90                                                      AS avg_minutes_90,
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
SELECT w.artist, w.day, w.volume, w.minutes, w.price, w.heat, w.pace, w.minutes_part, w.songs_365, w.days_365, w.vwap_30, w.return_30, w.return_90, w.volatility_90,
       w.minutes_90 / NULLIF(w.economy_90, 0) AS market_share_90,
       w.minutes_90, w.plays_90, COALESCE(k.weeks_90, 0) AS weeks_90, w.short_interest_30,
       -- Fiery run: a real binge. Your 7-day pace at least 3x your 90-day average and at least
       -- 5 minutes a day, 5 days in a row.
       MIN(LEAST(w.pace / NULLIF(w.avg_minutes_90, 0), CASE WHEN w.pace >= 5 THEN 99 ELSE 0 END))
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
