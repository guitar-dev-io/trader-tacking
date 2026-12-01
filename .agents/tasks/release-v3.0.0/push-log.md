# Release v3.0.0 push log

## 1. Ancestry check
After `git fetch origin`:
- origin/feat/price-tracker-app = ac79d884b7c103f2eb6afaa89e094db96ec0732e
- origin/feat/v3-fixes = 6dfb195d032cb0a46c40f54893dda7ef28fd0b76
- `git merge-base --is-ancestor origin/feat/price-tracker-app origin/feat/v3-fixes` → yes (fast-forward possible)

## 2. Old tip / rollback
- Old tip of feat/price-tracker-app: `ac79d884b7c103f2eb6afaa89e094db96ec0732e`
- Rollback command (non-fast-forward, so it needs a force push and **requires the user's explicit approval**):
  ```
  git -C /Users/anuwat.t/_private/trader-tacking push --force-with-lease=feat/price-tracker-app:6dfb195d032cb0a46c40f54893dda7ef28fd0b76 origin ac79d884b7c103f2eb6afaa89e094db96ec0732e:refs/heads/feat/price-tracker-app
  ```

## 3. Branch push (fast-forward, not forced)
UTC time: 2026-12-01T08:26:03Z

Command: `git push origin 6dfb195d032cb0a46c40f54893dda7ef28fd0b76:refs/heads/feat/price-tracker-app`
```
Total 0 (delta 0), reused 0 (delta 0), pack-reused 0 (from 0)
To https://github.com/guitar-dev-io/trader-tacking.git
   ac79d88..6dfb195  6dfb195d032cb0a46c40f54893dda7ef28fd0b76 -> feat/price-tracker-app
```
After fetch: origin/feat/price-tracker-app = 6dfb195d032cb0a46c40f54893dda7ef28fd0b76 ✔

## 4. Tag push
Pre-check: `git tag -l v3.0.0` empty; `git ls-remote --tags origin v3.0.0` empty.

Created annotated tag: `git tag -a v3.0.0 -m "Release v3.0.0" 6dfb195d032cb0a46c40f54893dda7ef28fd0b76`

UTC time: 2026-12-01T08:26:13Z

Command: `git push origin refs/tags/v3.0.0`
```
Enumerating objects: 1, done.
Counting objects: 100% (1/1), done.
Writing objects: 100% (1/1), 172 bytes | 172.00 KiB/s, done.
Total 1 (delta 0), reused 0 (delta 0), pack-reused 0 (from 0)
To https://github.com/guitar-dev-io/trader-tacking.git
 * [new tag]         v3.0.0 -> v3.0.0
```

Remote verification (`git ls-remote --tags origin`):
```
3edd736333b78b0aa0de17f4a6279874d4e83a18	refs/tags/v3.0.0
6dfb195d032cb0a46c40f54893dda7ef28fd0b76	refs/tags/v3.0.0^{}
```
- Tag object sha: 3edd736333b78b0aa0de17f4a6279874d4e83a18
- Points to commit: 6dfb195d032cb0a46c40f54893dda7ef28fd0b76 ✔

Local checkout left on `main` at dce4573; main, other tags and backup/* refs untouched. No worktree created.
