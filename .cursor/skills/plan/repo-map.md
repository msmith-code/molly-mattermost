# Mattermost repo map for planning

## Server (`server/`, Go)

| Layer | Path | Notes |
|---|---|---|
| Models, constants, validation | `server/public/model/` | Shared with plugins and the Go client. Validation lives on the model (`IsValid`, `PreSave`). |
| Go REST client | `server/public/model/client4.go` | API tests call the server through it, so new endpoints need client methods. |
| Business logic | `server/channels/app/` | `App` methods. `App.UpdateUser(rctx, user, true)` persists and broadcasts `user_updated`. |
| REST handlers | `server/channels/api4/` | Register routes in an `Init*` function called from `api.go`. Permission helpers live in `server/channels/app/authorization.go`. |
| API tests | `server/channels/api4/*_test.go` | Real server and Postgres: `th := Setup(t).InitBasic(t)`, then `th.Client`, `th.SystemAdminClient`, `th.BasicUser`, `th.BasicUser2`, `CheckBadRequestStatus` and friends. |
| Store | `server/channels/store/` | New store methods require `make store-layers` and `make store-mocks`. |
| Migrations | `server/channels/db/migrations/` | `make new-migration name=...`; avoid when user props or existing columns suffice. |
| Strings | `server/i18n/en.json` | After editing, run `make i18n-extract` (server/AGENTS.md). |
| Plugin API | `server/public/plugin/` | Adding methods needs `make pluginapi` and `make plugin-mocks`. |

Never run `go mod tidy`; use `make modules-tidy`.

## Webapp (`webapp/`, TypeScript/React)

| Layer | Path | Notes |
|---|---|---|
| Types | `webapp/platform/types/src/` | Published as `@mattermost/types`. |
| REST client | `webapp/platform/client/src/client4.ts` | Tests in `client4.test.ts` use `nock`. |
| Redux | `webapp/channels/src/packages/mattermost-redux/src/` | actions, reducers, selectors. |
| Components | `webapp/channels/src/components/` | Tests sit next to components and use `renderWithContext` from `tests/react_testing_utils`. |
| Utils | `webapp/channels/src/utils/` | Pure helpers with `*.test.ts` alongside. |
| Strings | `webapp/channels/src/i18n/en.json` | Regenerate with `cd webapp/channels && npm run i18n-extract`. |
| Style and shared components | `webapp/STYLE_GUIDE.md`, `@mattermost/shared` | `webapp/AGENTS.md` asks for shared `Button` and `WithTooltip`. |

The `cd webapp && make run` watcher rebuilds `platform/types` and
`platform/client` into `lib/` as well as the app bundle. Playwright imports those
`lib/` builds, so they must be current before E2E runs.

## End-to-end tests

| Kind | Path |
|---|---|
| Playwright UI journeys | `e2e-tests/playwright/specs/functional/<area>/` |
| Playwright API journeys | `e2e-tests/playwright/specs/client/` |
| Cypress | `e2e-tests/cypress/` (legacy; don't add new tests) |

Playwright specs need a JSDoc block with `@objective` (and `@precondition` when
there is setup), a `{tag: '@...'}` on each test, and `// #` action and `// *`
verification comments (`npm run lint:test-docs`).

## API documentation

OpenAPI sources live in `api/v4/source/*.yaml` (users, status, channels, ...).
New endpoints get documented next to their siblings.
