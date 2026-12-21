"""Make Rotation's built-in sample market: docs/sample.json.gz, one small file the page loads by
itself when there's no data/market.json yet (and behind the "Try the sample market" button).

About 190 widely known artists from 21 genres and all 9 world regions (today's hits, all-time
greats, a hyperpop corner), each with a few of their best-known songs, plus real album release days from 2024-2026. The listening is made up:
nobody's real history, and nothing about you.

Run from the project folder:   python3 scripts/make_sample.py
Test the upload path too:      python3 scripts/make_sample.py --export
  (also writes data/raw/Streaming_History_Audio_SAMPLE.json, shaped like a Spotify export with
   fake IP and username fields, so you can try "Use my data" or a local build.py run. data/raw is
   in .gitignore, so it never gets committed.)

File format (kept tiny on purpose):
  artists:  [name, genre, country, [songs]]
  releases: [artist index, 'YYYY-MM-DD', title, type]
  plays:    flat list, three numbers per play:
            seconds since the previous play, artist index * 8 + song index, seconds played * 2 + skipped
  start:    unix seconds of the first play
"""
import gzip, json, math, random, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
random.seed(2026)

# genre -> [(artist, country, [songs])], biggest first within each genre
CATALOG = {
    "Pop": [
        ("Taylor Swift", "US", ["Cruel Summer", "Anti-Hero", "Blank Space"]),
        ("The Weeknd", "CA", ["Blinding Lights", "Starboy", "Save Your Tears"]),
        ("Ed Sheeran", "GB", ["Shape of You", "Perfect", "Thinking Out Loud"]),
        ("Billie Eilish", "US", ["BIRDS OF A FEATHER", "bad guy", "What Was I Made For?"]),
        ("Sabrina Carpenter", "US", ["Espresso", "Please Please Please", "Manchild"]),
        ("Ariana Grande", "US", ["7 rings", "thank u, next", "we can't be friends (wait for your love)"]),
        ("Dua Lipa", "GB", ["Levitating", "Don't Start Now", "Houdini"]),
        ("Bruno Mars", "US", ["Die With A Smile", "Just the Way You Are", "Locked Out of Heaven"]),
        ("Harry Styles", "GB", ["As It Was", "Watermelon Sugar", "Sign of the Times"]),
        ("Olivia Rodrigo", "US", ["drivers license", "good 4 u", "vampire"]),
        ("Lady Gaga", "US", ["Abracadabra", "Bad Romance", "Shallow"]),
        ("Justin Bieber", "CA", ["Peaches", "Love Yourself", "DAISIES"]),
        ("Chappell Roan", "US", ["Good Luck, Babe!", "Pink Pony Club", "HOT TO GO!"]),
        ("Charli xcx", "GB", ["360", "Apple", "Speed Drive"]),
        ("Benson Boone", "US", ["Beautiful Things", "Slow It Down", "Mystical Magical"]),
        ("Tate McRae", "CA", ["greedy", "Sports car", "you broke me first"]),
        ("Lorde", "NZ", ["Royals", "Green Light", "What Was That"]),
        ("Kylie Minogue", "AU", ["Padam Padam", "Can't Get You Out of My Head", "Spinning Around"]),
        ("Michael Jackson", "US", ["Billie Jean", "Beat It", "Thriller"]),
        ("Madonna", "US", ["Like a Prayer", "Vogue", "Hung Up"]),
        ("Whitney Houston", "US", ["I Wanna Dance with Somebody (Who Loves Me)", "I Will Always Love You", "How Will I Know"]),
        ("ABBA", "SE", ["Dancing Queen", "Mamma Mia", "The Winner Takes It All"]),
        ("Rihanna", "BB", ["Umbrella", "Diamonds", "Work"]),
        ("Britney Spears", "US", ["...Baby One More Time", "Toxic", "Oops!...I Did It Again"]),
        ("Elton John", "GB", ["Rocket Man (I Think It's Going to Be a Long, Long Time)", "Tiny Dancer", "Your Song"]),
        ("Katy Perry", "US", ["Firework", "Roar", "Teenage Dream"]),
    ],
    "Hip-hop": [
        ("Drake", "CA", ["God's Plan", "One Dance", "Hotline Bling"]),
        ("Kendrick Lamar", "US", ["Not Like Us", "HUMBLE.", "luther"]),
        ("Travis Scott", "US", ["SICKO MODE", "goosebumps", "FE!N"]),
        ("Eminem", "US", ["Lose Yourself", "Without Me", "Mockingbird"]),
        ("Post Malone", "US", ["Circles", "Sunflower", "I Had Some Help"]),
        ("Tyler, The Creator", "US", ["EARFQUAKE", "See You Again", "Sticky"]),
        ("J. Cole", "US", ["No Role Modelz", "MIDDLE CHILD", "Wet Dreamz"]),
        ("Doechii", "US", ["Anxiety", "DENIAL IS A RIVER", "Nissan Altima"]),
        ("2Pac", "US", ["California Love", "Changes", "Hit 'Em Up"]),
        ("The Notorious B.I.G.", "US", ["Juicy", "Big Poppa", "Hypnotize"]),
        ("Nicki Minaj", "TT", ["Super Bass", "Starships", "Anaconda"]),
        ("Missy Elliott", "US", ["Get Ur Freak On", "Work It", "Lose Control"]),
    ],
    "Latin": [
        ("Bad Bunny", "PR", ["DtMF", "Tití Me Preguntó", "BAILE INoLVIDABLE"]),
        ("Karol G", "CO", ["TQG", "PROVENZA", "Si Antes Te Hubiera Conocido"]),
        ("Peso Pluma", "MX", ["Ella Baila Sola", "LADY GAGA", "PRC"]),
        ("Shakira", "CO", ["Hips Don't Lie", "Waka Waka (This Time for Africa)", "Shakira: Bzrp Music Sessions, Vol. 53"]),
        ("Feid", "CO", ["Classy 101", "LUNA", "Normal"]),
        ("J Balvin", "CO", ["Mi Gente", "Ginza", "In Da Getto"]),
        ("ROSALÍA", "ES", ["DESPECHÁ", "MALAMENTE", "Berghain"]),
        ("Daddy Yankee", "PR", ["Gasolina", "Con Calma", "Dura"]),
        ("Selena", "US", ["Como La Flor", "Bidi Bidi Bom Bom", "Amor Prohibido"]),
        ("Rauw Alejandro", "PR", ["Todo de Ti", "Desesperados", "Touching The Sky"]),
    ],
    "R&B": [
        ("SZA", "US", ["Kill Bill", "Snooze", "Saturn"]),
        ("Beyoncé", "US", ["TEXAS HOLD 'EM", "CUFF IT", "Halo"]),
        ("Frank Ocean", "US", ["Pink + White", "Nights", "Thinkin Bout You"]),
        ("Chris Brown", "US", ["Under the Influence", "With You", "Residuals"]),
        ("Steve Lacy", "US", ["Bad Habit", "Dark Red", "Infrunami"]),
        ("Stevie Wonder", "US", ["Superstition", "Isn't She Lovely", "Sir Duke"]),
        ("Marvin Gaye", "US", ["What's Going On", "Let's Get It On", "Sexual Healing"]),
        ("Aretha Franklin", "US", ["Respect", "(You Make Me Feel Like) A Natural Woman", "Think"]),
        ("Usher", "US", ["Yeah!", "Burn", "OMG"]),
        ("Alicia Keys", "US", ["Fallin'", "No One", "If I Ain't Got You"]),
    ],
    "K-pop": [
        ("BTS", "KR", ["Dynamite", "Butter", "Spring Day"]),
        ("BLACKPINK", "KR", ["How You Like That", "Pink Venom", "JUMP"]),
        ("ROSÉ", "KR", ["APT.", "toxic till the end", "On The Ground"]),
        ("Stray Kids", "KR", ["S-Class", "God's Menu", "MANIAC"]),
        ("NewJeans", "KR", ["Super Shy", "Ditto", "Hype Boy"]),
        ("TWICE", "KR", ["TT", "Strategy", "What is Love?"]),
        ("SEVENTEEN", "KR", ["Super", "God of Music", "HOT"]),
        ("aespa", "KR", ["Supernova", "Whiplash", "Next Level"]),
        ("IVE", "KR", ["I AM", "LOVE DIVE", "After LIKE"]),
        ("Jung Kook", "KR", ["Seven", "Standing Next to You", "3D"]),
    ],
    "Rock": [
        ("Coldplay", "GB", ["Yellow", "Viva La Vida", "The Scientist"]),
        ("Queen", "GB", ["Bohemian Rhapsody", "Don't Stop Me Now", "Another One Bites The Dust"]),
        ("Imagine Dragons", "US", ["Believer", "Demons", "Radioactive"]),
        ("Linkin Park", "US", ["In the End", "Numb", "The Emptiness Machine"]),
        ("The Beatles", "GB", ["Here Comes The Sun", "Let It Be", "Hey Jude"]),
        ("Red Hot Chili Peppers", "US", ["Californication", "Under the Bridge", "Scar Tissue"]),
        ("Metallica", "US", ["Enter Sandman", "Master of Puppets", "Nothing Else Matters"]),
        ("AC/DC", "AU", ["Highway to Hell", "Back In Black", "Thunderstruck"]),
        ("Måneskin", "IT", ["Beggin'", "I WANNA BE YOUR SLAVE", "ZITTI E BUONI"]),
        ("Rammstein", "DE", ["Du hast", "Sonne", "Deutschland"]),
        ("Nirvana", "US", ["Smells Like Teen Spirit", "Come As You Are", "Heart-Shaped Box"]),
        ("Led Zeppelin", "GB", ["Stairway to Heaven", "Whole Lotta Love", "Immigrant Song"]),
        ("Pink Floyd", "GB", ["Wish You Were Here", "Comfortably Numb", "Money"]),
        ("The Rolling Stones", "GB", ["Paint It, Black", "(I Can't Get No) Satisfaction", "Gimme Shelter"]),
        ("David Bowie", "GB", ["Heroes", "Space Oddity", "Starman"]),
        ("Fleetwood Mac", "US", ["Dreams", "Landslide", "Go Your Own Way"]),
        ("Elvis Presley", "US", ["Can't Help Falling in Love", "Jailhouse Rock", "Suspicious Minds"]),
    ],
    "Indie": [
        ("Arctic Monkeys", "GB", ["Do I Wanna Know?", "505", "I Wanna Be Yours"]),
        ("Lana Del Rey", "US", ["Summertime Sadness", "Young And Beautiful", "Video Games"]),
        ("Tame Impala", "AU", ["The Less I Know The Better", "Let It Happen", "Dracula"]),
        ("The Neighbourhood", "US", ["Sweater Weather", "Daddy Issues", "Softcore"]),
        ("Hozier", "IE", ["Take Me to Church", "Too Sweet", "Work Song"]),
        ("Radiohead", "GB", ["Creep", "No Surprises", "Let Down"]),
        ("Gracie Abrams", "US", ["That's So True", "I Love You, I'm Sorry", "Close To You"]),
        ("Djo", "US", ["End of Beginning", "Chateau (Feel Alright)", "Basic Being Basic"]),
        ("Mitski", "US", ["My Love Mine All Mine", "Washing Machine Heart", "Nobody"]),
        ("Gorillaz", "GB", ["Feel Good Inc.", "Clint Eastwood", "On Melancholy Hill"]),
    ],
    "Country": [
        ("Morgan Wallen", "US", ["Last Night", "Whiskey Glasses", "I'm The Problem"]),
        ("Zach Bryan", "US", ["Something in the Orange", "I Remember Everything", "Pink Skies"]),
        ("Luke Combs", "US", ["Fast Car", "Beautiful Crazy", "When It Rains It Pours"]),
        ("Shaboozey", "US", ["A Bar Song (Tipsy)", "Good News", "Highway"]),
        ("Chris Stapleton", "US", ["Tennessee Whiskey", "White Horse", "Starting Over"]),
        ("Keith Urban", "AU", ["Somebody Like You", "Blue Ain't Your Color", "Wasted Time"]),
        ("Johnny Cash", "US", ["Ring of Fire", "Hurt", "Folsom Prison Blues"]),
        ("Dolly Parton", "US", ["Jolene", "9 to 5", "I Will Always Love You"]),
    ],
    "Afrobeats": [
        ("Burna Boy", "NG", ["Last Last", "Ye", "City Boys"]),
        ("Rema", "NG", ["Calm Down", "Charm", "DND"]),
        ("Wizkid", "NG", ["Essence", "Ojuelegba", "Come Closer"]),
        ("Tyla", "ZA", ["Water", "Truth or Dare", "PUSH 2 START"]),
        ("Tems", "NG", ["Free Mind", "Love Me JeJe", "Me & U"]),
        ("Asake", "NG", ["Lonely At The Top", "Terminator", "Sungba"]),
        ("Ayra Starr", "NG", ["Rush", "Commas", "Sability"]),
        ("Davido", "NG", ["FALL", "UNAVAILABLE", "With You"]),
        ("Fela Kuti", "NG", ["Water No Get Enemy", "Zombie", "Lady"]),
    ],
    "Electronic": [
        ("Calvin Harris", "GB", ["Summer", "One Kiss", "This Is What You Came For"]),
        ("David Guetta", "FR", ["Titanium", "I'm Good (Blue)", "Without You"]),
        ("Avicii", "SE", ["Wake Me Up", "Levels", "The Nights"]),
        ("Daft Punk", "FR", ["Get Lucky", "One More Time", "Instant Crush"]),
        ("Fred again..", "GB", ["Delilah (pull me out of this)", "adore u", "leavemealone"]),
        ("Martin Garrix", "NL", ["Animals", "In the Name of Love", "Scared to Be Lonely"]),
        ("Skrillex", "US", ["Bangarang", "Scary Monsters and Nice Sprites", "Rumble"]),
        ("deadmau5", "CA", ["Strobe", "Ghosts 'n' Stuff", "I Remember"]),
        ("Kraftwerk", "DE", ["The Model", "Computer Love", "Autobahn"]),
    ],
    "South Asian": [
        ("Arijit Singh", "IN", ["Tum Hi Ho", "Kesariya", "Apna Bana Le"]),
        ("Diljit Dosanjh", "IN", ["Lover", "G.O.A.T.", "Born To Shine"]),
        ("A.R. Rahman", "IN", ["Jai Ho", "Kun Faya Kun", "Dil Se Re"]),
        ("Anirudh Ravichander", "IN", ["Why This Kolaveri Di", "Arabic Kuthu", "Hukum"]),
        ("Shreya Ghoshal", "IN", ["Teri Ore", "Ghoomar", "Manwa Laage"]),
        ("AP Dhillon", "IN", ["Excuses", "Brown Munde", "With You"]),
        ("Atif Aslam", "PK", ["Tera Hone Laga Hoon", "Jeene Laga Hoon", "Pehli Nazar Mein"]),
    ],
    "J-pop": [
        ("YOASOBI", "JP", ["Idol", "Yoru ni Kakeru", "Kaibutsu"]),
        ("Mrs. GREEN APPLE", "JP", ["Lilac", "Que Sera Sera", "Ao to Natsu"]),
        ("Kenshi Yonezu", "JP", ["KICK BACK", "Lemon", "Sayonara, Mata Itsuka!"]),
        ("Fujii Kaze", "JP", ["Shinunoga E-Wa", "Matsuri", "Michi Teyu Ku (Overflowing)"]),
        ("Ado", "JP", ["Usseewa", "Show", "New Genesis"]),
        ("King Gnu", "JP", ["Hakujitsu", "SPECIALZ", "Ichizu"]),
        ("Hikaru Utada", "JP", ["First Love", "Automatic", "One Last Kiss"]),
    ],
    "UK rap": [
        ("Central Cee", "GB", ["Sprinter", "Doja", "Band4Band"]),
        ("Dave", "GB", ["Starlight", "Location", "Clash"]),
        ("Stormzy", "GB", ["Shut Up", "Vossi Bop", "Big For Your Boots"]),
        ("Skepta", "GB", ["Shutdown", "That's Not Me", "Man"]),
        ("Little Simz", "GB", ["Venom", "Gorilla", "Introvert"]),
    ],
    "French": [
        ("Aya Nakamura", "FR", ["Djadja", "Pookie", "Copines"]),
        ("Stromae", "BE", ["Alors on danse", "Papaoutai", "Santé"]),
        ("Ninho", "FR", ["Jefe", "Lettre à une femme", "Goutte d'eau"]),
        ("PNL", "FR", ["Au DD", "Onizuka", "Deux frères"]),
        ("Angèle", "BE", ["Balance ton quoi", "Tout oublier", "Bruxelles je t'aime"]),
    ],
    "Brazilian": [
        ("Anitta", "BR", ["Envolver", "Show das Poderosas", "Funk Rave"]),
        ("Henrique & Juliano", "BR", ["Até Você Voltar", "Liberdade Provisória", "Arranhão"]),
        ("Marília Mendonça", "BR", ["Infiel", "Supera", "Todo Mundo Vai Sofrer"]),
        ("Matuê", "BR", ["Quer Voar", "Kenny G", "Anos Luz"]),
        ("Jorge Ben Jor", "BR", ["Mas Que Nada", "País Tropical", "Taj Mahal"]),
        ("Caetano Veloso", "BR", ["Sozinho", "Leãozinho", "Você É Linda"]),
    ],
    "Arabic & Turkish": [
        ("Amr Diab", "EG", ["Tamally Maak", "Nour El Ein", "Wayah"]),
        ("Wegz", "EG", ["El Bakht", "Dorak Gai", "Bayza"]),
        ("Tarkan", "TR", ["Şımarık", "Dudu", "Kuzu Kuzu"]),
        ("Fairuz", "LB", ["Kifak Inta", "Li Beirut", "Nassam Alayna El Hawa"]),
        ("Umm Kulthum", "EG", ["Enta Omri", "Alf Leila wa Leila", "Al Atlal"]),
        ("Nancy Ajram", "LB", ["Akhasmak Ah", "Ah W Noss", "Ya Tabtab Wa Dalla"]),
    ],
    "Mandopop": [
        ("Jay Chou", "TW", ["青花瓷", "稻香", "告白氣球"]),
        ("G.E.M.", "HK", ["泡沫", "光年之外", "句號"]),
        ("JJ Lin", "SG", ["江南", "修煉愛情", "不為誰而作的歌"]),
    ],
    "Reggae": [
        ("Bob Marley & The Wailers", "JM", ["Three Little Birds", "Is This Love", "Could You Be Loved"]),
        ("Sean Paul", "JM", ["Temperature", "Get Busy", "No Lie"]),
        ("Chronixx", "JM", ["Here Comes Trouble", "Skankin' Sweet", "Smile Jamaica"]),
    ],
    "Jazz & classical": [
        ("Laufey", "IS", ["From The Start", "Valentine", "Bewitched"]),
        ("Ludovico Einaudi", "IT", ["Experience", "Nuvole Bianche", "Una Mattina"]),
        ("Hans Zimmer", "DE", ["Time", "Cornfield Chase", "No Time for Caution"]),
        ("Nina Simone", "US", ["Feeling Good", "Sinnerman", "I Put a Spell on You"]),
        ("Miles Davis", "US", ["So What", "Blue in Green", "Freddie Freeloader"]),
        ("Frank Sinatra", "US", ["Fly Me To The Moon", "My Way", "That's Life"]),
        ("Louis Armstrong", "US", ["What a Wonderful World", "La Vie En Rose", "Dream a Little Dream of Me"]),
        ("Ella Fitzgerald", "US", ["Summertime", "Cheek to Cheek", "Misty"]),
    ],
    "Hyperpop": [
        ("100 gecs", "US", ["money machine", "stupid horse", "Hollywood Baby"]),
        ("SOPHIE", "GB", ["It's Okay to Cry", "Immaterial", "Faceshopping"]),
        ("underscores", "US", ["Locals (Girls like us)", "Spoiled little brat", "Your favorite sidekick"]),
        ("Frost Children", "US", ["FLATLINE", "Hi Score"]),
        ("Bladee", "SE", ["Be Nice 2 Me", "Obedient"]),
        ("A. G. Cook", "GB", ["Beautiful", "Oh Yeah", "Silver Thread Golden Needle"]),
        ("glaive", "US", ["astrid", "1984"]),
        ("Dorian Electra", "US", ["Flamboyant", "Career Boy", "Edgelord"]),
        ("ericdoa", "US", ["sad4whattt", "fool4love"]),
        ("Kero Kero Bonito", "GB", ["Flamingo", "Trampoline"]),
        ("Hannah Diamond", "GB", ["Hi", "Every Night"]),
    ],
    "Russian": [
        ("CREAM SODA", "RU", ["Никаких больше вечеринок", "Плачу на техно"]),
        ("Kino", "RU", ["Группа крови", "Звезда по имени Солнце", "Кукушка"]),
        ("t.A.T.u.", "RU", ["All the Things She Said", "Нас не догонят", "Not Gonna Get Us"]),
        ("Little Big", "RU", ["Skibidi", "Uno", "I'm OK"]),
        ("Zemfira", "RU", ["Хочешь?", "Искала", "Прогулка"]),
    ],
}

