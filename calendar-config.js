// Traveler Ai calendar sync (calsync.js). Empty: the Google and Outlook connections show "Coming soon" and nothing is sent.
// To turn them on, put in the public client ids (they are meant to be public; no secret goes here):
//  google: an OAuth client id of type "Web application" from the Google Cloud console, with the Google Calendar API turned
//          on, this site's address as an authorised JavaScript origin, and the scopes calendar.app.created and
//          calendar.events.readonly on its consent screen.
//  microsoft: an app (client) id from Microsoft Entra "App registrations", for accounts in any organisation and personal
//          Microsoft accounts, with a "Single-page application" redirect URI of this site's auth.html and the delegated
//          Microsoft Graph permission Calendars.ReadWrite.
window.TA_CALENDAR = { google: '', microsoft: '' };
