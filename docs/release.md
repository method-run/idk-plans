---
id: release
title: Release a version
summary: How a maintainer releases a new version of idk-plans. A pull request changes the version. When it lands on main, a workflow tags it, makes a GitHub release, and stages it on npm. The maintainer approves it.
parent: idk-plans
kind: guide
order: 6
aliases: [Release a version]
tags: [system/release]
---
# Release a version

A release is a pull request that changes the version. When it lands on `main`, a workflow makes the tag and the GitHub release, and stages the version on npm. You approve it on npmjs.com. So the npm version, the git tag, and the GitHub release always match.

## Steps

1. For a minor or major version, change the version that the files name: the status line in `README.md`, the version line in `SPEC.md`, and the model's `version` (major and minor) in `src/model.js` and in the example in section 12 of `SPEC.md`. A patch version leaves them.
2. From an up-to-date `main`, make the release branch, and change the version. Use `patch`, `minor`, or `major`:

   ```sh
   git switch -c release main
   npm version patch --no-git-tag-version
   git commit -am "Release $(node -p "require('./package.json').version")"
   git push -u origin HEAD
   gh pr create --fill
   ```

3. CI checks that the new version is above every version on npm.
4. Merge the pull request, with **Merge when ready**. The merge queue runs the checks again.
5. On `main`, the Release workflow tests the package, makes the tag and the GitHub release, and stages the version on npm, with provenance. Its summary shows a reminder when the version is staged.
6. Approve the staged version: on npmjs.com, open the package, find the staged version, and approve it with 2FA. Or run `npm stage list @method-run/idk-plans`, then `npm stage approve <id>`. Only then can people install it.

A version with a pre-release part, such as `0.5.0-alpha.1`, goes to the `next` dist-tag, and its GitHub release is a pre-release.

Use semantic versions. A change to the format follows section 14 of the [Specification](../SPEC.md "spec").

<details>
<summary>How it works</summary>

[.github/workflows/release.yml](../.github/workflows/release.yml) runs on each push to `main`. Its first job looks for a tag for the version in `package.json`. Most pushes have one, so the workflow stops there. Without a tag, the second job tests the package, makes the tag and the GitHub release, with notes from the pull requests since the last release, and runs `npm stage publish`.

npm trusts this workflow through trusted publishing, so the workflow needs no npm token. It stages, and does not publish: a stolen workflow can stage a version, but only a maintainer with 2FA can make it public.

Each step checks first, so it does not tag or stage twice. If a step fails, fix the cause, and click **Re-run failed jobs** on that run. A new run does not help: the tag exists, so it finds nothing to do.

[scripts/release-check.js](../scripts/release-check.js) is CI's *Release version* check. A pull request that does not change the version passes at once.

Only GitHub publishes. The GitLab copy runs tests and builds the site, but it does not publish.

</details>

<details>
<summary>Setup, once</summary>

On npmjs.com, open the package settings, and add a trusted publisher:

- Publisher: GitHub Actions
- Organization or user: `method-run`
- Repository: `idk-plans`
- Workflow filename: `release.yml`
- Environment: none
- Allowed actions: leave *npm publish* and *npm dist-tag* off. The publisher can then only stage versions.

A new trusted publisher must publish (or stage) once within 2 days, or npm removes it.

On GitHub, import the ruleset for `main`: in the repository settings, open **Rules**, then **Rulesets**, choose **New ruleset**, then **Import a ruleset**, and pick [.github/rulesets/main.json](../.github/rulesets/main.json). It allows changes to `main` only through pull requests, with rebase only. It requires the five CI checks, and the merge queue. Repository admins can bypass it.

</details>

<details>
<summary>When CI is down</summary>

Release by hand from a clean `main`, as a repository admin, because the ruleset blocks direct pushes to `main`. Make the release branch and commit as in step 2, without the push. Then run `git switch main && git merge --ff-only release`, `git tag -a v<version> -m v<version>`, `git push --follow-tags`, and `gh release create v<version> --title v<version> --generate-notes`. Last, allow tokens in the package settings on npmjs.com, and run `npm publish`. The trusted publisher can only stage, so `npm publish` from a laptop needs a token.

</details>