# real album and mixtape release days inside the sample's window
RELEASES = [
    ("Ariana Grande", "2024-03-08", "eternal sunshine", "Album"),
    ("Beyoncé", "2024-03-29", "COWBOY CARTER", "Album"),
    ("Taylor Swift", "2024-04-19", "THE TORTURED POETS DEPARTMENT", "Album"),
    ("Dua Lipa", "2024-05-03", "Radical Optimism", "Album"),
    ("Billie Eilish", "2024-05-17", "HIT ME HARD AND SOFT", "Album"),
    ("Ayra Starr", "2024-05-31", "The Year I Turned 21", "Album"),
    ("Shaboozey", "2024-05-31", "Where I've Been, Isn't Where I'm Going", "Album"),
    ("Charli xcx", "2024-06-07", "BRAT", "Album"),
    ("Tems", "2024-06-07", "Born in the Wild", "Album"),
    ("Gracie Abrams", "2024-06-21", "The Secret of Us", "Album"),
    ("Zach Bryan", "2024-07-04", "The Great American Bar Scene", "Album"),
    ("Post Malone", "2024-08-16", "F-1 Trillion", "Album"),
    ("Kenshi Yonezu", "2024-08-21", "LOST CORNER", "Album"),
    ("Sabrina Carpenter", "2024-08-23", "Short n' Sweet", "Album"),
    ("Doechii", "2024-08-30", "Alligator Bites Never Heal", "Mixtape"),
    ("Coldplay", "2024-10-04", "Moon Music", "Album"),
    ("Tyler, The Creator", "2024-10-28", "CHROMAKOPIA", "Album"),
    ("Linkin Park", "2024-11-15", "From Zero", "Album"),
    ("Kendrick Lamar", "2024-11-22", "GNX", "Album"),
    ("Wizkid", "2024-11-22", "Morayo", "Album"),
    ("ROSÉ", "2024-12-06", "rosie", "Album"),
    ("Bad Bunny", "2025-01-05", "DeBÍ TiRAR MáS FOToS", "Album"),
    ("Central Cee", "2025-01-24", "CAN'T RUSH GREATNESS", "Album"),
    ("The Weeknd", "2025-01-31", "Hurry Up Tomorrow", "Album"),
    ("Drake", "2025-02-14", "$ome $exy $ongs 4 U", "Album"),
    ("Lady Gaga", "2025-03-07", "MAYHEM", "Album"),
    ("Little Simz", "2025-05-09", "Lotus", "Album"),
    ("Morgan Wallen", "2025-05-16", "I'm The Problem", "Album"),
    ("Karol G", "2025-06-20", "Tropicoqueta", "Album"),
    ("Lorde", "2025-06-27", "Virgin", "Album"),
    ("Justin Bieber", "2025-07-11", "SWAG", "Album"),
    ("Tyler, The Creator", "2025-07-21", "DON'T TAP THE GLASS", "Album"),
    ("Stray Kids", "2025-08-22", "KARMA", "Album"),
    ("Sabrina Carpenter", "2025-08-29", "Man's Best Friend", "Album"),
    ("Ed Sheeran", "2025-09-12", "Play", "Album"),
    ("Taylor Swift", "2025-10-03", "The Life of a Showgirl", "Album"),
    ("Tame Impala", "2025-10-17", "Deadbeat", "Album"),
    ("ROSALÍA", "2025-11-07", "LUX", "Album"),
]

