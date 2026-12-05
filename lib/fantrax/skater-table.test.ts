import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCategoryPage } from './skater-table';

// One page of Fantrax's skater table, as the record book's category export and the season sync read it.
function page() {
    return {
        displayedView: 'STATS', displayedPosOrGroup: 'HOCKEY_SKATING', displayedStatusOrTeam: 'ALL',
        displayedSeasonOrProjection: { name: '2023-24 Reg Season - YTD', code: 'SEASON_31h_YEAR_TO_DATE', timeframeTypeCode: 'YEAR_TO_DATE' },
        paginatedResultSet: { pageNumber: 1, totalNumResults: 2, totalNumPages: 1 },
        tableHeader: { cells: ['G', 'A', 'SOG', 'Hit', 'Blk', 'GP'].map(shortName => ({ shortName })) },
        statsTable: [
            { scorer: { scorerId: 'a' }, cells: ['69', '38', '369', '85', '93', '81'].map(content => ({ content })) },
            { scorer: { scorerId: 'b' }, cells: ['-', '-', '-', '-', '-', '-'].map(content => ({ content })) },
        ],
    };
}

test('category imports retain actual counts and exclude players without appearances', () => {
    const result = parseCategoryPage(page(), 2024, 1);
    assert.deepEqual(result.players, [{ id: 'a', year: 2024, goals: 69, assists: 38, shots: 369, hits: 85, blocks: 93 }]);
    assert.deepEqual(result.allIds, ['a', 'b']);
});
