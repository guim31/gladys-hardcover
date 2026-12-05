# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration handles:

- **Secrets**: the Hardcover API token is a `secret` field of the Gladys
  configuration. The integration reads it from Gladys at startup, keeps it in
  memory, and sends it only to `https://api.hardcover.app/v1/graphql`, in the
  `Authorization` header. It is never written to `/data` nor to the logs, and
  error messages never contain it. A read-only token is enough (and advised):
  the integration sends no mutation.
- **Network**: HTTPS requests to `api.hardcover.app` (the API) and to
  `*.hardcover.app` (the covers shown in the widget; any other host of a cover
  is ignored). Nothing listens on a port.
- **`/data`**: `hardcover-state.json`, the cursors of the scene events (the
  Hardcover user id, the ids and last read dates of the books finished last,
  the ids of the goals reached). No token, no title.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and Hardcover, the service the integration talks to.
