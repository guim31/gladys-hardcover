# Hardcover for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration for
[Hardcover](https://hardcover.app), the social reading tracker: your reading
in Gladys, read-only.

Developed without a Hardcover account full of books: feedback welcome (see
[Checked so far](#checked-so-far)).

## Features

- A **Hardcover** device: the current book, its author and progress, the books
  in progress, the books read this year, the reading goal of the year and its
  progress, the "Want to read" shelf.
- A dashboard widget, **Hardcover: reading**: the books in progress with their
  covers and progress, the figures of the year (a setting hides them).
- Scene triggers: **Book finished**, **Reading goal reached**.
- Scene action: **Read my Hardcover reading**, a sentence for a notification
  or a speaker.
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1.0 or later, with Internet access.
- A Hardcover account and a personal API token, read-only
  ([create one](https://hardcover.app/account/api/keys/new?scope=read:me:content+read:library+read:goals+read:catalog:data)
  with the permissions `read:me:content`, `read:library`, `read:goals`,
  `read:catalog:data`). A token expires (one year at most): create a new one
  then.

## Installation

1. In Gladys, open **Integrations** → **Install from GitHub** and enter the
   address of this repository: `https://github.com/guim31/gladys-hardcover`
   (or install **Hardcover** from the catalog once it is listed).
2. In **Configuration**, paste the API token. Save, then click **Test the
   connection**.
3. Open the **Discover** tab and add the **Hardcover** device.

The user guide is in [`docs/en.md`](docs/en.md) (also in
[French](docs/fr.md), [German](docs/de.md) and [Spanish](docs/es.md)); Gladys
links it from the Configuration screen.

## How it works

- The official GraphQL API, `POST https://api.hardcover.app/v1/graphql`, the
  token in a `Bearer` header, a descriptive `User-Agent` as Hardcover asks.
  Read-only: no mutation is ever sent.
- The account (`me`) is read once per token; then one reading every 30
  minutes to 3 hours (30 by default), on a timer of the container
  (`should_poll: false`): one query of five top-level fields (books in
  progress with their open read and edition, books finished last, the counts
  of the year and of "Want to Read", the goals). Five requests of the quota
  (60 a minute, a burst of 10, 5,000 a day on the free plan).
- Progress: `progress_pages` over the pages of the edition (of the book when
  the edition has none), or `progress_seconds` over `audio_seconds` for an
  audiobook.
- Scene events come from cursors kept in `/data` (signature of the books
  finished last, goals already reached): announced once, also across
  restarts; the first reading of an account is the starting point. A book is
  announced only when finished in the last 3 days.
- The covers come from `*.hardcover.app` only, through the widget image proxy
  of Gladys: the browser never loads a third-party URL.
- Quiet logs: the lifecycle and the errors at info, once; titles only at
  debug. The token is never logged nor written to `/data`.

## Checked so far

- The **real API** was called with an unknown token and without a header: its
  answers (401 `invalid_token`, 400 `invalid_request`) are the fixtures of
  `test/fixtures/hardcover/errors.json`, and the client turns them into the
  status "token refused or expired".
- The queries follow the API documentation and its guides (shapes of
  `user_books`, `user_book_reads`, `goals`, `cached_contributors`,
  `cached_image`), served by a fake GraphQL server that applies their filters
  and counts their cost. **They were not run against a real account**: a
  field renamed by Hardcover would show as "unexpected answer" in the status.
- The integration was built and run in its locked Docker container (read-only
  rootfs, no capability, 256 MB), not yet in a real Gladys.

## Limitations

- Polling, not push: a finished book reaches Gladys within the interval.
- One Hardcover account per installation.
- Covers heavier than 300 KB (the limit of a Gladys widget) are not shown.
- The Hardcover API is in beta and may change.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against a fake Hardcover API (`test/helpers/fakeHardcover.js`)
and the fake Gladys of the SDK; they never touch the network. See
[`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [Hardcover](https://hardcover.app) and its
  [API documentation](https://docs.hardcover.app/api/getting-started/)
  (`hardcoverapp/hardcover-docs`), read to write the queries. No code was
  copied from it. The logo of the cover is the official Hardcover logo, from
  `src/assets/hardcover.svg` of that repository (MIT, Hardcover LLC).
- Built on the official
  [integration template](https://github.com/GladysAssistant/integration-template-js)
  and [SDK](https://github.com/GladysAssistant/integration-sdk-js), after
  [gladys-kavita](https://github.com/guim31/gladys-kavita).

## Disclaimer

Not affiliated with, nor endorsed by, Hardcover.

## License

[Apache-2.0](LICENSE)