# how much a general listener plays each genre (rough shares of streaming, not anyone's taste)
GENRE_WEIGHT = {"Pop": 3.0, "Hip-hop": 2.4, "Latin": 2.1, "R&B": 1.5, "K-pop": 1.5, "Rock": 1.6, "Indie": 1.4,
                "Country": 1.4, "Afrobeats": 1.2, "Electronic": 1.2, "South Asian": 1.2, "J-pop": 1.0, "UK rap": 0.9,
                "French": 0.8, "Brazilian": 0.9, "Arabic & Turkish": 0.6, "Mandopop": 0.6, "Reggae": 0.6,
                "Jazz & classical": 0.7, "Hyperpop": 0.8, "Russian": 0.6}

# tickers picked by hand for every sample artist (a listener's own data gets ones made from names)
TICKERS = {
    "100 gecs": "GECS",
    "2Pac": "2PAC",
    "A. G. Cook": "AGC",
    "A.R. Rahman": "ARR",
    "ABBA": "ABBA",
    "AC/DC": "ACDC",
    "Ado": "ADO",
    "aespa": "AESP",
    "Alicia Keys": "KEYS",
    "Amr Diab": "DIAB",
    "Angèle": "ANGL",
    "Anirudh Ravichander": "ANI",
    "Anitta": "ANIT",
    "AP Dhillon": "APD",
    "Arctic Monkeys": "ARCT",
    "Aretha Franklin": "ARTH",
    "Ariana Grande": "ARI",
    "Arijit Singh": "ARJT",
    "Asake": "ASKE",
    "Atif Aslam": "ATIF",
    "Avicii": "AVCI",
    "Aya Nakamura": "AYA",
    "Ayra Starr": "AYRA",
    "Bad Bunny": "BUNY",
    "Benson Boone": "BOON",
    "Beyoncé": "BEY",
    "Billie Eilish": "EILI",
    "BLACKPINK": "BPNK",
    "Bladee": "BLDE",
    "Bob Marley & The Wailers": "MRLY",
    "Britney Spears": "BRIT",
    "Bruno Mars": "MARS",
    "BTS": "BTS",
    "Burna Boy": "BRNA",
    "Caetano Veloso": "CAET",
    "Calvin Harris": "CALV",
    "Central Cee": "CEE",
    "Chappell Roan": "ROAN",
    "Charli xcx": "XCX",
    "Chris Brown": "BRWN",
    "Chris Stapleton": "STPL",
    "Chronixx": "CRNX",
    "Coldplay": "COLD",
    "CREAM SODA": "SODA",
    "Daddy Yankee": "YANK",
    "Daft Punk": "DAFT",
    "Dave": "DAVE",
    "David Bowie": "BOWI",
    "David Guetta": "GTTA",
    "Davido": "DVDO",
    "deadmau5": "MAU5",
    "Diljit Dosanjh": "DILJ",
    "Djo": "DJO",
    "Doechii": "DOE",
    "Dolly Parton": "DOLL",
    "Dorian Electra": "DRNE",
    "Drake": "OVO",
    "Dua Lipa": "DUA",
    "Ed Sheeran": "ED",
    "Ella Fitzgerald": "ELLA",
    "Elton John": "ELTN",
    "Elvis Presley": "ELVS",
    "Eminem": "EMNM",
    "ericdoa": "DOA",
    "Fairuz": "FRZ",
    "Feid": "FEID",
    "Fela Kuti": "FELA",
    "Fleetwood Mac": "FMAC",
    "Frank Ocean": "OCEN",
    "Frank Sinatra": "SNTR",
    "Fred again..": "FRED",
    "Frost Children": "FRST",
    "Fujii Kaze": "KAZE",
    "G.E.M.": "GEM",
    "glaive": "GLVE",
    "Gorillaz": "GRLZ",
    "Gracie Abrams": "GRCE",
    "Hannah Diamond": "DMND",
    "Hans Zimmer": "ZMMR",
    "Harry Styles": "HRRY",
    "Henrique & Juliano": "HNJ",
    "Hikaru Utada": "UTDA",
    "Hozier": "HOZ",
    "Imagine Dragons": "DRGN",
    "IVE": "IVE",
    "J Balvin": "BLVN",
    "J. Cole": "COLE",
    "Jay Chou": "CHOU",
    "JJ Lin": "JJ",
    "Johnny Cash": "CASH",
    "Jorge Ben Jor": "JBEN",
    "Jung Kook": "JK",
    "Justin Bieber": "BIEB",
    "Karol G": "KRLG",
    "Katy Perry": "KATY",
    "Keith Urban": "URBN",
    "Kendrick Lamar": "KDOT",
    "Kenshi Yonezu": "YNZU",
    "Kero Kero Bonito": "KKB",
    "King Gnu": "GNU",
    "Kino": "KINO",
    "Kraftwerk": "KRFT",
    "Kylie Minogue": "KYLI",
    "Lady Gaga": "GAGA",
    "Lana Del Rey": "LANA",
    "Laufey": "LAUF",
    "Led Zeppelin": "LZEP",
    "Linkin Park": "LNKN",
    "Little Big": "LBIG",
    "Little Simz": "SIMZ",
    "Lorde": "LRDE",
    "Louis Armstrong": "STCH",
    "Ludovico Einaudi": "EINA",
    "Luke Combs": "CMBS",
    "Madonna": "MDNA",
    "Martin Garrix": "GRRX",
    "Marvin Gaye": "MRVN",
    "Marília Mendonça": "MRLA",
    "Matuê": "MATU",
    "Metallica": "MTLC",
    "Michael Jackson": "MJ",
    "Miles Davis": "MLES",
    "Missy Elliott": "MSSY",
    "Mitski": "MTSK",
    "Morgan Wallen": "WALN",
    "Mrs. GREEN APPLE": "MGA",
    "Måneskin": "MNSK",
    "Nancy Ajram": "AJRM",
    "NewJeans": "NWJN",
    "Nicki Minaj": "MNAJ",
    "Nina Simone": "NINA",
    "Ninho": "NINH",
    "Nirvana": "NIRV",
    "Olivia Rodrigo": "OLIV",
    "Peso Pluma": "PESO",
    "Pink Floyd": "FLYD",
    "PNL": "PNL",
    "Post Malone": "POST",
    "Queen": "QUEN",
    "Radiohead": "RHD",
    "Rammstein": "RMMS",
    "Rauw Alejandro": "RAUW",
    "Red Hot Chili Peppers": "RHCP",
    "Rema": "REMA",
    "Rihanna": "RIRI",
    "ROSALÍA": "RSLA",
    "ROSÉ": "ROSE",
    "Sabrina Carpenter": "SBRN",
    "Sean Paul": "SEAN",
    "Selena": "SLNA",
    "SEVENTEEN": "SVT",
    "Shaboozey": "SHBZ",
    "Shakira": "SHAK",
    "Shreya Ghoshal": "SHRY",
    "Skepta": "SKEP",
    "Skrillex": "SKRX",
    "SOPHIE": "SPHI",
    "Steve Lacy": "LACY",
    "Stevie Wonder": "WNDR",
    "Stormzy": "STMZ",
    "Stray Kids": "SKZ",
    "Stromae": "STRO",
    "SZA": "SZA",
    "t.A.T.u.": "TATU",
    "Tame Impala": "TAME",
    "Tarkan": "TRKN",
    "Tate McRae": "TATE",
    "Taylor Swift": "SWFT",
    "Tems": "TEMS",
    "The Beatles": "BTLS",
    "The Neighbourhood": "NBHD",
    "The Notorious B.I.G.": "BIGG",
    "The Rolling Stones": "STNS",
    "The Weeknd": "XO",
    "Travis Scott": "TRVS",
    "TWICE": "TWCE",
    "Tyla": "TYLA",
    "Tyler, The Creator": "TYLR",
    "Umm Kulthum": "KLTM",
    "underscores": "UNDR",
    "Usher": "USHR",
    "Wegz": "WEGZ",
    "Whitney Houston": "WTNY",
    "Wizkid": "WIZK",
    "YOASOBI": "YOAS",
    "Zach Bryan": "BRYN",
    "Zemfira": "ZMFR",
}

