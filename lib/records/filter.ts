import { PLAYER_STATS, type PlayerStat } from './player-stats';

/** The record book's filters, each only where the address names one. */
export interface RecordFilter { team?: number; position?: string; format?: string; stat?: PlayerStat }

/** Every parameter that changes what the record book shows. `category` and `record` choose among rankings already on the page. */
export const RECORD_PARAMS = ['category', 'record', 'team', 'position', 'format', 'stat'] as const;

export function parseRecordFilter(params: Pick<URLSearchParams, 'get'>): RecordFilter {
    const position = params.get('position') ?? '';
    return {
        team: /^\d+$/.test(params.get('team') ?? '') ? Number(params.get('team')) : undefined,
        position: ['C', 'LW', 'RW', 'D', 'G'].includes(position) ? position : undefined,
        format: params.get('format') ?? undefined,
        stat: PLAYER_STATS.find(stat => stat.id === params.get('stat'))?.id,
    };
}

/** A filter's query, the same for every address that means the same records, and empty for the unfiltered record book. */
export function recordFilterQuery({ team, position, format, stat }: RecordFilter, defaultFormat?: string) {
    const params = new URLSearchParams();
    if (team !== undefined) params.set('team', String(team));
    if (position) params.set('position', position);
    if (format && format !== defaultFormat) params.set('format', format);
    if (stat) params.set('stat', stat);
    return params.toString();
}
