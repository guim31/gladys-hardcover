# Hardcover

Bring your [Hardcover](https://hardcover.app) reading into Gladys: the book
you are reading with its author and progress, the books read this year, your
reading goal and your "Want to read" shelf, a dashboard widget with the
covers, and scenes that react when you finish a book or reach your goal.

Developed without a Hardcover account full of books: the integration was
tested against a faithful copy of the API documentation and against the real
API with refused tokens, not yet with a real library in a real Gladys.
Feedback welcome on the [Gladys forum](https://community.gladysassistant.com)
or in the [issues](https://github.com/guim31/gladys-hardcover/issues).

## Requirements

- Gladys Assistant 5.1.0 or later, with Internet access.
- A **Hardcover** account (free).
- A personal **API token**: on hardcover.app, **Settings** → **Hardcover API**
  → **New API Key**. The link of the configuration screen opens this form
  with the read-only permissions already ticked: your profile
  (`read:me:content`), your library (`read:library`), your goals
  (`read:goals`) and the book catalog (`read:catalog:data`). The integration
  never writes anything to your account.
- A token **expires**, at the date chosen when you created it (one year at
  most): create a new one then and paste it in the configuration. When the
  token tells its expiry date, the widget announces it a month before.

## Setup

1. Install the integration from the Gladys catalog.
2. In **Configuration**, paste the **API token** (alone; a copied `Bearer`
   prefix is removed).
3. If you wish, choose how often Hardcover is read (every 30 minutes by
   default) and the language of the names.
4. Save, then click **Test the connection**: it shows your user name, the
   books in progress, the books read this year and the goal.
5. In the **Discovery** tab, add the **Hardcover** device (named after your
   user name).

## Device

**Hardcover** (one device for the account of the token):

| Feature                  | Meaning                                                     |
| ------------------------ | ----------------------------------------------------------- |
| **Current book**         | the book of the "Currently Reading" shelf updated last      |
| **Author**               | its author                                                  |
| **Reading progress**     | its progress, in % (pages, or listening time of audiobooks) |
| **Books in progress**    | books on the "Currently Reading" shelf                      |
| **Books read this year** | books on the "Read" shelf finished since January 1st        |
| **Reading goal**         | the target of your goal of the year (0 without one)         |
| **Goal progress**        | the progress of this goal, in % (can go past 100 %)         |
| **Want to read**         | books on the "Want to Read" shelf                           |

With no book in progress, **Current book** shows "No book in progress".

## Dashboard

- **Hardcover: reading**: your books in progress with their covers, author
  and progress, and three figures: books read this year, the goal (read /
  target) and the "Want to read" shelf. The setting **Show the figures (year,
  goal, to read)** hides them.

## Scenes

### Triggers

- **Book finished**: you mark a book as read on Hardcover, or your progress
  reaches its last page. Information: book title, author, books read this
  year.
- **Reading goal reached**: the progress of your goal of the year reaches its
  target, once per goal. Information: target, progress, year.

### Actions

- **Read my Hardcover reading**: a sentence for a notification or a speaker,
  for example _"You are reading Dune by Frank Herbert, 47 % done. 2 book(s)
  read this year. Goal: 2 of 12."_ Results: the sentence, the current book,
  its author, its progress and the books read this year.

### Scene ideas

- **Bravo**: when _Book finished_, send "Finished: {title}. That makes
  {read_this_year} this year."
- **Bedtime reading**: every evening at 9:30 pm, _Read my Hardcover reading_,
  then say the sentence in the bedroom.
- **Goal party**: when _Reading goal reached_, turn the lights to a festive
  color.

## Troubleshooting

- **"token refused or expired"**: the token expired or was revoked on
  hardcover.app; create a new one and paste it in the configuration.
- **"the token lacks a permission"**: the token was created without one of
  the four read permissions; create it again with the link of the
  configuration screen.
- **"request quota reached"**: another tool uses the same Hardcover account
  heavily; the integration tries again at the next reading.
- **"the Hardcover API does not answer"**: check that Gladys has Internet
  access; Hardcover may be down for a while.
- No cover: the book has none on Hardcover, or its image weighs more than
  300 KB, the limit of a Gladys widget.
- The integration only logs its lifecycle; with `LOG_LEVEL=debug`, it also
  logs each event, with the titles.

## Limitations

- Hardcover is read every 30 minutes to 3 hours, not pushed: a finished book
  reaches Gladys within this interval. Each reading costs 5 requests of the
  quota of the API (60 a minute, 5,000 a day on the free plan).
- **Book finished** follows the 10 books finished last, dated in the last 3
  days: importing old reads, or logging a book read long ago, is not an
  event. At most 5 events per reading.
- **Books read this year** counts each book once, by its last finish date: a
  book read twice this year counts once.
- The goal shown is the goal in books whose period contains today; a goal in
  pages is not shown. Without one, the goal features show 0.
- A book marked as read without a finish date, or dated more than 3 days ago,
  fires no **Book finished**. The scene action reuses a reading of less than a
  minute, to spare the quota.
- The Hardcover API is in beta and may change; Hardcover asks that tokens be
  kept private: the integration stores it as a secret of Gladys and never
  logs it.
- One Hardcover account per installation of the integration.
- Not affiliated with Hardcover.
