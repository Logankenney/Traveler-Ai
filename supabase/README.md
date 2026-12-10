# Traveler Ai account service (Supabase)

Optional sign-in, cloud-kept travel profiles and logs, friends, trip sharing, assignments, invites, activity votes and
expense splits. The site works the same without it; `account-config.js` names the project.

| Migration | What it adds |
| --- | --- |
| `20261206100000_profiles.sql` | Travel profiles (many per account, each with its own handle, cards, privacy levels and mi/km), friendships between profiles, admins |
| `20261206100100_trips.sql` | The log (`ta_records`: trips, legs, items, reminders, checks, wishes, settings), trip members, assignments, invites, the access log, guards and row-level security, typed views `ta_trips` / `ta_legs` / `ta_items` |
| `20261206100120_never_delete.sql` | Nothing is ever deleted: accounts (member key, names) and archive stamps, a trigger refusing DELETE on every table, declines and removals kept as statuses |
| `20261206100150_trip_functions.sql` | Sync (`ta_sync_push` / `ta_sync_pull`), sharing and assignment by handle, a traveller's trips by their privacy levels, invites, the owner's access report, download my data, archive and restore my account |
| `20261206100300_avatars.sql` | Profile picture bucket, each account writing only to its own folder |
| `20261206100400_votes_splits.sql` | Activity votes for everyone on a trip, paybacks (`settles`), `ta_trip_balances` |
| `20261206100500_roster.sql` | The owner's traveller roster and full access log (Excel export from the Access report) |
| `20261206121700_search.sql` | `ta_search_travelers`: find travellers by handle, name, home city, countries, cities, social handles or bio, only through the card the searcher may see |
| `20261206122600_search_names_places.sql` | Search narrowed to name, handle or location, up to four words that must all match ("dana rome"); `ta_search_suggest` type-ahead of names, handles and places from the cards the searcher may see |
| `20261208120000_social_sync.sql` | Instagram post queue for @thetraveler.ai (`ta_social_posts`): the owner queues a post (`ta_social_put`, 20 a day), sees and withdraws it (`ta_social_mine`, `ta_social_withdraw`); Traveler Ai's own computers take it, attach the approval card and write the outcome back (`ta_social_take`, `ta_social_card`, `ta_social_state`, `ta_social_mark`, service role only). A withdrawn post can never be approved or published; nothing is deleted |
| `20261208160000_vote_push.sql` | Vote alerts by web push: each browser's subscription under its account and travel profile (`ta_push_subscribe`, `ta_push_unsubscribe`), one alert per ask (`ta_push_sent`, 30 asks a day), the server's own VAPID key pair (`ta_push_key`), and the devices to alert for an open ask (`ta_push_vote_targets`, `ta_push_result`, service role only). Nothing is deleted: a gone subscription is archived |
| `20261208120100_social_bucket.sql` | Public `social` picture bucket (JPEG, 8 MB), the owner writing only to their own folder |

Rules kept by the database, not the page:

- Every stored row names a travel profile.
- A record is seen only by its owner, the people on its trip, and the profiles it is assigned to. Editors may add journeys, items, checks, reminders and paybacks to a shared trip; viewers may only read and vote.
- Another traveller sees a profile's friend card and past trips only once friends, and upcoming trips only as destination and month, by the levels the profile chose (Public, Friends, Only me).
- Passport, ID and payment card numbers are refused (key names and a Luhn check on 13 to 19 digit numbers), as are carbon figures.
- Nothing is ever deleted. A removed record is a tombstone that keeps its last content; memberships, assignments, votes and friendships are archived or given a status; an account is archived and can be restored.
- An older copy never overwrites a newer edit.
- Passwords are never stored readable (the sign-in provider keeps a one-way hash), so no export can include them.

`functions/trip-invite` emails invite links through Resend (secret `RESEND_API_KEY`).

`functions/vote-push` sends vote alerts by web push (RFC 8291 encryption and RFC 8292 VAPID with WebCrypto, no outside library). It makes its VAPID key pair on its first run and keeps it in `ta_push_key`, so there is no secret to enter. GET gives the public key; POST `{profile, tripId, itemId}` from the trip starter alerts everyone who accepted the trip. Setting: `TA_PUSH_SUBJECT`.

Test locally with plain PostgreSQL: load `tests/local-stand-in.sql`, then the migrations (all but the avatars one), then
`tests/rules-test.sql`, which signs in as six travellers and tries what each must and must not be able to do.
`tests/invite-guard-test.sql` (on a fresh database) checks the invite email limits, the stop link and the signed-in Google gate.
