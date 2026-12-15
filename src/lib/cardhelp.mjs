// What each card fact means, shown in the "i" box next to its label (Oded's decision A2, 2026-12-08: a key line above
// the cards plus an "i" box on every label, opened by hover, tap or keyboard). One entry per label per page; the Finder
// component fails the build if a card shows a label with no entry here. Plain definitions only: no vendor claim, no
// compliance verdict.
export const DOT_KEY = {
  yes: 'yes, stated on the pages we read',
  no: 'no, or it works against you',
  extra: 'partly, or with a catch',
  unknown: 'not stated on the pages we read',
  info: 'no mark: a plain fact, not a yes or no',
};
export const BAR_HELP = "The bar compares cost at the call number you picked. Full width is the highest estimate on this page; solid is this card's lowest estimate; stripes run up to its highest estimate.";

const TRIAL = 'Whether the service offers a free trial, and for how long.';
const BAA = 'Business Associate Agreement, a contract used under HIPAA. Shows whether the service\'s own pages mention one; we do not judge compliance.';

export const HELP = {
  'remote-virtual-receptionist': {
    'Where they are based': "Where the service says the people answering your calls are based, from its own pages.",
    'Where they work': 'Whether the service says its receptionists work from home, in an office or in call centers.',
    'Where it hires': "Where the service's careers pages say it hires receptionists.",
  },
  'after-hours-answering-service': {
    'Who answers at night': "Whether people or an AI pick up overnight, from the service's own pages.",
    'Holidays': 'What the service says about answering on public holidays.',
    'Night and holiday fees': 'Whether the service says nights, weekends or holidays cost more than daytime calls.',
    'After hours only': 'Whether the service says how to use it only while your office is closed.',
  },
  'contractor-answering-service': {
    'Spam and short calls': 'Whether the service says robocalls, sales calls or very short calls stay off your bill, or says it bills them.',
    'Booking': 'Whether the service says it books appointments, and whether it says it books estimates or site visits.',
    'Trade software': 'Which of seven contractor tools the service names: AccuLynx, JobNimbus, PestPac, FieldRoutes, GorillaDesk, LMN and Aspire.',
    'Trade pages': 'Which of the four trades (electricians, roofers, landscapers, pest control) have their own page among the service\'s own service or industry pages.',
  },
  'medical-answering-service': {
    'BAA': BAA,
    'Urgent calls': 'How the service says urgent patient calls reach your on-call doctor or nurse.',
    'Patient messages': 'How the service says messages with patient details reach your practice.',
  },
  'dental-answering-service': {
    'BAA': BAA,
    'Dental software': 'Which of Dentrix, Eaglesoft and Open Dental the service names.',
    'After-hours emergencies': 'Whether the service says how it handles urgent patient calls outside office hours.',
  },
  'emergency-answering-service': {
    'Reaches you by': 'How the service gets an urgent call or message to you: transfer, text, email, app and so on.',
    'If no one answers': 'What the service says it does when you or your on-call contact do not pick up.',
    'Dispatch on': 'Which of its plans include emergency dispatch.',
    'Transferred calls': 'How the service bills the time or attempts spent putting a call through to you.',
  },
  'hvac-answering-service': {
    'Change plan size': 'Whether you can move to a bigger or smaller plan as your busy and quiet seasons change.',
    'Unused minutes or calls carry over': 'Whether minutes or calls you do not use in a quiet month roll into the next month.',
  },
  'legal-intake-service': {
    'Conflict checks': "Whether the service's legal page says it runs conflict checks on callers.",
    "Software makers' lists": 'Whether Clio, MyCase and Lawmatics list the service on their own integration pages, for the tools the service names.',
    'Spanish or other languages': 'Whether the service states it answers in Spanish or other languages.',
    'Legal focus': "Whether the service's legal page says it works only with law firms, or that its staff are legal-trained.",
  },
  'plumbing-answering-service': {
    'Emergency dispatch': 'Whether the service\'s site describes how it handles emergency calls or reaches your on-call person.',
    'Job software named': 'Which job-management tools (such as ServiceTitan, Housecall Pro or Jobber) the service names.',
    'Free trial': TRIAL,
  },
  'property-management-answering-service': {
    'Property software': 'Which of Yardi, AppFolio, Buildium and Rent Manager the service names.',
    'Emergency calls': 'Whether the service says how it handles urgent maintenance calls from tenants.',
    'Leasing calls': 'Whether the service says it handles calls from people asking about renting.',
  },
  'best-small-business-answering-service': {
    'Free trial': TRIAL,
    'Contract': 'What the service says about contract length or cancelling.',
    'Spanish': 'Whether Spanish is included, costs extra, or is not named.',
  },
  'best-ai-receptionist': {
    'Own staff as backup': 'Whether the service says its own people can step in when the AI cannot handle a call.',
    'Languages': 'Whether the service states the languages it answers in, and whether Spanish is among them.',
    'BAA': BAA,
    'Over the limit': 'What happens when you use up your plan: an overage rate, a bigger plan, credit packs, or calls stop.',
  },
  'ai-receptionist-vs-human-receptionist': {
    'Services priced': 'How many services the price range on this card is built from.',
    'Who answers': 'Who picks up your calls with this option.',
    'Basis': 'Where the in-house cost comes from: US Bureau of Labor Statistics (BLS) pay and benefits figures.',
  },
};

