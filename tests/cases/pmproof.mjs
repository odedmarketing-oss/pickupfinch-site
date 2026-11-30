// src/lib/pmproof.mjs: the page #6 asset gate (decision D31 A1) on hand-made rows, plus the live data file.
const P = await import('../../src/lib/pmproof.mjs');

const q = { url: 'https://v.example/', quote: 'words', date: '2026-11-30' };
const silent = { status: 'not_stated', names: [], sources: [] };
const row = (o = {}) => ({ vendor: 'V', page: 'https://v.example/', pms: silent, emergency: silent, leasing: silent, ...o });
const data = (vendors, lists = []) => ({ pms_names: ['AppFolio', 'Buildium', 'Yardi', 'Rent Manager'], official_lists: lists, vendors });

export const pmproof = {
  name: 'pmproof',
  async run({ check }) {
    const stated = { status: 'stated', names: [], sources: [q] };
    const g1 = P.pmGate(data([row({ pms: stated, emergency: stated }), row({ leasing: stated })]));
    check('gate: 3 of 6 cells stated passes (half)', g1.checked === 3 && g1.total === 6 && g1.pass, JSON.stringify(g1));
    const g2 = P.pmGate(data([row({ pms: stated }), row()]));
    check('gate: vendor silence is not counted (1 of 6 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = P.pmGate(data([row({ emergency: { status: 'stated', sources: [] } })]));
    check('gate: "stated" without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const lists = [{ pms: 'Yardi', name: 'Y', url: 'https://y.example/', date: '2026-11-30', listed: [{ vendor: 'V', quote: 'V' }] }];
    check('listedOn: names the PMS whose list carries the vendor', P.listedOn('V', data([row()], lists)).join() === 'Yardi' && P.listedOn('W', data([row()], lists)).length === 0);
    check('problems: missing date is a problem', P.pmProblems(data([row({ pms: { status: 'stated', names: [], sources: [{ url: 'u', quote: 'w' }] } })])).length === 1);
    check('problems: unknown PMS name is a problem', P.pmProblems(data([row({ pms: { status: 'named', names: ['Entrata'], sources: [q] } })])).length === 1);
    check('problems: clean rows pass', P.pmProblems(data([row({ pms: stated })], lists)).length === 0);
    const live = P.pmGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', P.pmProblems().length === 0, P.pmProblems().join('; '));
  },
};
