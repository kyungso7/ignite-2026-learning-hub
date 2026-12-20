# Channel Library maintenance

The user requires the **이용 안내** page to stay current whenever features change.

- Treat guide maintenance as part of completing every user-facing feature or behavior change in `channel-library/` and its deployed `channels/` output.
- Update `src/help.js` in the same change: menu map, numbered steps, search/filter and recommendation rules, login/storage scope, application/admin steps, and relevant FAQs. Use current behavior and actual UI labels. Do not describe planned functionality as available.
- Add new public navigation routes to `HELP_MENU` and update `HELP_FEATURES` for new capabilities. The guide coverage test must pass before publishing.
- If illustrated controls or layout change, regenerate `src/help-images.js` and the referenced `assets/help/` screenshots using `node scripts/capture-help-screens.cjs` against the current build (`TEST_URL` can select a development server). Capture only public visitor UI, with no email, personal records, or real authentication messages. Inspect both images before shipping them. The script uses a clearly labeled playback placeholder, labels omitted descriptions, and never requests an authentication email.
- Change `HELP_UPDATED` and the asset version on relevant guide updates. Copy guide code, CSS, image metadata and referenced images through the normal build/publish pipeline. Keep guide screenshots lazy-loaded and load the guide module only when its route is opened.
- Publish changed screens and guide assets through **Publish Copilot Channel Library** in `kyungso7/copilot-channel-library` after updating the source repository. Verify the result at `https://kyungso7.github.io/copilot-channel-library/`. The `channels/` directory of the source repository still provides its public catalog and static assets.
- Run the guide coverage and browser checks, including mobile layout, numbered illustrations, section links, menu links, and the account entry point. Verify the guide opens independently of catalog/authentication availability.
- Preserve verified-email favorite enforcement, per-user RLS, live hidden/deleted exclusions, daily 03:00 KST collection, YouTube API request caps, and the slim first-screen catalog.

These are ongoing implementation requirements, not a request to create periodic background jobs.
