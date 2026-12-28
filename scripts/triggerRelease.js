#!/usr/bin/env node
/**
 * Interactive release: ask for a version and notes, bump the version, verify,
 * then commit, tag and push. The pushed tag triggers .github/workflows/release.yml.
 *
 * This deliberately does not run `expo prebuild`, which recreates android/ and
 * would drop the release signing and ABI splits from android/app/build.gradle.
 */

const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const BRANCH = 'master';
const REMOTE = 'origin';
const APP_JSON = 'app.json';
const BUILD_GRADLE = 'android/app/build.gradle';
const INFO_PLIST = 'ios/HackerBuzz/Info.plist';
const FILES = [APP_JSON, BUILD_GRADLE, INFO_PLIST];

process.chdir(path.resolve(__dirname, '..'));
// Ctrl+C stops the running child command; we stay alive to restore the files.
process.on('SIGINT', () => {});

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function run(command, args) {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status !== 0) throw new Error(`"${command} ${args.join(' ')}" failed`);
}

function ask(question) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    rl.on('SIGINT', () => rl.close());
    rl.on('close', () => {
      if (!answered) reject(new Error('Cancelled'));
    });
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      resolve(answer.trim());
    });
  });
}

function checkRepository() {
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== BRANCH) {
    throw new Error(`Switch to the ${BRANCH} branch first.`);
  }
  const dirty = git('status', '--porcelain');
  if (dirty) {
    throw new Error(`Commit or stash these changes first:\n${dirty}`);
  }
  console.log(`Fetching from ${REMOTE}...`);
  run('git', ['fetch', '--quiet', '--tags', REMOTE]);
  if (git('rev-list', '--count', `HEAD..${REMOTE}/${BRANCH}`) !== '0') {
    throw new Error(`${BRANCH} is behind ${REMOTE}/${BRANCH}. Pull first.`);
  }
}

// Minor and patch stop at 99 so that versionCode always increases with the version.
function parseVersion(version) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(version);
  if (!match) return null;
  const [, major, minor, patch] = match.map(Number);
  return { major, minor, patch, code: major * 10000 + minor * 100 + patch };
}

