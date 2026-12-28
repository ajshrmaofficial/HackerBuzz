# HackerBuzz

A Hacker News client built with Expo (SDK 58) and React Native, written in TypeScript. Android releases are built by GitHub Actions.

Development follows milestones described in `internal-docs/`. The plan, status table, decisions, working rules and code map are in its README:

@internal-docs/README.md

`internal-docs/` is git-ignored, so search tools may skip it: open its files by path. If it is missing (fresh clone or another machine), say so before doing milestone work.

## Hard rules

- **Never run `expo prebuild`** (or `--clean` anything native). `android/` and `ios/` are committed and hand-edited.
- **Commit and push only when Ajay asks.**
- **Never edit version numbers or create tags by hand.** Releases go through `npm run release`, which Ajay runs.
- **Do not break saved data.** People upgrade over their existing install.

## Starting a milestone

1. Read `internal-docs/README.md`, `internal-docs/existing.md` and the milestone file (`internal-docs/mN-*.md`). Unless Ajay names one, take the first that is `Todo` or `In progress`.
2. Run `git status`. If there are uncommitted changes from earlier work, tell Ajay before adding to them.
3. If the milestone before it is not `Verified`, mention it.
4. Check the milestone's assumptions against the current code, then share a short plan and wait for Ajay's OK before changing code.
5. Set the milestone to `In progress` in the README table.

## Finishing a milestone

1. Run the checks below. Add Jest tests for new logic.
2. In the milestone file, tick only the boxes you have actually verified, and add "as built" notes: decisions, surprises and anything the next milestone needs.
3. Update `existing.md` for behavior that changed, and the code map in the README for new files.
4. Set the status to `Done`. Only Ajay sets `Verified`, after checking on a phone.
5. Report what was tested, what was not, and the device checklist Ajay still has to run.

## Commands

```bash
npx tsc --noEmit        # type check
npx jest --ci           # tests (`npm test` starts watch mode)
npm run android         # build and run a debug build on a device or emulator
npx expo install <pkg>  # add a package at a version matching the SDK
```

On a fresh clone, run `npx expo start` once before the type check: it generates `expo-env.d.ts`, without which the check fails.

## Releases

`npm run release` (`scripts/triggerRelease.js`) asks for a version and notes, updates `app.json`, `android/app/build.gradle` and `ios/HackerBuzz/Info.plist`, runs checks, then commits, tags and pushes. The tag triggers `.github/workflows/release.yml`, which builds the APKs and publishes the GitHub release.

- It needs a clean working tree on `master`.
- Versions: new features are a minor bump, fixes a patch, breaking changes a major.
- CI builds from the committed `android/` folder, so a native setting changed only in `app.json` does not reach the build.

## Commit messages

Short, with a prefix such as `feat:`, `fix:` or `chore:`.
