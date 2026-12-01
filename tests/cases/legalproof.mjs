// src/lib/legalproof.mjs: the page #8 asset gate (decisions D43 A1, D44 A1, D45 A1) on hand-made rows, plus the live data file.
const P = await import('../../src/lib/legalproof.mjs');

const q = { url: 'https://v.example/', quote: 'words', date: '2026-12-01' };
const silent = { status: 'not_stated', sources: [] };
const intake = { status: 'stated', sources: [q] };
const row = (o = {}) => ({ vendor: 'V', pages: ['https://v.example/'], intake, conflict: silent, software: { status: 'not_stated', names: [], sources: [] }, bilingual: silent, staff: silent, ...o });
const list = (o = {}) => ({ software: 'Clio', name: 'C', url: 'https://c.example/', date: '2026-12-01', status: 'read', checked_for: [], listed: [], ...o });
const data = (vendors, lists = [list()]) => ({ software_names: ['Clio', 'MyCase', 'Filevine'], official_lists: lists, vendors });

export const legalproof = {
  name: 'legalproof',
  async run({ check }) {
    const stated = { status: 'stated', sources: [q] };
    const g1 = P.legalGate(data([row({ conflict: stated }), row({ bilingual: stated })]));
    check('gate: 4 of 8 cells stated passes (half)', g1.checked === 4 && g1.total === 8 && g1.pass, JSON.stringify(g1));
    const g2 = P.legalGate(data([row(), row()]));
    check('gate: silence is not counted (2 of 8 fails)', g2.checked === 2 && !g2.pass, JSON.stringify(g2));
    const g3 = P.legalGate(data([row({ intake: { status: 'stated', sources: [] } })]));
    check('gate: "stated" without a quote does not count', g3.checked === 0, JSON.stringify(g3));
    const named = { status: 'named', names: ['Clio'], sources: [q] };
    check('problems: named software not checked on its maker list is a problem', P.legalProblems(data([row({ software: named })])).some((x) => /not checked on the Clio list/.test(x)));
    check('problems: named software checked on its maker list passes', P.legalProblems(data([row({ software: named })], [list({ checked_for: ['V'] })])).length === 0);
    check('problems: a list that checks a vendor not naming its software is a problem', P.legalProblems(data([row()], [list({ checked_for: ['V'] })])).some((x) => /does not name Clio/.test(x)));
    check('problems: missing date is a problem', P.legalProblems(data([row({ conflict: { status: 'stated', sources: [{ url: 'u', quote: 'w' }] } })])).length === 1);
    check('problems: unknown software name is a problem', P.legalProblems(data([row({ software: { status: 'named', names: ['Curve'], sources: [q] } })])).some((x) => /software name Curve/.test(x)));
    check('problems: bad staff status is a problem', P.legalProblems(data([row({ staff: { status: 'expert', sources: [q] } })])).some((x) => /staff status/.test(x)));
    const fv = { status: 'named', names: ['Clio', 'Filevine'], sources: [q] };
    check('uncheckedNames: software with no maker list is reported', P.uncheckedNames('V', data([row({ software: fv })], [list({ checked_for: ['V'] })])).join() === 'Filevine');
    check('listedOn', P.listedOn('V', data([row()], [list({ listed: [{ vendor: 'V', url: 'u' }] })])).join() === 'Clio');
    const live = P.legalGate();
    check(`live data: asset gate passes (${live.checked} of ${live.total})`, live.pass);
    check('live data: every quote has url, words and date', P.legalProblems().length === 0, P.legalProblems().join('; '));
  },
};
