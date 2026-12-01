
## Publish (v3.1.0)
Worktree: .worktrees/release-v3.1.0 (git -C used for all commands)
- git fetch origin --tags -> origin/feat/v3-fixes = ad18a90 (unchanged, no rebase, no re-test); origin/feat/price-tracker-app = 6dfb195
- git merge-base --is-ancestor origin/feat/v3-fixes HEAD / origin/feat/price-tracker-app HEAD -> both true
- git tag -l v3.1.0 -> empty; git ls-remote --tags origin refs/tags/v3.1.0 -> empty
- git push origin HEAD:refs/heads/feat/v3-fixes -> ad18a90..be26f0a
- git push origin HEAD:refs/heads/feat/price-tracker-app -> 6dfb195..be26f0a
- git tag -a v3.1.0 -m "v3.1.0" HEAD; git push origin refs/tags/v3.1.0
- git ls-remote origin refs/heads/feat/v3-fixes refs/heads/feat/price-tracker-app refs/tags/v3.1.0 refs/tags/v3.1.0^{}
  be26f0acfc4e5e92375542f0ba55f37cf4a316e1 refs/heads/feat/price-tracker-app
  be26f0acfc4e5e92375542f0ba55f37cf4a316e1 refs/heads/feat/v3-fixes
  6a55b62cd9d7d8f74fb2e7f247497faea409c6d5 refs/tags/v3.1.0
  be26f0acfc4e5e92375542f0ba55f37cf4a316e1 refs/tags/v3.1.0^{}