START, END = datetime(2024, 1, 1), datetime(2026, 12, 15)
DAYS = (END - START).days

ARTISTS = [(name, genre, cc, songs) for genre, rows in CATALOG.items() for name, cc, songs in rows]
INDEX = {a[0]: i for i, a in enumerate(ARTISTS)}
assert len(INDEX) == len(ARTISTS), "an artist is listed twice"
assert all(len(a[3]) <= 8 for a in ARTISTS), "at most 8 songs per artist"
for name, *_ in RELEASES:
    assert name in INDEX, f"release for unknown artist {name}"

base = {}
for genre, rows in CATALOG.items():
    for rank, (name, *_) in enumerate(rows):
        base[name] = GENRE_WEIGHT[genre] * 0.95 / (rank + 1) ** 0.7

rel_days = {}
for name, day, *_ in RELEASES:
    rel_days.setdefault(name, []).append((datetime.strptime(day, "%Y-%m-%d") - START).days)

def story(name):
    """Each artist gets a shape on top of its base level, plus a bump after each real release."""
    b = base[name]
    kind = random.choice(["steady"] * 4 + ["spike", "riser", "fade", "season"] + (["new", "gone"] if name not in rel_days else []))
    a, w, wave = random.randint(60, DAYS - 60), random.randint(20, 60), random.randint(30, 120)
    if kind == "steady": shape = lambda d: b * (1 + 0.4 * math.sin(d / wave))
    elif kind == "spike": shape = lambda d: b * 0.7 + (0 if d < a else b * 3 * math.exp(-(d - a) / w))
    elif kind == "riser": shape = lambda d: b * min(1.5, max(0.05, (d - a + 200) / 300))
    elif kind == "fade":  shape = lambda d: b * max(0.05, 1.4 - d / max(a, 200))
    elif kind == "new":   shape = lambda d: 0 if d < a else b * 1.2
    elif kind == "gone":  shape = lambda d: b if d < a else 0
    else:                 shape = lambda d: b * (0.3 + max(0, math.cos(2 * math.pi * (d - a) / 365)) ** 4 * 2)
    rels = rel_days.get(name, [])
    return lambda d: shape(d) + sum(b * 2.5 * math.exp(-(d - r) / 25) for r in rels if d >= r)

