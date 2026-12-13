import { bookmarkOutputTools,tools } from "../../app/(public)/tools/catalog";

export type DocTone = "info" | "success" | "warning" | "danger";
type NamedDetail = { title: string; detail: string };

export type DocSection = {
  id: string;
  title: string;
  summary: string;
  body: readonly string[];
  steps?: readonly string[];
  limits?: readonly string[];
  workflow?: readonly NamedDetail[];
  definitions?: readonly NamedDetail[];
  formulas?: readonly NamedDetail[];
  example?: string;
  tone?: DocTone;
  privacy: string;
};

export type DocModule = { slug: string; title: string; summary: string; sections: readonly DocSection[] };

function section<const Id extends string>(
  id: Id, title: string, summary: string, body: string, privacy: string,
  options?: Omit<DocSection, "id" | "title" | "summary" | "body" | "privacy">,
): DocSection & { id: Id } {
  return { id, title, summary, body: [body], privacy, ...options };
}

const devicePrivacy = "The tool processes your input in this tab without sending it to NetLore.";
const claimPrivacy = "Published claims and sources are public. Your private bookmarks are separate.";
const staffPrivacy = "The staff console requires a signed-in account with an authorized staff role.";

function toolSection<const Id extends keyof typeof tools>(id: Id) {
  const tool = tools[id];
  const privacy = id === "archive-lookup" ? "Generating a link is local. Opening it sends the cleaned public URL to the Internet Archive."
    : bookmarkOutputTools.has(id) ? "Processing is local. Only Save to Library sends the chosen URL to your signed-in Library." : devicePrivacy;
  return section(id, tool.title, tool.description, tool.method, privacy, {
    example: tool.example, limits: [tool.limits], formulas: toolFormulas[id],
  });
}

const toolFormulas: Partial<Record<keyof typeof tools, readonly NamedDetail[]>> = {
  "timestamp-converter": [{ title: "Snowflake timestamp in milliseconds", detail: "(ID >> 22) + 1288834974657" }],
  "ratio-calculator": [
    { title: "Difference", detail: "Compared count − reference count" },
    { title: "Multiplier", detail: "Compared count ÷ reference count" },
  ],
  "engagement-calculator": [{ title: "Engagement rate", detail: "(Interactions ÷ followers or impressions) × 100%" }],
};