// What a card's own answer means for the reader (Oded A2, 2026-12-08: "one line per answer, picked from the data").
// One line per label per mark; plain-fact rows ('info') map their text. The Finder fails the build when a card shows
// a label + mark with no line here. Lines restate the mark in plain words; the card text beside them carries the detail.
const ASK = (what, where = 'On the pages we read, it') => `${where} does not say ${what}; ask before you sign up.`;
const TRIAL_M = { yes: 'You can try it free first; the text gives the length where the service states it.', no: 'No free trial; the text says what it offers instead.', unknown: ASK('whether there is a free trial') };
const BAA_M = {
  yes: 'Its own pages mention a BAA. Ask for it in writing before patient calls go through it.',
  unknown: 'We found no statement on its pages that it signs a BAA. Ask before any patient call goes through it.',
  no: 'Its own pages say it is not HIPAA compliant. Check this before using it for patient calls.',
};
const OVER_M = {
  'Extra use is charged at a set rate': 'When you use up your plan, extra use is charged at a set rate.',
  'You are moved up to a bigger plan': 'When you use up your plan, you are moved to a bigger plan.',
  'You buy more credit packs': 'When you run out, you buy more credit packs.',
  'Calls stop until you top up': 'When you use up your plan, calls stop until you top up.',
};
const WHO_M = { 'AI': 'An AI answers your calls.', "The service's staff": 'People working for the answering service answer your calls.', 'A full-time employee': 'Someone you hire answers your calls.' };

