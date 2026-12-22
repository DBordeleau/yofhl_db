const EVENING_REFRESH_TIMES = ['20:00', '21:00', '22:00', '23:00'] as const;
// The overnight refresh is one UTC job all year: 4 a.m. Eastern in winter, 5 a.m. in summer. Late games have ended by
// then, and so has a week that finished that night (Fantrax ends its weeks at 3:59 a.m. Eastern).
const OVERNIGHT_REFRESH_SLOT = '09:00';
// Every slot is on the hour: Vercel Hobby runs a job at any point in its scheduled UTC hour, so one set for the half
// hour could arrive before its time.
const UTC_REFRESH_SLOTS = ['00:00', '01:00', '02:00', '03:00', '04:00', OVERNIGHT_REFRESH_SLOT] as const;

// The evening's daily UTC jobs cover both Eastern offsets. The one that doesn't apply does no refresh work.
export function scheduledRefreshTime(slot: string | null, now: number): string | null {
    if (!UTC_REFRESH_SLOTS.some(value => value === slot)) return null;
    const [hour, minute] = slot!.split(':').map(Number);
    const scheduled = new Date(now);
    scheduled.setUTCHours(hour, minute, 0, 0);
    if (scheduled.getTime() > now) scheduled.setUTCDate(scheduled.getUTCDate() - 1);
    // Hobby jobs may arrive during the following hour. Evaluate the scheduled time, not arrival time.
    if (now - scheduled.getTime() >= 60 * 60 * 1000) return null;
    const eastern = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(scheduled);
    return slot === OVERNIGHT_REFRESH_SLOT || EVENING_REFRESH_TIMES.some(value => value === eastern) ? eastern : null;
}