export const docs = [
  { slug: "library", title: "Library", summary: "Save, organize, and find your private bookmarks.", sections: [
    section("overview", "The private library", "Library is your private workspace for saved links and notes.",
      "Use Inbox to browse your bookmarks, or choose a collection to narrow the list.", "Other members and public directory search cannot read your library."),
    section("saving", "Saving a link", "Review a web address before saving it to your private library.",
      "The review shows the normalized URL and flags duplicates. You can add a title, note, tags, or collection before saving.", "Review checks the address you entered without fetching the website.",
      { steps: ["Open Save a link.", "Enter a URL and choose Review URL.", "Add details, review the result, and choose Save bookmark."],
        workflow: [
          { title: "Enter a link", detail: "Paste an HTTP or HTTPS address." },
          { title: "Review", detail: "Check the normalized URL and duplicate warning." },
          { title: "Save and organize", detail: "Save privately. Add tags or select a collection as needed." },
        ] }),
    section("collections-tags", "Collections and tags", "Group bookmarks into collections and add tags for filtering.",
      "The Library root shows top-level folders. On a fine-pointer desktop, open the folder artwork to see up to six direct bookmarks and subfolders. Focus a paper, then choose Open. Dropping a paper on another eligible collection saves the move. Dropping it on empty space leaves it out for inspection and preserves its membership. Drag it back into the folder to reinsert it. Press Escape to cancel an active drag or dismiss paper focus. Click the folder name or tap its mobile card to open the collection. Use breadcrumbs or the tree to change folders. Drag a folder into another folder, use Before or After to order siblings, or choose Move to from its menu. Dropping a bookmark from Inbox adds a membership. Dropping from a folder moves only that membership. Deleting a collection leaves its bookmarks in your library.", "Collection names, memberships, notes, and tags are private.",
      { definitions: [
        { title: "Add to collection", detail: "Keep all existing memberships and add another." },
        { title: "Move to collection", detail: "Replace the open folder’s membership. Keep memberships in all other folders." },
        { title: "Remove from this collection", detail: "Remove only the open folder’s membership. Inbox still includes the bookmark even after its final membership is removed." },
        { title: "Delete bookmark everywhere", detail: "After confirmation, permanently delete the bookmark, its notes and tags, and every membership." },
      ], workflow: [
        { title: "Add to Research", detail: "A bookmark already filed in Reading and References now belongs to three collections." },
        { title: "Move from Reading", detail: "Move from Reading to Later. The bookmark belongs to Later, References, and Research." },
        { title: "Remove from Later", detail: "The bookmark remains in References, Research, and Inbox. Later’s direct bookmark count decreases." },
      ], limits: ["Up to 20 tags per bookmark."] }),
    section("search", "Searching the library", "Search bookmark titles and notes, or filter by tag.",
      "Search uses the open collection when one is selected. Sort and saved-date filters apply to the current page, using UTC dates. Choose Compact, Comfortable, or Grid to change the layout. Open Bookmark details from a row’s action menu to copy its URL or read full notes and tags.", "Search is scoped to your account. Only the layout setting is remembered on the device."),
    section("sharing", "Share selected bookmarks", "Create a revocable unlisted snapshot from a bookmark selection or collection.",
      "Choose Share from a bookmark or collection menu, or select multiple bookmarks and choose Share selected. Preview exactly what recipients will see before confirming. Notes, tags and collection names are optional. Manage expiration, regeneration and revocation in Shared links. A snapshot keeps its selected membership, and withdrawn NetLore records disappear from it.",
      "Anyone with the link can view the chosen title and currently published records. Raw bookmark URLs, custom bookmark titles, notes, tags, and private workspace data stay private.",
      { limits: ["Up to 30 selected records and 25 active links per account. Links cannot recall copies already saved by a recipient."] }),
    section("bulk-actions", "Selecting multiple bookmarks", "Use Select to act on several bookmarks on the same page.",
      "Select individual bookmarks or the current page. Add tags, change collection membership, or permanently delete the selected bookmarks. Removing selected bookmarks from a collection preserves them in Inbox and any other collections.", "Changes apply only to bookmarks owned by your account.",
      { steps: ["Select the bookmarks.", "Choose the bulk action and any required values.", "Confirm deletion if selected, then choose Apply."] }),
    section("import-export", "Import and export", "Move bookmarks using Netscape HTML, CSV, or NetLore JSON.",
      "Preview the import before committing it. Use JSON to retain notes, tags, collection memberships, order, and dates. HTML can repeat links filed in multiple collections and CSV flattens collections.",
      "Library import sends the file to NetLore for private preview and import. Keep exported files private.",
      { limits: ["4 MiB on Vercel or 5 MiB self-hosted, 5,000 rows, and eight folder levels per file.", "An import preview expires after 24 hours."],
        workflow: [
          { title: "Choose a format", detail: "Select bookmark HTML, CSV, or NetLore JSON." },
          { title: "Preview the import", detail: "Review the rows, errors, and duplicates." },
          { title: "Confirm and view results", detail: "Commit the preview and check the added, skipped, or merged row counts. Use the separate export panel to download your library." },
        ],
        steps: ["Open Library → Import and export.", "Choose a file, format, and duplicate policy. Select Validate and preview.", "Check the report, then select Commit import and review the results."],
      }),
    section("privacy", "Library privacy", "Your saved links, notes, collections, and tags stay in your account.",
      "Saving a published resource creates a private bookmark. Directory publication uses a separate proposal and review flow.", "The directory does not index private library content.",
      { definitions: [
        { title: "Private library", detail: "Saved links, notes, collections, and tags are available to the signed-in owner." },
        { title: "Public directory", detail: "Discover displays reviewed resources, with citations and revision history when available." },
      ] }),
  ] },
  { slug: "discover", title: "Discover", summary: "Browse, evaluate, and suggest changes to published resources.", sections: [
    section("overview", "The public directory", "Discover lists published web resources that anyone can browse.",
      "Open a resource to read its description, source evidence, publication history, and available alternatives.", claimPrivacy),
    section("browsing", "Search and categories", "Find published resources by search or by category.",
      "Choose a category to include its descendants. Category totals count the whole branch. " +
      "Change Sort to apply the new order immediately. Recently published uses the date of the current revision. " +
      "Use the category rail arrows or swipe to browse categories, and switch between Grid and Compact beside Sort. " +
      "Layout and sort stay in the address when you change categories or advance a page. " +
      "Open a result for evidence and revision history. Use Visit to go to its site, Save to review the link in your Library, or Vote to reach the resource’s community controls.", claimPrivacy),
    section("knowledge-graph", "Public Knowledge Graph", "Follow editorial relationships across published records.",
      "Open Knowledge graph from Discover or Search. Find a record, select a match to focus its cluster, and expand another record to show its direct neighbors. Switch node types, radial or grouped layout, or use the list to browse with a keyboard or narrow screen.",
      "The graph shows approved published links and skips fandom associations marked as spoilers. Mutuals, Library, and My Orbit data stay private.",
      { limits: ["Up to four records per type in the overview, twelve neighbors per cluster, and three clusters in a focused view."] }),
    section("lost-and-found", "Lost & Found", "Browse recovery requests for missing websites, deleted posts, discontinued services, and relocated resources.",
      "Open Lost & Found from Archive or the mobile More menu. Search by description, kind, status, or tag. Submit a request with an original public URL, evidence, or a published Archive entry. Approximate dates accept a year, a year and month, or a full date. Check My requests for its review status. On an open request, suggest a match with public HTTPS evidence. Staff can publish a Possible Match and confirm Found when a reviewed lead points to a published record or an archived version.",
      "Pending requests and leads stay private to the review workflow. Use public links without query strings or fragments, and keep private information out of submissions. NetLore does not fetch or verify the links automatically.",
      { steps: ["Find an existing request or send a new one for independent review.", "Add evidence and explain how it supports the match.", "Check the published editorial update for links, recorded resource health, and documented alternatives."] }),
    section("recommendations", "Discovery recommendations", "Find related published records from Home or a record page.",
      "Home shows public suggestions by default. Sign in and open Recommendation preferences to enable personalized suggestions from recent bookmarks, their tags, and followed fandoms. A reason appears with each suggestion. Dismiss a suggestion to hide it on Home, restore dismissed suggestions, or switch back to public suggestions at any time.",
      "Public related records use editorial links and shared taxonomy. Personalization is optional. Bookmark titles, notes, and Mutuals stay outside the recommendation engine."),
    section("share-records", "Share published records", "Share Resources, Archive entries, Fandoms, Creators, Starter Packs, and Lost & Found requests.",
      "Open Share on a published record. Copy the canonical link, open a social composer, or use device sharing when supported. Choose a compact, square, or landscape card in light or dark, preview it, then download the PNG. Link previews use the landscape card.",
      "Cards use published titles, descriptions, and categories with local NetLore artwork. Share-card links stop rendering when the record is withdrawn. Previously downloaded copies remain on the recipient’s device."),
    section("submitting", "Submitting a resource", "Suggest a resource or propose a revision to an existing entry.",
      "Sign in with a verified email or an authorized staff role. Add the resource URL, description and relevant sources, then submit for review.",
      "A proposal is reviewed before any resource change is made public.",
      { steps: ["Open Discover and choose Submit a resource. To update an existing entry, use Suggest an edit from its page.",
        "Enter resource details, then Continue to source evidence.", "Review any related alternatives and submit the proposal for independent review."] }),
    section("review-and-revisions", "Review and revisions", "An authorized staff member checks proposals before publication.",
      "Use Suggest an edit on a published resource to propose a revision. High-risk proposals require two approvals. The public history records published revisions.",
      "Pending proposals stay in the review workflow.",
      { workflow: [
        { title: "Propose a change", detail: "Submit a resource or suggest an edit to an existing revision." },
        { title: "Editorial review", detail: "Authorized reviewers assess the evidence and record decisions." },
        { title: "Publish a revision", detail: "Approved changes appear together in the directory and the revision history." },
      ] }),
    section("voting", "Voting and reporting", "Verified email is required to vote on a published resource.",
      "You can vote helpful or unhelpful, change your vote, or remove it. Signed-in members can also report an issue.", "The score is public. Report details are for moderation."),
    section("status-and-evidence", "Status and evidence", "The evidence date records when a source was observed.",
      "Documented indicates a supporting source. Uncertain indicates unresolved evidence. Disputed indicates conflicting evidence. Unknown availability means the current published revision has no confirmed recent status. The isolated service checks approved, published revisions. Resource history shows recorded outcomes, including access limits and redirects. Sign in to watch a published resource and review availability changes in Notifications.", claimPrivacy),
  ] },
  { slug: "archive", title: "Archive", summary: "Read source-based entries about internet culture and learn how staff publish revisions.", sections: [
    section("overview", "Browse the archive", "Archive entries explain trends, memes, notable posts, and threads.",
      "Open Archive from the site navigation. Use the masthead search, filter published entries by type, or choose Trends and origins, Memes, Insane Ratios, Hall of Fame, Internet Rewind, or Graveyard. Each entry shows its current published revision, timeline, and citations.",
      "Drafts and staff decisions are restricted to authorized reviewers. Private Library bookmarks stay separate."),
    section("finding-and-saving", "Find and save archive entries", "Search published titles and summaries from the Archive or the header Search dialog.",
      "Use Search Archive in the header, or follow the matching Archive search from Discover. To keep a link, open a published entry and choose Save to Library, then review and save its NetLore address.",
      "Archive search uses the current public revision. Saving adds a private bookmark to your signed-in Library."),
    section("evidence", "Sources, origins, and dates", "Open a citation to see its source link and the editor’s context.",
      "Earliest documented means the earliest appearance supported by the citations. Earlier examples may exist. Confirmed, Probable, Disputed, and Unknown reflect the editor’s assessment. Timeline dates show the recorded precision. Open a numbered source, then expand its editorial notes for the context and observation date.",
      "NetLore stores links and editorial notes. It does not retrieve posts, retain screenshots, or check source links automatically."),
    section("rewind", "Internet Rewind", "Open Archive → Internet Rewind to read dated events across published entries.",
      "Enter a four-digit year to narrow the timeline or choose Older events to continue. The page groups results by known month and gives year-only events their own section. Jump to a period shown on the current page, or expand and collapse its events. Events with unknown dates remain on their individual archive entries.",
      "Rewind shows events and citations from the current published revision of each entry.",
      { steps: ["Open Internet Rewind.", "Enter a year or leave the year blank to browse all years.", "Open the archive entry or cited source for context."] }),
    section("graveyard", "Internet Graveyard", "Open Archive → Graveyard to read about source references editors marked Removed.",
      "Each item shows the editor’s context, the recorded observation date when known, and a link to its citation. The Removed label records that editorial observation. Website availability and service discontinuation require separate evidence. Staff can update the observation by publishing a new revision.",
      "The Graveyard uses staff-reviewed notes and citation links from current published archive revisions."),
    section("ratios", "Manual ratios", "Archive → Ratios lists published editorial comparisons.",
      "A manual observation identifies the two source posts, their relationship, an observation date, and supporting evidence. Approved counts appear side by side. When both counts are recorded, the page shows their absolute difference and scales the bars to the larger count. NetLore votes are a separate community score on notable-post revisions.",
      "By default the published revision shows the links and context, and the counts stay private to staff review.",
      { formulas: [{ title: "Multiplier", detail: "Compared post likes ÷ original post likes" }],
        limits: ["Use links to two distinct posts and record the observation date in UTC. The date cannot be in the future.",
          "A missing count is Unknown. An unknown count or an original count of zero makes the multiplier undefined. The counts are recorded observations and do not update automatically."],
        steps: ["Create a Ratio draft and add a supporting source.",
          "Add the post pair, relationship, observation date, and any permitted counts.",
          "Ask a different staff member to review the draft. An owner or admin must confirm permission before selecting Publish with counts.",
          "If permission changes, open the current revision in Admin → Archive and select Withdraw counts. The public entry keeps its links and context. Republishing counts requires a new independently reviewed revision."] }),
    section("notable-posts", "Hall of Fame and votes", "Open Archive → Hall of Fame and choose Top 10 or Top 20.",
      "Helpful votes add one and Unhelpful votes subtract one. The score chart ranks current published notable-post revisions by NetLore vote score, with a stable order for ties. Bars extend left for a negative score and right for a positive score. The scale uses the largest absolute score on the displayed list.",
      "Sign in with a verified email to vote. Each account can change or remove one vote per revision. Individual votes are private.",
      { definitions: [{ title: "Score distribution", detail: "The count of displayed entries with negative, zero, or positive scores. A zero score can mean no votes or equal Helpful and Unhelpful votes." }],
        limits: ["A newly published revision starts with its own score. Withdrawn entries leave the list. Rankings cover only NetLore’s published notable-post entries."] }),
    section("publishing", "Draft and publish", "Authorized staff can propose an entry or a revision.",
      "In Admin → Archive, add original context, source links, and timeline events. A different authorized staff member publishes or rejects the draft. Publishing requires the current base revision.",
      "Only the current published revision appears in the public archive and sitemap. Withdrawal removes it from public views and search. A private bookmark keeps its saved address.",
      { steps: ["Open Admin → Archive and create a draft, or start a revision from an existing entry.",
        "Select date precision and link timeline events or the origin claim to draft sources where available.",
        "Ask a different authorized staff member to review it.",
        "An owner or admin can withdraw the current publication."],
        limits: ["A revision supports up to eight sources and twelve timeline events. Withdrawn entries are retained for staff review."] }),
  ] },
  { slug: "fandoms", title: "Fandoms", summary: "Find curated communities and manage private following preferences.", sections: [
    section("discovery", "Discover fandoms", "Use Discover → Fandoms to find published communities.",
      "Search published names, descriptions, aliases, and tag names in their original scripts. Combine search with category and tag filters. Open a fandom and switch between Overview, Explore, Resources, Archive, and Creators. Reveal a spoiler to load the linked preview, or hide it again. This is a viewing preference for public records.", "Only published fandoms and approved links to currently public records appear."),
    section("following", "Follow a fandom", "Follow or unfollow from a published fandom page.",
      "Open Following in Fandoms or Account → Followed fandoms. A withdrawn entry appears as unavailable and can still be unfollowed. Following adds the fandom to your private list and starts no alert subscription.", "Your follows are private, included in your account export, and deleted with the account."),
    section("staff", "Manage fandoms", "Fandom information and associations are managed by authorized accounts.",
      "Use Fandom management to search drafts by name or slug and filter by state or category. Create fandom opens the draft form. Use Preview draft to review appearance and associations privately. Owners and admins manage taxonomy. The active publishing policy determines whether another reviewer is required. Assigned moderators use Account → Followed fandoms → Moderation assignments.", "Scoped assignments grant access only to the assigned fandom. Publication and withdrawal are audited."),
    section("appearance", "Style a fandom and link records", "Use Appearance Studio while editing the next revision.",
      "Choose an accent, banner, icon, and pattern, or enter a custom HEX color and text monogram. Preview either theme without changing your account preference. In Associations, search for a published resource or Archive entry and mark spoilers before submitting. Creator links are managed from the Creator Directory.", "An authorized owner or admin publishes changes under the current editorial policy. The studio uses local artwork."),
    section("taxonomy", "Use multilingual labels", "Keep display names and permanent URL slugs separate.",
      "Enter names, categories, and tags in the original script. Add alternative titles as search aliases. In staff taxonomy, attach translated names or alternate spellings to a canonical tag. An editorial import prepares content for review and explicit publication.", "Tag aliases help readers find published fandoms without adding duplicate labels."),
  ] },
  { slug: "creators", title: "Creator Directory", summary: "Browse editorial profiles for public creator accounts.", sections: [
    section("discovery", "Discover creators", "Search by name, alias, tag, or public handle.", "Filter by platform, fandom, classification, or tag. Profile links are manually recorded. To request a correction, open Suggestions and include the NetLore creator page address and supporting evidence.", "An optional reference from Mutuals is visible only in the contact owner's private workspace."),
    section("review", "Review creator drafts", "Use Creator management to add accounts, citations, labels, and published associations.", "The first account reference is primary. Record dates only when manually checked. Preview your draft and publish it under the configured editorial policy if your role permits.", "A linked account or source does not verify ownership or imply personal relationships."),
  ] },
  { slug: "starter-packs", title: "Starter packs", summary: "Browse curated guides across NetLore’s published collections.", sections: [
    section("browse", "Browse starter packs", "Open Discover → Starter packs or look for packs on a fandom overview.",
      "Search by title, description, fandom, or tag. Combine fandom, tag, and record type filters. Each pack lists its curated records in order and shows primary public accounts from recommended Creator profiles.",
      "If a record is withdrawn it disappears from its pack. A fandom-specific pack is hidden when its fandom is withdrawn."),
    section("publish", "Curate and publish a pack", "Open Staff → Starter packs and create a draft.",
      "Choose local banner artwork, reuse fandom tags, and optionally select a published fandom. Search published Creators, Fandoms, Resources, or Archive entries. Add up to 24 records, use Up and Down to order them, and remove any you no longer want. Save and preview the draft. An authorized owner or admin can publish it under the editorial policy or withdraw a published pack.",
      "Only published catalogues feed packs. Library, Mutuals, and My Orbit stay private."),
  ] },
  { slug: "mutuals", title: "Mutuals", summary: "Keep a private record of people you recognize online.", sections: [
    section("contacts", "Add a private contact", "Open Library → Mutuals and choose Quick add.",
      "Enter a nickname or known display name. Add an HTTPS profile or select a platform for a handle. Add a recognition cue or a reason you followed. Edit the contact later to record notes and dates. A year or a year and month is enough when the exact date is unknown.",
      "Accounts are manually recorded. NetLore does not fetch avatars, track profile changes, or infer identity across platforms."),
    section("references", "Organize contacts and references", "Attach circles, private tags, published Fandom or Creator references, and your saved bookmarks.",
      "A contact can belong to several circles. On the Circles page, hover over a circle or focus its link with Tab to preview up to three contacts. Open the circle to see the full list. Removing a membership leaves the contact and other memberships in place. When a public reference is withdrawn, the contact stays available.",
      "Private links never add the contact to public fandom membership or creator profiles."),
    section("privacy", "Find and manage your records", "Search privately or filter by circle, fandom, platform, and favorite status.",
      "Archive a contact to hide it from the active workspace. The Account data archive includes Mutuals. Deleting a contact preserves Library bookmarks. Account deletion erases Mutuals with the rest of your private workspace.",
      "Archived contacts can be restored from the Archived filter."),
    section("memory", "Remember a previous identity", "Open a contact’s Memory timeline to see or record previous identities.",
      "Changing current identity fields saves the earlier values. Add an observed date when known, using a year, month, or full date. Open an observation’s details to correct or delete it. Describe avatars in words.",
      "History is recorded manually and stays private. The workspace can search your previous handles and names."),
    section("reminders", "Schedule a private reminder", "Open a contact’s Reminders and choose a date, time, and UTC offset.",
      "Due reminders appear in Account → Notifications. Edit, complete, dismiss, or cancel them from the contact.",
      "Reminders stay in NetLore. They pause for archived contacts."),
    section("transfer", "Import or export Mutuals", "Open Mutuals → Import and export.",
      "Verify your authenticator before downloading private JSON. Preview an archive before importing. Records with matching IDs are kept, and unavailable references are omitted.",
      "Keep exported files private. Portable archives follow the import limits. Use the full account archive for larger workspaces."),
    section("orbit", "Explore My Orbit", "Open My Orbit from Mutuals or open a focused map from a contact.",
      "Switch between maps and layouts, filter relationships, focus a result, or use the accessible list. Selecting a contact shows its saved notes and related records.",
      "The map shows only recorded relationships in your private workspace. Initial views are bounded, and dragging nodes changes the layout for the current view."),
  ] },
  { slug: "tools", title: "Tools", summary: "Utilities for links, bookmarks, public research, time, text, and approved network observations.", sections: [
    section("overview", "Browser tools", "The utilities work with the data you enter or open in the tab.",
      "Search the Tools Hub or select a category. Copy or download supported outputs. Signed-in readers can explicitly save eligible links to Library. Public archive lookup links open the Wayback Machine on request.",
      "Processing stays in this tab. A Save action sends the selected link to your signed-in Library. Opening a lookup link sends its cleaned public address to the archive provider.",
      { workflow: [
        { title: "Provide input", detail: "Enter a value or choose a local bookmark file." },
        { title: "Process in this tab", detail: "NetLore calculates, cleans, or converts the input on your device." },
        { title: "Use the result", detail: "Copy results or download converted files where supported." },
      ] }),
    toolSection("url-cleaner"), toolSection("bookmark-converter"), toolSection("duplicate-bookmarks"),
    toolSection("timestamp-converter"), toolSection("ratio-calculator"), toolSection("engagement-calculator"),
    toolSection("url-codec"), toolSection("url-parameters"), toolSection("utm-builder"), toolSection("qr-generator"),
    toolSection("profile-url-normalizer"), toolSection("archive-lookup"), toolSection("bulk-link-extractor"),
    toolSection("json-formatter"), toolSection("base64-codec"), toolSection("unicode-text"), toolSection("text-diff"),
    section("network-observations", "Network observations", "Check the latest recorded status, redirect chain, or metadata for a published resource.",
      "When the isolated network checker is ready, use the last part of a Discover resource’s address as its slug. The lookup reads an approved observation from the previous 36 hours. Redirect reports show observed hosts while their recorded approvals remain current.",
      "Lookups make no outbound request and store no visitor input. Public results omit redirect URLs and query strings."),
  ] },
  { slug: "contributors", title: "Contributors", summary: "Contributor applications and public credit.", sections: [
    section("overview", "Contributing to NetLore", "Members can suggest improvements to the directory.",
      "The Contributors page lists public profiles with credits for published revisions and shows whether applications are open.", "Public credit uses the contributor’s public profile."),
    section("applying", "Applying to contribute", "Use the application link on Contributors when applications are open.",
      "Sign in and follow the form. Staff review submitted applications.", "Application details go to staff for review."),
    section("credits", "Public credits", "Public profiles can show credits for published submissions and reviews.",
      "Resource pages and contributor profiles show credits for published revisions. Use the 12-, 26-, or 52-week calendar to see when those credits were awarded in UTC. Open Days with published credits to read the same dates as a list.", "Public credit uses your display name and any chosen username. Set your profile to Private to hide the public profile.",
      { definitions: [
        { title: "Accepted proposal", detail: "Credit for a submission that became a published revision." },
        { title: "Approval", detail: "Credit for a review approval on a published revision." },
      ] }),
  ] },
  { slug: "account", title: "Account", summary: "Profile, account data, security, and email verification.", sections: [
    section("overview", "Your account", "Account is where you access profile, security, and data settings.",
      "Use Account navigation to open identity, preferences, contributions, or security and data. Choose Follow device, Porcelain Light, or Obsidian Dark under Appearance. Open Your suggestions to check their progress or Invitations and applications to respond to a staff invitation.", "Account settings require signing in."),
    section("profile-handle", "Display name and handle", "Your display name and profile handle serve different purposes.",
      "A public profile uses its handle in its address. If you have no chosen username, the profile still displays your name. Use Public profile settings to edit your bio and visibility. To give staff the generated reference for role assignment, use the private Account overview.", "Public profiles show approved credits and the bio you choose to publish."),
    section("your-data", "Your data and rights", "Use Account data for your data controls or submit a rights request.",
      "Use Library → Import and export for bookmarks. The Rights requests page has a separate form for account or resource requests.", "Keep exports and rights request details private."),
    section("security", "Authenticator and recovery", "Set up an authenticator app and save your one-use recovery codes.",
      "Open Account security, follow the setup instructions, then verify a current six-digit code. Staff actions may require a fresh code.", "Keep your setup key and recovery codes private.",
      { tone: "warning", steps: ["Open Account → Account security.", "Scan the setup QR code or enter the key in your authenticator.", "Verify the current code and store your recovery codes privately."] }),
    section("email-verification", "Email verification", "Verify your address to vote and take part in some contribution workflows.",
      "Request a six-digit code from Account → Verify email. When local mail delivery is configured, check the capture inbox and enter the code within five minutes.", "Your email address is private."),
  ] },
  { slug: "staff", title: "Staff", summary: "What authorized reviewers and owners do.", sections: [
    section("overview", "Staff access", "Sign in with an authorized staff role to open the staff console.",
      "Access depends on your current role. Personal account-security checks are handled under Account.", staffPrivacy,
      { workflow: [
        { title: "Sign in", detail: "Establish an authenticated account session." },
        { title: "Open staff console", detail: "Use the staff link after signing in." },
        { title: "Open the staff console", detail: "Your assigned role determines which operations you can use." },
      ] }),
    section("review-queue", "Review queue", "Staff review keeps proposed edits separate from published revisions.",
      "Pending Fandom associations lists Resource and Archive links by fandom. Open a fandom to review links individually. Owners and admins can also choose Review imported links in bulk, select eligible links and confirm approval. In Trusted mode, owners and admins can publish their own eligible routine work. In Independent mode a different authorized person reviews it.", staffPrivacy,
      { tone: "warning", limits: [
        "In Trusted mode, Owners and Admins can reject their own accidental Resource edits when they exactly match the submitted base revision and remain unclaimed and unreviewed. Choose Reject and enter a reason. The published resource stays unchanged.",
        "High-risk proposals require two independent approvals. An edit must still match the current revision when it is published.",
      ] }),
    section("content-onboarding", "Content onboarding", "Content Studio brings together draft review, publishing, imports and dependencies.",
      "With a verified local backup, open Dependencies and choose Process all eligible dependencies. Confirm the plan to prepare drafts in batches of up to 50 within the staff quota. NetLore refreshes eligibility after each batch. Reopen the plan to resume, and use the direct edit link for manual revisions.",
      "In Review, inspect sources and select up to 25 eligible drafts across pages. Choose Publish selected, validate and confirm the batch, then check Results. NetLore records the reason for first publication automatically. A routine change that only adds the first alternatives to revision 1 also gets an automatic reason. Other Resource revisions require a review reason. Overview and Review show the active policy. Use Dependencies to process newly eligible drafts."),
    section("community-moderation", "Community moderation", "Use Report an issue on a published fandom, creator, starter pack, resource, or Archive entry.",
      "Select a reason and optionally include a public HTTPS evidence link. Related records can be reported to an eligible fandom or to site staff. Fandoms and their starter packs route to the associated community. One open report per record and context is allowed per account, with five report or appeal attempts per hour.",
      "Use Reports in the staff workspace to filter, claim, assign, request corrections, or resolve cases. Scoped moderators use Account → Fandoms → Moderation assignments. Owners and admins can withdraw the reported revision of community content. Affected authors can appeal from Rights requests, where a different owner or admin can restore the unchanged revision. Resource removals and appeals use the resource rights workflow."),
    section("roles", "Staff roles", "Assigned roles govern what each staff member can do.",
      "Owners manage staff assignments. Admins can manage editors and moderators subject to role restrictions. NetLore protects the final owner from removal.", staffPrivacy),
    section("registration", "Local registration", "Owners and admins can change whether local account registration is open.",
      "The registration setting controls new local sign-ups. Existing members can still sign in.", staffPrivacy),
    section("rights-requests", "Rights requests", "Staff review requests submitted through the Rights requests page.",
      "Use the public form to raise a concern about personal data or about a particular resource.", "Request details are restricted to the review workflow.",
      { tone: "warning", workflow: [
        { title: "Send a request", detail: "Use Rights requests for an eligible resource or privacy concern." },
        { title: "Independent decision", detail: "Authorized staff review the request and can hide an eligible published resource." },
        { title: "Appeal when eligible", detail: "A different reviewer considers the appeal and can restore the entry when appropriate." },
      ] }),
    section("system-status", "System status", "The staff console reports session and database readiness.",
      "Admin → Operations shows database readiness, queued and failed jobs, and optional service status. Persistent workers report heartbeats. Scheduled workers show the last success, last failure and next expected hour. Required maintenance must succeed within 90 minutes. Resource checks and network tools stay disabled in scheduled mode.", staffPrivacy),
  ] },
  { slug: "platform", title: "Platform", summary: "Privacy, prototype terms, and directory terminology.", sections: [
    section("navigation", "Navigation and search", "Use the desktop menu or mobile Dock to open NetLore's main areas.",
      "Search opens public discovery with record type selection and shareable results. Expand Advanced filters for fandom, category, platform, date, or availability. On phones, open Search from the header to use the full-screen search form. Select My workspace to search your Library and Mutuals privately. Related public Creator and Starter Pack links come from current published records.",
      "Personal search uses an authenticated request. It leaves terms out of the page URL."),
    section("installation", "Install NetLore", "Use Install NetLore when the browser offers it or use its app installation menu.",
      "On iOS, open NetLore in Safari and use Share → Add to Home Screen. The installed app opens the same account and workspace. Offline, NetLore displays a generic reconnection page.",
      "Public pages and personal data require a connection. The offline cache keeps only static app files and the fallback."),
    section("browser-extension", "Save from Chromium", "Build and load the NetLore Save extension on a configured instance.",
      "Use the extension popup to connect. Approve in Account → Browser extension and then complete the connection in the popup. A selected page or link is sent only after you choose Save bookmark.",
      "Connection access expires after 30 days. Revoke access from Account → Browser extension."),
    section("privacy", "Privacy notice", "The Privacy notice explains how the prototype handles data.",
      "Read the notice for public profiles, private workspaces and collection shares. Use Rights requests for an eligible record appeal or Contact for operator and privacy inquiries.", "Private notes and bookmark URLs stay in Library."),
    section("terms", "Prototype terms", "The prototype terms describe permitted use and third-party links.",
      "Use the footer for Terms, Community guidelines, Contact, and the downloadable third-party notices.", "A third-party site has its own privacy practices."),
    section("status-vocabulary", "Status vocabulary", "Availability, review state, and source evidence answer different questions.",
      "Unknown means a check is unavailable. A documented claim has a cited source with an observation date. The date is not a guarantee that the claim still holds.", claimPrivacy),
    section("glossary", "Glossary", "Resources, bookmarks, proposals, and revisions represent different records.",
      "The public directory uses proposals and published revisions. The private library uses bookmarks and collections.", "Private bookmarks do not appear in directory search.",
      { definitions: [
        { title: "Resource", detail: "A public directory entry for a site or reference." },
        { title: "Bookmark", detail: "A privately saved link with optional notes, collections, and tags." },
        { title: "Proposal", detail: "A request to publish or change a directory entry." },
        { title: "Revision", detail: "A published version of a directory entry." },
      ] }),
  ] },
] as const satisfies readonly DocModule[];

