# RepoReel

Run `npm ci` and `npm run dev` from the web directory. Use `npm run build` for a static production build and `npm test` for unit tests.

## Routes

- The home page presents the reel player, an interactive repository index, and a diagram connecting creators to projects.
- `#/discover` searches the catalog. Existing `#/?q=…` links still work.
- `#/snap` accepts pasted text or a screenshot. Images are read locally. Unknown repo names can be looked up on GitHub.
- `#/creators` shows the creator directory, eligibility criteria and reel submission form.
- `#/pipeline` shows seven-day activity, category filters and pipeline checks.

Home and all four tools share one persistent navigation bar, search field, animated ticker, grid, and footer. Switching pages updates the main content without reloading the site. The index ranks the top six groups by count. Topics can overlap. The matching diagram shows examples with an explicit repository in the published reel data.

## Motion and playback

The layout takes its grid and horizontal ticker from the M-MODE reference. The reference was inspected in Chrome and Reverse Engineer Anything scenario ev_7ec1b87759a3b719490a0995bc443bf9cf653e392fee29f05648e35e4f5de134. The animated reel-to-code stack, charts, diagram and tools are RepoReel-specific.

The idle feed slides the next reel down from above every 4.5 seconds. Use the pause control beside the counter to stop or resume browsing. Scroll or swipe vertically to change reels. The hint doubles as a next button and accepts both arrow keys. Tap the embedded video to play. Instagram controls playback and availability. The repository index cycles through Languages, Topics and Creators every three seconds.

## Verification

Checked the home page and in-site routes in desktop and mobile Chrome layouts. Tested the chart selectors, creator diagram, repository details, search, pasted text, a sample screenshot, and trending filters. The full browser AI model download and every third-party reel were outside these checks.

## Interaction guide

The sun and moon control switches themes using a circular wipe where the View Transitions API is available. Tab text decodes on hover or focus. Index and creator counts roll into view. Drag the repository card horizontally to move through creator matches or use its previous and next buttons. Copy link shows a drawn check and a stack of notifications. Dismiss notifications with a swipe or the close button. Hover or focus the creator initials to fan them out.

The ticker, repository index, feature and resource highlights, match cards, walkthrough, idle reel feed and Trending categories advance while visible. Click or focus a selection to pause. Move the pointer away, tap outside, or leave and return to resume. Reduced motion stops automatic changes except for the phone feed and repository index. Main navigation, forms and external links require manual input.

On desktop the cursor contracts over controls, inverts headlines, and magnifies the source illustration. Touch and reduced-motion users keep the default pointer behavior.

The phone centers the video area of a fixed-width Instagram embed and scales it to fit. This crops the outer edges. If Instagram changes its embed layout, check the header offset and media dimensions in catalog.css and the zoom calculation in Phone.tsx.
