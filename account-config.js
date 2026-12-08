// Traveler Ai sign-in (account.js). Empty: sign-in is off and nothing is sent. To turn it on, set the Supabase project's
// address (https://<project>.supabase.co, or the custom domain set up at rollout) and its publishable key, which is meant to be public: what each person may read
// and write is decided by the database's rules (supabase/migrations in this repository).
//
// `vault` (optional): the public half of the owner's key for rewards-program passwords, { id, spki } with spki the key in
// base64 (SPKI, RSA-OAEP). A traveller's browser seals a password to it before it is sent; the private half is kept by the
// owner, off this site and off the service. While it is absent, no Password field is shown and no password is taken.
window.TA_ACCOUNT = { url: 'https://lzfxiuvqdigfzrvkolud.supabase.co', key: 'sb_publishable_u9vDTtr_OQXJDVqpXwCHzQ_GBvfsuxx' };