export const MEANING = {
  'remote-virtual-receptionist': {
    'Where they are based': { yes: 'It says its receptionists are based in the US or, at most, elsewhere in North America; the text says which.', extra: 'Part of its team, or some calls, are outside the US; the text says when.', unknown: ASK('where its receptionists are based') },
    'Where they work': { info: (t) => (/job board/i.test(t) ? 'Its job board lists at least one work-from-home role; that does not say every receptionist works from home.' : /most jobs/i.test(t) ? 'It says most of its receptionist jobs are done from home.' : /home/i.test(t) ? 'It says its receptionists work from home.' : /office/i.test(t) ? 'It says its receptionists work together in its office.' : 'It says it runs call centers.'), unknown: ASK('whether its receptionists work from home or an office') },
    'Where it hires': { info: () => 'Where it recruits, from its own careers or about page or the job board it links to.', unknown: 'Its pages we read do not say where it hires receptionists.' },
  },
  'after-hours-answering-service': {
    'Who answers at night': { yes: 'It says people answer at any hour; the text says where that differs overnight.', extra: 'Someone answers at night, with a catch; the text says which (an AI, or people only in set hours).' },
    'Holidays': { yes: 'It says it answers on holidays.', info: 'It mentions holidays but does not say calls are answered on them; the text gives its wording.', extra: 'Holidays come with a catch: a fee, a surcharge or days off; the text says which.', unknown: ASK('whether it answers on holidays') },
    'Night and holiday fees': { yes: 'It says nights, weekends or holidays cost no extra; the text quotes how far that goes.', extra: 'Some after-hours calls can cost more; the text gives the fee where one is published.', unknown: ASK('whether nights, weekends or holidays cost more') },
    'After hours only': { yes: 'It says you can send it only your after-hours calls; the text says how.', unknown: ASK('how to use it only after hours') },
  },
  'contractor-answering-service': {
    'Spam and short calls': { yes: 'Some junk or very short calls stay off your bill or plan; the text says which.', no: 'These calls can end up on your bill; the text says which.', unknown: ASK('whether junk calls are billed') },
    'Booking': { yes: 'It says it books appointments or jobs; the text says what kind.', extra: 'It books appointments, at an extra cost; the text gives the fee.' },
    'Trade software': { yes: 'It names the tools listed; check yours is one of them.', unknown: 'On the pages we read, it names none of these seven tools; ask how jobs would get into your system.' },
    'Trade pages': { yes: 'It has its own pages for the trades listed.', unknown: 'None of its own service or industry pages is for these four trades; at most a general one.' },
  },
  'medical-answering-service': {
    'BAA': BAA_M,
    'Urgent calls': { yes: 'It says how urgent calls reach your on-call clinician; the text says how.', unknown: ASK('how urgent calls reach your on-call clinician') },
    'Patient messages': { yes: 'It says patient messages reach you through its own app, portal or channels; the text says which.', extra: (t) => (/fax/i.test(t) ? 'Its terms allow messages by plain email, text or fax if you ask for it; the text says so.' : 'It names more than one route, such as SMS or email, without saying which is secure; the text lists them.'), info: (t) => (/portal/i.test(t) ? 'It names where you see your messages, without saying that route is secure.' : 'It says patient data is encrypted; it does not name the message route.'), unknown: ASK('how messages with patient details are sent to you') },
  },
  'dental-answering-service': {
    'BAA': BAA_M,
    'Dental software': { yes: 'It names the dental software listed; check yours is one of them.', unknown: 'Its dental page names none of Dentrix, Eaglesoft or Open Dental; ask how it would book into your system.' },
    'After-hours emergencies': { yes: 'It says how it handles urgent patient calls after hours.', extra: 'It passes urgent calls on by your rules but does not decide what is an emergency; you set the rules.', unknown: ASK('how urgent after-hours calls are handled', 'Its dental page') },
  },
  'emergency-answering-service': {
    'Reaches you by': { yes: 'These are the ways it can get an urgent call to you.' },
    'If no one answers': { yes: 'It tries again or calls a backup if you miss the call; the text says how.', unknown: 'On the pages we read, it does not say it tries again if you miss the call; ask what happens to an urgent call you miss.' },
    'Dispatch on': { yes: 'Emergency dispatch is on the plans listed.', extra: 'Dispatch is only on some plans; make sure yours has it.', unknown: ASK('which plans include dispatch') },
    'Transferred calls': { yes: 'Transferred calls are billed per call, not by the minute.', extra: 'Putting a call through to you adds time or money to your bill; the text says how.', unknown: ASK('how transferred calls are billed') },
  },
  'hvac-answering-service': {
    'Change plan size': { yes: 'You can move to a bigger or smaller plan as the season changes.', extra: 'You can move up; moving down is not stated, so ask before a quiet season.', no: 'It publishes one plan, so there is no published smaller or bigger plan; ask about pricing for other volumes.', unknown: ASK('whether you can change plan size') },
    'Unused minutes or calls carry over': { no: 'Minutes or calls you do not use are lost at the end of each month.', unknown: ASK('whether unused minutes or calls roll over') },
  },
  'legal-intake-service': {
    'Conflict checks': { yes: 'Its legal page says it screens callers for conflicts; ask which records it checks against.', unknown: 'Its legal page does not say it runs conflict checks; ask before you rely on it for them.' },
    "Software makers' lists": { yes: "The software makers' own pages list it for the tools shown as listed.", unknown: "The software makers' own pages do not list it for the tools shown, or it names none to check." },
    'Spanish or other languages': { yes: 'Its site says it answers in Spanish or other languages.', unknown: ASK('which languages it answers in', 'Its legal page') },
    'Legal focus': { yes: 'Its legal page says it works only with law firms, or that its staff are legal-trained; the text says which.', unknown: 'Its legal page does not say it serves law firms only or that its staff are legal-trained.' },
  },
  'plumbing-answering-service': {
    'Emergency dispatch': { yes: 'Its site describes how it handles emergency calls or reaches your on-call person; the proof table quotes it.', unknown: 'It does not describe emergency dispatch on the pages we read; ask before you rely on it at night.' },
    'Job software named': { yes: 'It names these tools; check yours is one of them.', unknown: 'On the pages we read, it names no job software; ask how jobs would get into your system.' },
    'Free trial': TRIAL_M,
  },
  'property-management-answering-service': {
    'Property software': { yes: 'It names the property software listed; check yours is one of them.', unknown: 'Its property-management page names none of Yardi, AppFolio, Buildium or Rent Manager; ask how it would log calls.' },
    'Emergency calls': { yes: 'It says how it handles urgent tenant calls.', extra: 'It passes urgent calls on by your rules but does not decide what is urgent or send anyone.', unknown: ASK('how urgent tenant calls are handled', 'Its property-management page') },
    'Leasing calls': { yes: 'Its property-management page says it handles calls from people asking about renting.', unknown: 'Its property-management page does not say it handles leasing calls.' },
  },
  'best-small-business-answering-service': {
    'Free trial': TRIAL_M,
    'Contract': { yes: 'It says you can leave without a long contract; check the notice period before you sign.', no: 'Its terms set a minimum period before you can leave; the text gives the length.', unknown: ASK('how long you are tied in') },
    'Spanish': { yes: 'Spanish is offered; the text gives the terms where stated.', extra: 'Spanish costs extra; the text gives the price.', unknown: 'Spanish is not named; ask if your callers need it.' },
  },
  'best-ai-receptionist': {
    'Own staff as backup': { yes: "Real people from the service can take over when the AI can't handle a call.", no: "The service says there is no human answering service behind it; the AI hands calls to your own team.", unknown: "On the pages we read, it does not say a person can step in; plan for calls the AI can't handle." },
    'Languages': { yes: 'It answers in English and Spanish.', extra: 'It says how many languages it answers in but does not name Spanish; ask if you need Spanish.', unknown: ASK('which languages it answers in') },
    'BAA': BAA_M,
    'Over the limit': { info: (t) => OVER_M[t] },
  },
  'ai-receptionist-vs-human-receptionist': {
    'Services priced': { info: (t) => `The range on this card covers ${parseInt(t, 10)} services' published prices.` },
    'Who answers': { info: (t) => WHO_M[t] },
    'Basis': { info: () => 'The in-house cost uses US Bureau of Labor Statistics pay and benefits data.' },
  },
};
export function meaningOf(slug, label, s, text) {
  const m = MEANING[slug]?.[label]?.[s];
  const line = typeof m === 'function' ? m(String(text)) : m;
  if (!line) throw new Error(`cardhelp: no meaning for "${label}" [${s}] "${text}" on ${slug}`);
  return line;
}
