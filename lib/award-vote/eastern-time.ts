// Free of server imports, so client components can use it.
const easternFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

/** an award vote's ISO time as owners read it, "Fri, Jun 18, 7:00 PM", for the caller to add the zone */
export const easternTime = (iso: string) => easternFormat.format(new Date(iso));
