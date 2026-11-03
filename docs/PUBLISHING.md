# Publishing Guide

Releases run entirely in GitHub Actions: nothing is versioned, tagged or published from a local
machine.

## Releasing a version

GitHub → **Actions** → **Release** → **Run workflow** on `master`, or:

```bash
gh workflow run release.yml -f dry-run=true -f bump=auto
```

- **Dry run** checked: builds, prints what
  [`pob-version`](https://github.com/christophehurpeau/pob/tree/main/@pob/version) would release,
  and checks the Marketplace (Entra ID) credentials. Open VSX trusted publishing cannot be checked
  without publishing.
- **Dry run** unchecked: releases.

[`.github/workflows/release.yml`](../.github/workflows/release.yml) has two jobs:

1. **version**: runs `compile` and `lint`, then `pob-version --create-release=github`, which
   computes the bump from the conventional commits since the last `v*` tag (`feat` → minor, `fix`
   → patch), prepends the section to `CHANGELOG.md`, bumps `package.json`, commits
   `chore: release X.Y.Z [skip ci]`, tags `vX.Y.Z`, pushes and creates the GitHub release. With no
   releasable commit it does nothing.
2. **publish**: checks out the tag, builds the `.vsix`, publishes it to the VS Code Marketplace and
   Open VSX, and attaches it to the GitHub release.

If **publish** fails, fix the cause and use **Re-run failed jobs**: it starts from the tag without
versioning again, and both registries skip a version they already have (`--skip-duplicate`).

The **Bump** input overrides the computed bump type (`pob-version --force`); keep `auto` to follow
the commits.

`pob-version` does not support npm, hence pnpm.

## Repository setup

| Name              | Kind        | Purpose                                                                                                             |
| ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `PUSH_DEPLOY_KEY` | secret      | private half of the read-write deploy key "Push Github Actions Key"; the push of the release commit and tag uses it |
| `AZURE_CLIENT_ID` | variable    | Entra app registration used for the Marketplace                                                                     |
| `AZURE_TENANT_ID` | variable    | its tenant                                                                                                          |
| `marketplace`     | environment | the **publish** and **check-auth** jobs run in it; the Entra federated credential trusts it                         |

### Open VSX (trusted publishing, no token)

`ovsx publish --trusted-publishing` exchanges the workflow's OIDC ID token for a short-lived
publishing token. It needs a trusted publisher registered by the owner of the `chrp` namespace at
https://open-vsx.org/user-settings/trusted-publishers, matching repository
`christophehurpeau/vscode-auto-restart-linters`, workflow `release.yml` and, if pinned,
environment `marketplace`. Do not set an `OVSX_PAT` in the workflow: a token takes precedence over
trusted publishing.

`ovsx` pulls `keytar` for local token storage; its native build is denied in
`pnpm-workspace.yaml` because CI never stores a token.

### VS Code Marketplace (Entra ID, no token)

Azure DevOps PATs are not used: global PATs, the only kind the Marketplace accepts, cannot be
created since 2026-03-15 and stop working on 2026-12-01
([announcement](https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops)).
`azure/login` signs in through GitHub OIDC and `vsce publish --azure-credential` uses that session.

The Entra app is shared with `vscode-extension-markdown-beautiful-editor`, whose identity is
already a Contributor of the `chrp` publisher. This repository only needs its own federated
credential on that app:

```bash
az login --tenant <tenant-id> --scope https://graph.microsoft.com//.default
az ad app federated-credential create --id <client-id> --parameters '{
  "name": "vscode-auto-restart-linters-marketplace",
  "issuer": "https://token.actions.githubusercontent.com",
  "subject": "repo:christophehurpeau/vscode-auto-restart-linters:environment:marketplace",
  "audiences": ["api://AzureADTokenExchange"]
}'
```

Reference: [VS Code publishing docs, secure automated publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing).

## Packaging locally

`vsce` is run with `--no-dependencies`: the extension has no runtime dependency, and its npm-based
dependency walk does not understand pnpm's symlinked `node_modules`.

```bash
pnpm run package                        # build vscode-auto-restart-linters-X.Y.Z.vsix to try locally
pnpm exec vsce ls --no-dependencies     # list the files that would ship
```

## Troubleshooting

- **version job fails on push**: `PUSH_DEPLOY_KEY` is missing, or the deploy key lost its write
  access.
- **azure/login fails**: the federated credential subject must be
  `repo:christophehurpeau/vscode-auto-restart-linters:environment:marketplace`.
- **vsce 401/403 with --azure-credential**: the identity is not a member of the `chrp` publisher,
  or not as Contributor.
- **ovsx trusted publishing refused**: the trusted publisher on Open VSX does not match the
  repository, the workflow file or the environment.
