# Traveler Ai account service (Supabase)

Optional sign-in, cloud-kept travel profiles and logs, friends, trip sharing, assignments, invites, activity votes and
expense splits. The site works the same without it; `account-config.js` names the project.

| Migration | What it adds |
| --- | --- |
| `20261206100000_profiles.sql` | Travel profiles (many per account, each with its own handle, cards, privacy levels and mi/km), friendships between profiles, admins |
| `20261206100100_trips.sql` | The log (`ta_records`: trips, legs, items, reminders, checks, wishes, settings), trip members, assignments, invites, the access log, guards and row-level security, typed views `ta_trips` / `ta_legs` / `ta_items` |
| `20261206100150_trip_functions.sql` | Sync (`ta_sync_push` / `ta_sync_pull`), sharing and assignment by handle, a traveller's trips by their privacy levels, invites, the owner's access report, download and delete my data |
| `20261206100300_avatars.sql` | Profile picture bucket, each account writing only to its own folder |
| `20261206100400_votes_splits.sql` | Activity votes for everyone on a trip, paybacks (`settles`), `ta_trip_balances` |

Rules kept by the database, not the page:

- Every stored row names a travel profile.
- A record is seen only by its owner, the people on its trip, and the profiles it is assigned to. Editors may add journeys, items, checks, reminders and paybacks to a shared trip; viewers may only read and vote.
- Another traveller sees a profile's friend card and past trips only once friends, and upcoming trips only as destination and month, by the levels the profile chose (Public, Friends, Only me).
- Passport, ID and payment card numbers are refused (key names and a Luhn check on 13 to 19 digit numbers), as are carbon figures.
- An older copy never overwrites a newer edit; deletes are kept as tombstones so every device learns of them.

`functions/trip-invite` emails invite links through Resend (secret `RESEND_API_KEY`).

Test locally with plain PostgreSQL: load `tests/local-stand-in.sql`, then the migrations (all but the avatars one), then
`tests/rules-test.sql`, which signs in as six travellers and tries what each must and must not be able to do.