STORIES = {name: story(name) for name, *_ in ARTISTS}
SKIP = {name: random.uniform(0.06, 0.3) for name, *_ in ARTISTS}
LENGTH = {name: random.randint(150, 260) for name, *_ in ARTISTS}   # typical song length, seconds
GENRE = {name: g for name, g, *_ in ARTISTS}

def poisson(lam):
    if lam <= 0: return 0
    L, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= random.random()
        if p <= L: return k
        k += 1

plays = []   # (unix seconds, artist index, song index, seconds played, skipped)
for d in range(DAYS + 1):
    day = START + timedelta(days=d)
    queue = [n for n, s in STORIES.items() for _ in range(poisson(s(d)))]
    if not queue: continue
    mood = {g: random.random() for g in GENRE_WEIGHT}
    queue.sort(key=lambda n: mood[GENRE[n]] + random.random() * 0.4)   # plays of one genre cluster into sessions
    t = day.replace(hour=random.choice([7, 8, 12, 17, 18, 21]), minute=random.randint(0, 59), tzinfo=timezone(timedelta(hours=-5)))
    for n in queue:
        songs = ARTISTS[INDEX[n]][3]
        s = random.choices(range(len(songs)), weights=[5, 3, 2, 1, 1, 1, 1, 1][:len(songs)])[0]   # the biggest song gets the most plays
        skipped = random.random() < SKIP[n]
        sec = random.randint(3, 29) if skipped else max(31, int(random.gauss(LENGTH[n], 25)))
        plays.append((int(t.timestamp()), INDEX[n], s, sec, skipped))
        t += timedelta(seconds=sec + random.randint(0, 15))
        if random.random() < 0.04: t += timedelta(hours=random.randint(2, 5))   # a break between sessions