async function askVersion(current) {
  const parsed = parseVersion(current);
  if (!parsed) throw new Error(`Current version "${current}" in ${APP_JSON} is not X.Y.Z.`);
  const suggested = `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;

  for (;;) {
    const answer = await ask(`Current version is ${current}. New version [${suggested}]: `);
    const version = (answer || suggested).replace(/^v/, '');
    const next = parseVersion(version);
    if (!next) console.log('Use X.Y.Z, with Y and Z no higher than 99.');
    else if (next.code <= parsed.code) console.log(`It must be higher than ${current}.`);
    else if (git('tag', '--list', `v${version}`)) console.log(`Tag v${version} already exists.`);
    else return { version, versionCode: next.code };
  }
}

/** Opens git's editor. The file is kept in .git/ so a failed run does not lose the notes. */
function askReleaseNotes(tag) {
  const notesPath = path.resolve(git('rev-parse', '--git-dir'), `RELEASE_NOTES_${tag}.md`);
  const previous = fs.existsSync(notesPath) ? fs.readFileSync(notesPath, 'utf8') : '';
  fs.writeFileSync(
    notesPath,
    `${previous}\n<!-- Write the release notes for ${tag} above, then save and close. Leave empty to cancel. -->\n`,
  );

  const editor = git('var', 'GIT_EDITOR');
  run('sh', ['-c', `${editor} "$@"`, editor, notesPath]);

  const notes = fs.readFileSync(notesPath, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
  if (!notes) {
    throw new Error(
      'Release notes are empty. If your editor did not wait for you, set one that does, e.g.\n' +
        '  git config --global core.editor "code --wait"',
    );
  }
  fs.writeFileSync(notesPath, `${notes}\n`);
  return { notes, notesPath };
}

function replaceOnce(file, content, pattern, value) {
  if (!pattern.test(content)) throw new Error(`Could not find ${pattern} in ${file}.`);
  return content.replace(pattern, () => String(value));
}

/** Writes the new version and returns a function that restores the original files. */
function updateVersion(version, versionCode) {
  const originals = new Map(FILES.map((file) => [file, fs.readFileSync(file, 'utf8')]));

  let appJson = replaceOnce(APP_JSON, originals.get(APP_JSON), /(?<="version":\s*")[^"]*/, version);
  appJson = /"versionCode":/.test(appJson)
    ? replaceOnce(APP_JSON, appJson, /(?<="versionCode":\s*)\d+/, versionCode)
    : appJson.replace(/^([ \t]*)"package":/m, `$1"versionCode": ${versionCode},\n$&`);
  if (JSON.parse(appJson).expo.android.versionCode !== versionCode) {
    throw new Error(`Could not set android.versionCode in ${APP_JSON}.`);
  }

  let gradle = originals.get(BUILD_GRADLE);
  gradle = replaceOnce(BUILD_GRADLE, gradle, /(?<=versionCode )\d+/, versionCode);
  gradle = replaceOnce(BUILD_GRADLE, gradle, /(?<=versionName ")[^"]*/, version);

  const plist = replaceOnce(
    INFO_PLIST,
    originals.get(INFO_PLIST),
    /(?<=<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*/,
    version,
  );

  fs.writeFileSync(APP_JSON, appJson);
  fs.writeFileSync(BUILD_GRADLE, gradle);
  fs.writeFileSync(INFO_PLIST, plist);

  return () => originals.forEach((content, file) => fs.writeFileSync(file, content));
}

function verify() {
  console.log('\nType checking...');
  run('npx', ['--no-install', 'tsc', '--noEmit', '--incremental', 'false']);

  console.log('\nBundling the Android JavaScript...');
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hackerbuzz-export-'));
  try {
    run('npx', ['--no-install', 'expo', 'export', '--platform', 'android', '--output-dir', outputDir]);
  } finally {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
}

async function confirm(current, version, versionCode, notes) {
  const unpushed = git('log', '--oneline', `${REMOTE}/${BRANCH}..HEAD`);
  console.log(`\nRelease ${current} -> ${version} (versionCode ${versionCode})`);
  if (unpushed) console.log(`\nUnpushed commits that will be included:\n${unpushed}`);
  console.log(`\n${git('diff', '--stat')}`);
  console.log(`\nRelease notes:\n${notes}\n`);

  if ((await ask(`Type "yes" to commit, tag v${version} and push: `)) !== 'yes') {
    throw new Error('Cancelled');
  }
}

async function main() {
  checkRepository();

  const current = JSON.parse(fs.readFileSync(APP_JSON, 'utf8')).expo.version;
  const { version, versionCode } = await askVersion(current);
  const tag = `v${version}`;
  const { notes, notesPath } = askReleaseNotes(tag);

  let restore = () => {};
  try {
    restore = updateVersion(version, versionCode);
    verify();
    await confirm(current, version, versionCode, notes);
    run('git', ['add', '--', ...FILES]);
    run('git', ['commit', '--quiet', '-m', `version bump from v${current} -> ${tag}`]);
  } catch (error) {
    git('reset', '--quiet', '--', ...FILES);
    restore();
    throw error;
  }

  try {
    // verbatim keeps lines starting with "#", so markdown headings survive.
    run('git', ['tag', '--annotate', tag, '--cleanup=verbatim', '--file', notesPath]);
  } catch (error) {
    git('reset', '--quiet', '--mixed', 'HEAD~1');
    restore();
    throw error;
  }

  const push = ['push', '--atomic', REMOTE, BRANCH, `refs/tags/${tag}`];
  try {
    run('git', push);
  } catch {
    throw new Error(`Push failed. The commit and tag are saved locally; retry with:\n  git ${push.join(' ')}`);
  }

  fs.rmSync(notesPath, { force: true });
  console.log(`\n${tag} pushed. GitHub Actions is building the release:`);
  console.log('https://github.com/ajshrmaofficial/HackerBuzz/actions');
}

main().catch((error) => {
  console.error(`\n${error.message}`);
  process.exit(1);
});
