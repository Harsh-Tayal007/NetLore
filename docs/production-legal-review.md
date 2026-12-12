# Legal and privacy review

The in-app Privacy, Terms, Guidelines, Rights, Licenses and Contact pages are drafts for owner review. Approve the real operator name, jurisdiction, genuine non-account contact, retention periods, rights and appeal handling, and incident-response responsibilities before public access. Confirm the laws applicable to the operator and intended audiences. For an India-based launch, review commencement and operational obligations with qualified counsel. [India’s notified DPDP Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf)

| Data | Use and handling |
| --- | --- |
| Account, password hash, sessions, optional authenticator and recovery material | Sign-in and sensitive account verification. Authentication records are restricted. Secrets are excluded from exports. Logout, password reset and account deletion affect sessions under the existing auth workflow. |
| Library, tags, collections, import drafts, Mutuals, identity history, circles, reminders and My Orbit | Owner workspaces protected by database policies. Exports use authenticated endpoints. Mutuals has its own export. Review the archive caps and assisted export process. |
| Follows and recommendation preferences | Owner-scoped discovery. Personalization is opt-in. Use Account and Home controls to review preferences and reset dismissals. |
| Extension access and collection snapshots | Users can revoke access from Account or Library. The snapshot exposes only selected published records while the token resolves. Recipients may retain saved copies. |
| Profiles, credits, proposals, rights and moderation | Public profiles are opt-in. Published content and credits may remain, with account attribution stripped where the erasure workflow requires it. Restricted review and audit history has separate retention. |
| Runtime and recovery records | Health responses are minimal. Scoped staff diagnostics and protected backup archives have separate operator access. Backups contain private data. Use encryption and independently protect the erasure ledger. |

Review deletion cascades and ledger replay before approving retention. The operator must choose access rules, retention limits and verified transport and backup encryption. The app does not claim end-to-end encryption for these workspaces.

| Review item | Outstanding owner or legal decision |
| --- | --- |
| Privacy and retention | Operator identity, jurisdiction and audience, privacy contact, applicable retention periods, deletion and ledger handling, assisted exports, and incident notification responsibilities. |
| Terms and contributor guidelines | Approve permitted use, eligibility and age rules if applicable, contributor grant, rights to sources and the terms version and effective date. |
| Community guidelines, copyright and reporting | Approve moderation scope, removal and appeals timelines, operator escalation, rights evidence handling and a contact accessible without signing in. |
| Notices and contact | Verify the bundled notices are present in the staged artifact and that the published contact is genuine and monitored. |

Published summaries and rankings are editorial and dated. A public link establishes a source reference, and permission is still needed to copy third-party material. Review publisher and platform terms before using embeds, archiving or check automation, and record the source and approval for each use. X links and timestamp math are local/editorial; avoid fetching X as part of monitoring. [X Terms of Service](https://x.com/en/tos)

Review license terms for the actual distributed package. Keep vendored component and font notices with the app. Review the React Bits Commons Clause for any planned standalone redistribution, template sale, or component-focused offering. Verify GSAP separately under the terms printed by its pinned package. [Component registry](THIRD_PARTY_COMPONENTS.md) · [GSAP Standard License](https://gsap.com/standard-license/)
