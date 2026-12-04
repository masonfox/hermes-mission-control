# Releasing

Every merge to `main` is a release. There is no manual tagging.

## How to bump the version

Edit the version in all three files, to the same plain `X.Y.Z` value:

- `plugin.yaml` (`version:`) — the source of truth
- `package.json` (and the matching entries at the top of `package-lock.json`)
- `dashboard/manifest.json`

Pick the next version by size of change: patch (`0.2.1` → `0.2.2`) for fixes and docs, minor (`0.2.x` → `0.3.0`) for features. No prerelease suffixes. Add a short entry to the changelog in `README.md` if the change is user-visible.

Docs-only and OpenSpec-only PRs must bump too; the check does not exempt them.

## Tag format

`vX.Y.Z`, for example `v0.2.2`. Tags are annotated and created by the workflow only.

## What happens

**On a pull request** (`ci.yml`, job `version-bump`, `scripts/check-version-bump.mjs`): fails unless the version is strictly greater than `main`'s and not below the highest existing `vX.Y.Z` tag, `v<version>` does not already exist, and the three files agree. The failure message names the files and suggests the next patch version. To block merges, require this job (plus the other CI jobs) in branch protection on `main`; until that is enabled the check is advisory.

**On push to `main`** (`release.yml`): reads the version from `plugin.yaml`, cross-checks the other two files, creates the annotated tag `vX.Y.Z` on the pushed commit, then creates a GitHub Release titled `vX.Y.Z` with auto-generated notes (merged PR titles since the previous tag). Runs are serialized, and the workflow never triggers on tags, so there is no loop.

## Recovering from a failed release

Open the failed run under Actions → `release`.

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Version was not bumped: vX.Y.Z already exists on <sha>" | A change reached `main` without a bump (the PR check was not required). The existing tag was left untouched. | Open a PR that bumps to the next version. Merging it cuts the new release. The unbumped commit is included in that release's notes. |
| "Version mismatch" or "Could not read a plain X.Y.Z" | The three files disagree or the version is malformed. | Fix them in a PR with a new bump. |
| Tag exists, Release missing (step 3 failed, e.g. a transient API error) | Tag was pushed, release creation failed. | Re-run the failed job. It sees the tag on the same commit and only creates the missing Release. Or: `gh release create vX.Y.Z --verify-tag --generate-notes`. |
| Wrong tag or release created | Human error. | Delete both (`gh release delete vX.Y.Z --cleanup-tag`), fix `main` with a corrected bump PR. Never move a tag. |

Do not re-use a version number once its tag has been pushed.

## Merge order (first rollout)

`release.yml` should be on `main` before the `version-bump` PR so `v0.2.0` is cut for the current state; otherwise `v0.2.0` is skipped.
