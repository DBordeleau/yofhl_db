import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { scheduledRefreshTime } from './schedule';

test('six daily UTC jobs produce four evening refreshes and one overnight in summer, winter and on clock-change days, whenever in their hour they arrive', () => {
    const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const crons = config.crons.filter((cron: { path: string }) => cron.path.startsWith('/api/cron/fantrax?'));
    assert.equal(crons.length, 6);
    const overnight = { '2026-10-19': '05:00', '2026-11-01': '04:00', '2026-11-02': '04:00', '2027-01-20': '04:00', '2027-03-14': '05:00', '2027-03-15': '05:00' };
    for (const [day, morning] of Object.entries(overnight)) {
        for (const delay of [0, 59 * 60 * 1000]) {
            const times = crons.flatMap((cron: { path: string; schedule: string }) => {
                const slot = new URL(cron.path, 'https://example.com').searchParams.get('slot')!;
                const [hour, minute] = slot.split(':').map(Number);
                assert.equal(cron.schedule, `${minute} ${hour} * * *`, 'each job runs once per day on Hobby');
                assert.equal(minute, 0, 'Hobby may run a job at any point in its hour, so one set later in the hour could arrive early');
                const result = scheduledRefreshTime(slot, Date.parse(`${day}T${slot}:00Z`) + delay);
                return result ? [result] : [];
            });
            assert.deepEqual(times, ['20:00', '21:00', '22:00', '23:00', morning], `${day}, ${delay}ms late`);
        }
    }
});

test('rejects unknown slots and executions outside the scheduled hour', () => {
    const now = Date.parse('2026-10-19T00:00:00Z');
    for (const slot of [null, '', '20:00', '00:01', '24:00', '0:00']) assert.equal(scheduledRefreshTime(slot, now), null);
    assert.equal(scheduledRefreshTime('00:00', now + 60 * 60 * 1000), null);
    assert.equal(scheduledRefreshTime('01:00', now), null);
});
