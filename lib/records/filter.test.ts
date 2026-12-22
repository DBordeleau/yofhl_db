import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRecordFilter, recordFilterQuery } from './filter';

const query = (address: string) => recordFilterQuery(parseRecordFilter(new URLSearchParams(address)), 'weekly');

test('addresses that name no filter, or only the default matchup format, use the unfiltered record book', () => {
    for (const address of ['', 'category=players&record=player-season', 'category=matchups&format=weekly', 'team=five&position=X&stat=fights']) {
        assert.equal(query(address), '', address);
    }
});

test('a filter has one query, whatever the order of its address and whichever record is open', () => {
    assert.equal(query('stat=goals&category=players&position=LW'), 'position=LW&stat=goals');
    assert.equal(query('position=LW&record=player-season-goals&stat=goals'), 'position=LW&stat=goals');
    assert.equal(query('format=biweekly&team=5'), 'team=5&format=biweekly');
});
