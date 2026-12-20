// src/lib/dates.mjs: the one date rule for H1/title/byline/Prices checked (PR-UX2, Plan LATEST 208b).
const D = await import('../../src/lib/dates.mjs');

export const dates = {
  name: 'dates',
  async run({ check }) {
    const throws = (fn) => { try { fn(); return false; } catch { return true; } };
    check('span inside one month', D.spanText('2026-11-29', '2026-11-30') === 'November 29 to 30, 2026');
    check('span across months', D.spanText('2026-11-30', '2026-12-01') === 'November 30 to December 1, 2026');
    check('span across years', D.spanText('2026-12-31', '2027-01-02') === 'December 31, 2026 to January 2, 2027');
    check('span of one day', D.spanText('2026-12-01', '2026-12-01') === 'December 1, 2026');
    const r = D.pageDates({ priceDates: ['2026-11-30', '2026-11-29'], factDates: ['2026-12-01'], published: '2026-11-30' });
    check('H1 month = month of the latest price check, not of a later terms read', r.checkedMonth === 'November 2026' && r.checkedMonthShort === 'Nov 2026');
    check('Updated = latest date of any value on the page', r.updated === '2026-12-01');
    check('Updated is never earlier than the publish date', D.pageDates({ priceDates: ['2026-11-29'], published: '2026-12-05' }).updated === '2026-12-05');
    check('a month rolls over when prices are re-checked', D.pageDates({ priceDates: ['2026-11-29', '2027-01-03'] }).checkedMonth === 'January 2027');
    check('a page with no price dates fails the build', throws(() => D.pageDates({ priceDates: [] })));
    check('a date that is not YYYY-MM-DD fails the build', throws(() => D.pageDates({ priceDates: ['Nov 30, 2026'] })) && throws(() => D.pageDates({ priceDates: ['2026-11-30'], factDates: ['2026/12/01'] })));
    check('a silence cell shows its own read_on date (S1, Plan 213im-7)', D.silenceDate({ status: 'not_stated', read_on: '2027-01-03' }, '2026-12-01') === '2027-01-03');
    check('a silence cell without read_on keeps its old date', D.silenceDate({ status: 'not_stated' }, '2026-12-01') === '2026-12-01' && D.silenceDate(undefined, '2026-12-01') === '2026-12-01');
    check('a bad read_on fails the build', throws(() => D.silenceDate({ read_on: '03/01/2027' }, '2026-12-01')));
    check('datesIn counts read_on toward Updated', D.datesIn({ x: { status: 'not_stated', read_on: '2027-01-03' } }).join() === '2027-01-03');
    const plan = { checked_on: '2026-12-20', sources: [{ field: 'price', date: '2026-12-10' }, { field: 'bilingual', date: '2026-12-17' }, { field: 'hipaa', date: '2026-12-18' }, { field: 'billing_increment', date: '2026-12-12' }], change_log: [{ field: 'overage_usd_per_minute', date: '2026-12-11' }, { field: 'free_trial', date: '2026-12-19' }] };
    check('cost-input dates skip terms cells and checked_on (Plan 213ip-36)', D.datesOfCostInputs([plan]).sort().join() === '2026-12-10,2026-12-11,2026-12-12');
    check('the full-plan dates still count every term (term pages keep their rule)', D.datesOfPlans([plan]).includes('2026-12-18') && D.datesOfPlans([plan]).includes('2026-12-19'));
    check("'included' and 'service_type' quotes count as cost inputs", D.datesOfCostInputs([{ sources: [{ field: 'included', date: '2026-12-13' }, { field: 'service_type', date: '2026-12-14' }] }]).sort().join() === '2026-12-13,2026-12-14');
    check('a plan with no sources or change log has no cost-input dates', D.datesOfCostInputs([{ checked_on: '2026-12-01' }]).length === 0);
    check('datesIn finds date, updated and checked_on keys at any depth', D.datesIn({ updated: '2026-11-01', a: [{ b: { date: '2026-11-02' } }, { checked_on: '2026-11-03', url: 'x' }] }).sort().join() === '2026-11-01,2026-11-02,2026-11-03');
  },
};
