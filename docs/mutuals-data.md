# Mutuals data and reminders

Open Library → Mutuals → Import and export. Verify your account authenticator before downloading. The portable JSON file contains private contact names, notes, history, public profile references, reminders, circles, tags, and association IDs. Store it privately. The full Account data archive remains available for workspaces outside portable limits.

Version 1 accepts up to 512 KiB, 200 contacts, 200 circles, 200 tags, and 1,000 rows per related record type. Each contact supports up to 40 accounts and 100 reminders. The preview reports new contacts, existing contacts and unavailable references. Applying preserves existing contacts with the same portable record ID. The importer remaps records inside one transaction and omits unavailable public records and bookmarks outside the destination account. It does not match or merge people by handle.

Reminders use an explicit UTC offset for the selected date. A scheduled reminder appears under Account → Notifications when due. Completing, cancelling or dismissing a reminder removes it from the due list. Archiving a contact pauses its reminders until it is restored. Contact or account deletion removes the associated reminders and identity observations.
