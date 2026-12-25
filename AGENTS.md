# Working on vrouter

vrouter is a Go model gateway (`internal/gateway`) with a SolidJS UI (`web`) embedded in one binary. `README.md` covers setup.

## Commands

- Run tools through `nix develop -c <command>`, or install Go 1.26+, Node 22.12+, pnpm and just yourself.
- `just build` builds the UI and then `bin/vrouter`. `just dev` runs Go on `:8080` and Vite on `:5173`. Restart it after Go changes. `just demo` runs the UI alone on `:5173` against the sample API in `web/mock`, and is the quickest way to look at a UI change.
- Run `just check` before you finish. It runs golangci-lint (gofumpt, goimports, go vet, staticcheck, gosec, and more), `tsc` (TypeScript 7, the Go-native compiler), oxlint, and oxfmt without writing files. `just fmt` formats Go and the UI. Lint rules live in `.golangci.yml` and `web/.oxlintrc.json`. Both are strict and treat warnings as errors. Fix findings instead of silencing them. When a finding is wrong, use a `//nolint:<linter> // reason` or `// oxlint-disable-next-line <rule> -- reason` comment on that one line.
- The repository has no automated tests. Don't add any.
- CI (`.github/workflows/ci.yml`) runs golangci-lint, the UI checks and build, and `nix flake check` on pushes to main and on pull requests. `nix flake check` fails when `web/pnpm-lock.yaml` changes without a matching hash in `nix/package.nix`.

## Things to know

- Go embeds `web/dist`, so build the UI before building a binary you want to run. The build leaves scripts and styles there compressed only, as `.br` and `.gz`, and `internal/gateway/management.go` serves them.
- Request and stream code uses `internal/jsontree`, not `encoding/json`. It has to accept, reject and produce the same JSON as `encoding/json` with `UseNumber`.
- `vrouter.json` in the data directory stores provider credentials in plain text. Set `VROUTER_DATA_DIR` to a scratch directory when you experiment, and keep secrets out of responses and logs.
- Go JSON types and the TypeScript types in `web/src` are kept in sync by hand. Change both.
- The UI uses Tailwind v4. `web/src/style.css` holds the theme: colours such as `bg-surface` and `text-muted`, the `light:` variant, and custom breakpoints (`max-sm:` is 600px). `web/src/ui/classes.ts` holds class helpers that several components share. The project has no tailwind-merge, so never put two utilities for one property on an element. The one later in the stylesheet wins, not the one later in the class list.
- The UI is SolidJS 2, which differs from Solid 1 and from React. Read `web/node_modules/solid-js/CHEATSHEET.md` before you write a component. Don't destructure props, and don't read signals at the top of a component body.
- Dialogs, menus, selects, tooltips, toasts and the like come from UI SDK (`@ui-sdk/solid`), wrapped once in `web/src/ui`. Pages use those wrappers. Use a UI SDK part directly only for something one page needs and the wrappers lack. Its docs ship in `web/node_modules/@ui-sdk/solid/docs`.
- `web/src/app` is the shell (session, router, workspace state), `web/src/pages` has one folder per page, each loaded on its own through `web/src/app/pages.ts`, and `web/src/lib` has the API client, types and formatting. When the management API changes, change `web/mock` too.
- Don't mix subscription accounts and API-key accounts in one inference pool. Falling back from one to the other crosses a billing boundary.