type TopicOf<M> = M extends { slug: infer S extends string; sections: readonly { id: infer I extends string }[] } ? `${S}.${I}` : never;
export type TopicKey = TopicOf<(typeof docs)[number]>;
export type DocSlug = (typeof docs)[number]["slug"];

export const docGroups = [
  { title: "Using NetLore", modules: ["discover", "archive", "fandoms", "creators", "starter-packs", "library", "mutuals", "tools"] },
  { title: "People and access", modules: ["contributors", "account", "staff"] },
  { title: "Platform", modules: ["platform"] },
] as const satisfies readonly { title: string; modules: readonly DocSlug[] }[];

export const docOrder = docGroups.flatMap(({ modules }) => [...modules]);
export const startingTopics = ["library.saving", "discover.submitting", "tools.overview"] as const satisfies readonly TopicKey[];

export function docFor(slug: string) {
  return docs.find((doc) => doc.slug === slug);
}

const topics = new Map(docs.flatMap(({ slug, sections }) =>
  sections.map((item) => [`${slug}.${item.id}`, { ...item, href: `/docs/${slug}#${item.id}` }] as const)));

export function topicFor(key: TopicKey) {
  const topic = topics.get(key);
  if (!topic) throw new Error(`Unknown documentation topic: ${key}`);
  return topic;
}
