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

## Design philosophy

The UI is deliberately plain, and that is why it looks coherent. New work must blend in, not stand out.

- **Reuse before inventing.** Look at the existing screens first (in code and on a device or emulator) and copy their patterns: the same pill tabs with a thin border for the selected one, the same bordered cards, the same small text sizes, the same icons (`AntDesign` and `MaterialCommunityIcons` line icons, not emoji, for new controls and marks).
- **Colors only from `theme/colors.ts`.** No new colors, and check light and dark. Do not use the link color as a big fill.
- **Quiet by default.** No bold or filled emphasis, no extra weight, no new shapes unless the milestone file asks for it. One accent at a time.
- **Change what was asked.** A request to rename or add something is not a request to restyle it. Keep the existing look and change only the content.
- **Row height stays stable.** Add information to existing lines, not new lines or taller marks.
- **If unsure, show the plain version** and say what else you considered. Do not decide on a bolder look yourself.
- Look at a screenshot of every UI change before calling it done, and compare it with the screens around it.

## Starting a milestone

1. Read `internal-docs/README.md`, `internal-docs/existing.md` and the milestone file (`internal-docs/mN-*.md`). Unless Ajay names one, take the first that is `Todo` or `In progress`.
2. Run `git status`. If there are uncommitted changes from earlier work, tell Ajay before adding to them.
3. If the milestone before it is not `Verified`, mention it.
4. Check the milestone's assumptions against the current code, then share a short plan and wait for Ajay's OK before changing code.
5. Set the milestone to `In progress` in the README table.

## Review after each feature

A milestone is a list of features (for example M3-01, M3-02, M3-03). Build **one feature at a time**:

1. Finish the feature: code, tests, type check, and a look at it running when it has UI.
2. **Stop and review the code with Ajay.** Say which files changed and why, what the key decisions were, what was tested and what was not, and anything you are unsure about. Point at the diff (`git diff`); do not just summarise it.
3. Wait for Ajay's feedback. Fix what comes out of the review.
4. Only then start the next feature. Never batch several features into one review.

Plan the milestone in that order (step 4 of "Starting a milestone" should list features one by one). Bug fixes found later get the same treatment: show the fix and stop.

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
