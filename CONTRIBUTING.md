# Contributing to @kopesha/fineract

Thanks for helping. This is the typed Fineract client the connector uses to move money in and out of loans, so
it is careful rather than quick. Kopesha is a small set of repositories, see the
[demo README](https://github.com/kopesha/demo) for how they fit together. This one only knows about Fineract.

## Set up

You need Node 22 or newer.

```sh
npm ci
npm run typecheck && npm run lint && npm test
```

Those three must pass before you open a pull request. `npm run build` compiles to `dist`.

The default tests use no network. To also run the live tests against a real Fineract:

```sh
FINERACT_BASE_URL=http://localhost:8080 npm test
```

The [demo](https://github.com/kopesha/demo) Docker Compose file starts Fineract 1.12.1 if you do not have one.
The live tests use the default tenant and the `mifos` user, and can be pointed elsewhere with
`FINERACT_TENANT`, `FINERACT_USER` and `FINERACT_PASSWORD`. The webhook tests start their own listener. If
Fineract runs in Docker on Linux it needs `--add-host host.docker.internal:host-gateway`, or set
`LIVE_WEBHOOK_HOST` to another host name.

## What a change needs

- **Tests, including the unhappy paths.** A new call needs a test for a rejected request, a response with
  fields missing, and a failure halfway. Look at `test/client.test.ts` for the style.
- **Real data where there is any.** Fineract answers differ from its documentation in places. Prefer payloads
  captured from a running Fineract and keep them in `test/fixtures`.
- **Checked against a real Fineract** when you add or change a call. Several rules in this code (webhook URLs,
  silent rounding of amounts, how an undone transaction shows in the journal) were only found by trying them,
  and the README says so where it matters. Say which Fineract version you tried it on. 1.12.1 is the one
  tested so far.
- **Exact amounts.** Fineract rounds amounts beyond a currency's decimals without telling you, so do not send
  one and expect an error.
- **Small commits** with a short message that says what changed.
- **No secrets** in code, tests, logs, issues or pull requests. Credentials come from the caller and must
  never appear in an error message or a log line.

## Sending a pull request

1. Pick an issue, or open one first for anything large, and say you are taking it.
2. Fork the repository, branch from `main`, and keep the change to what the issue asks for.
3. Open a pull request that links the issue. Two checks run on it: `test` and `pr-safety`.
4. One maintainer approval is needed to merge.

`pr-safety` reads your diff without running your code. It blocks a pull request that adds something shaped like
a secret, changes where a dependency comes from, changes install scripts, changes dependencies without the
lockfile, or widens workflow permissions. It warns on other risky patterns for a maintainer to look at. If it
blocks a change you think is fine, say so in the pull request.

## Where help is wanted

The open issues are the list, written with acceptance criteria and the commands to run. Start with the ones
labelled
[good first issue](https://github.com/kopesha/fineract/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).
They are small and well bounded. The larger ones cover things like savings accounts, write-offs and undoing
transactions, loan charges, runtime validation of webhook payloads, and testing against more Fineract versions.

## Security

Never put a secret key or password in an issue, a pull request, a log or a test. If you find a security
problem, tell the maintainers privately before posting it.
