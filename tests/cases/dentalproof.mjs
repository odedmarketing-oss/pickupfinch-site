// src/lib/dentalproof.mjs: the page #7 asset gate (decisions D34 A1, D36 A1) on hand-made rows, plus the live data file.
const P = await import('../../src/lib/dentalproof.mjs');

const q = { url: 'https://v.example/', quote: 'words', date: '2026-11-30' };
const silent = { status: 'not_stated', names: [], sources: [] };
const notFound = { status: 'not_found', sources: [] };
const row = (o = {}) => ({ vendor: 'V', pages: ['https://v.example/'], hipaa: silent, baa: notFound, software: silent, emergency: silent, ...o });
const list = (o = {}) => ({ software: 'Dentrix', name: 'D', url: 'https://d.example/', date: '2026-11-30', status: 'read', checked_for: [], listed: [], ...o });
const data = (vendors, lists = [list()]) => ({ software_names: ['Dentrix', 'Eaglesoft', 'Open Dental'], hhs: q, official_lists: lists, vendors });

export const dentalproof = {
  name: 'dentalproof',
  async run({ check }) {
    const stated = { status: 'stated', sources: [q] };
    const g1 = P.dentalGate(data([row({ hipaa: stated, baa: stated }), row({ hipaa: stated, emergency: stated })]));
    check('gate: 4 of 8 cells stated passes (half)', g1.checked === 4 && g1.total === 8 && g1.pass, JSON.stringify(g1));
    const g2 = P.dentalGate(data([row({ hipaa: stated }), row()]));
    check('gate: silence and "not found" are not counted (1 of 8 fails)', g2.checked === 1 && !g2.pass, JSON.stringify(g2));
    const g3 = P.dentalGate(data([row({ baa: { status: 'stated', sources: [] } })]));
    check('gate: "stated" without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const named = { status: 'named', names: ['Dentrix'], sources: [q] };
    check('problems: named software not checked on its maker list is a problem', P.dentalProblems(data([row({ software: named })])).some((x) => /not checked on the Dentrix list/.test(x)));
    check('problems: named software checked on its maker list passes', P.dentalProblems(data([row({ software: named })], [list({ checked_for: ['V'] })])).length === 0);
    check('problems: missing date is a problem', P.dentalProblems(data([row({ hipaa: { status: 'stated', sources: [{ url: 'u', quote: 'w' }] } })])).length === 1);
    check('problems: unknown software name is a problem', P.dentalProblems(data([row({ software: { status: 'named', names: ['Curve'], sources: [q] } })])).some((x) => /software name Curve/.test(x)));
    check('listedOn and unreadable lists', P.listedOn('V', data([row()], [list({ listed: [{ vendor: 'V', quote: 'V' }] })])).join() === 'Dentrix' && P.unreadableLists(data([row()], [list({ status: 'not_readable' })])).length === 1);
    const live = P.dentalGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', P.dentalProblems().length === 0, P.dentalProblems().join('; '));
  },
};
