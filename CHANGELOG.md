# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-05

### Added

- A **Hardcover** device for your account: current book, author, reading
  progress, books in progress, books read this year, reading goal and its
  progress, "Want to read" shelf. Read-only, through the official GraphQL API
  and a personal token, every 30 minutes to 3 hours.
- The **Hardcover: reading** dashboard widget: books in progress with their
  covers and progress, the figures of the year (a setting hides them), and a
  warning a month before a token that tells its expiry date expires.
- Scene triggers **Book finished** and **Reading goal reached**, announced
  once, also across restarts.
- The **Read my Hardcover reading** scene action: a sentence for a
  notification or a speaker.
- A **Test the connection** action, and a status that says when the token is
  refused or expired, or lacks a permission.
- English, French, German and Spanish texts and documentation.

[Unreleased]: https://github.com/guim31/gladys-hardcover/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-hardcover/releases/tag/v1.0.0
