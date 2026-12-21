// Fantrax's public API (`/fxea/general`), as the Fantrax client and the rivalry history export read it. Every request
// to it is made here, since each one needs the API key. The website API (`/fxpa/req`, leaders.ts) takes no key and is
// never sent it. Free of Next imports so scripts can use it.
import { seasonYearFromFantrax } from './season';

/** Fantrax requires a User-Agent that identifies the program */
const USER_AGENT = 'fantasy-league-site/1.0';

/** the API key as the environment has it now, or undefined when it is unset or empty */
const apiKey = () => process.env.FANTRAX_API_KEY?.trim() || undefined;

/** a request's URL without the API key, for anything that records where a response came from */
export const withoutApiKey = (url: string) => url.replace(/[?&]apiKey=[^&]*/, '');

/**
 * One public API answer. Rejects on a failed request, and on the error Fantrax sends with a 200 status, such as for a
 * missing API key. Messages name the endpoint, never the URL, which carries the key.
 */
export async function fantraxApi<T>(endpoint: string, parameters: Record<string, string>,
    { fetcher, timeoutMs = 12000 }: { fetcher: (input: string, init?: RequestInit) => Promise<Response>; timeoutMs?: number }): Promise<T> {
    const key = apiKey();
    const query = new URLSearchParams({ ...parameters, ...(key ? { apiKey: key } : {}) });
    const response = await fetcher(`https://www.fantrax.com/fxea/general/${endpoint}?${query}`, {
        headers: { 'User-Agent': USER_AGENT }, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`Fantrax ${endpoint} returned ${response.status}`);
    const body = await response.json();
    if (body?.error) {
        const message = String(body.error.message ?? (typeof body.error === 'string' ? body.error : JSON.stringify(body.error)));
        throw new Error(`Fantrax ${endpoint}: ${key ? message.replaceAll(key, '[API key]') : message}`);
    }
    return body;
}

/** getLeagueInfo as the rest of the site reads it: its start year becomes the season year */
export const readLeagueInfo = <T extends { seasonYear: number }>(info: T): T => ({ ...info, seasonYear: seasonYearFromFantrax(info.seasonYear) });
