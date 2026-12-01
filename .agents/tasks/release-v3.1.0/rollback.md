# Rollback for release v3.1.0

DO NOT RUN automatically. These commands are for the user to run only if they decide to roll back.

Old shas: origin/feat/v3-fixes = ad18a90c87d14d6cb781fc126999d6840657eb21; origin/feat/price-tracker-app = 6dfb195d032cb0a46c40f54893dda7ef28fd0b76

Replace <NEW_SHA_*> with the current remote tip of each branch after release.

```
git push --force-with-lease=feat/v3-fixes:<NEW_SHA_V3_FIXES> origin ad18a90c87d14d6cb781fc126999d6840657eb21:refs/heads/feat/v3-fixes
git push --force-with-lease=feat/price-tracker-app:<NEW_SHA_PRICE_TRACKER> origin 6dfb195d032cb0a46c40f54893dda7ef28fd0b76:refs/heads/feat/price-tracker-app
git push origin :refs/tags/v3.1.0
```