flat, prev = [], plays[0][0]
for ts, ai, si, sec, sk in plays:
    flat += [ts - prev, ai * 8 + si, sec * 2 + int(sk)]
    prev = ts
data = {
    "note": "Rotation sample market. Widely streamed artists and their best-known songs, real release days, made-up listening. Not anyone's real history.",
    "start": plays[0][0],
    "artists": [[n, g, cc, songs] for n, g, cc, songs in ARTISTS],
    "releases": [[INDEX[n], day, title, kind] for n, day, title, kind in RELEASES],
    "tickers": TICKERS,
    "plays": flat,
}
out = ROOT / "docs" / "sample.json.gz"
raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
out.write_bytes(gzip.compress(raw, 9, mtime=0))
print(f"{len(plays):,} plays, {len(ARTISTS)} artists, {len(CATALOG)} genres, {len(RELEASES)} releases; "
      f"{out.relative_to(ROOT)} {out.stat().st_size // 1024} KB ({len(raw) // 1024} KB unpacked)")

if "--export" in sys.argv:   # the same listening, shaped like Spotify's Extended streaming history
    rows = [{"ts": datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "username": "sample_user",
             "platform": "ios", "ms_played": sec * 1000, "conn_country": "US", "ip_addr": "203.0.113.7",
             "master_metadata_track_name": ARTISTS[ai][3][si], "master_metadata_album_artist_name": ARTISTS[ai][0],
             "master_metadata_album_album_name": None, "reason_start": "trackdone",
             "reason_end": "fwdbtn" if sk else "trackdone", "shuffle": False, "skipped": sk, "offline": False}
            for ts, ai, si, sec, sk in plays]
    raw_dir = ROOT / "data" / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    (raw_dir / "Streaming_History_Audio_SAMPLE.json").write_text(json.dumps(rows))
    print(f"also wrote data/raw/Streaming_History_Audio_SAMPLE.json ({len(rows):,} rows, fake IP and username)")
