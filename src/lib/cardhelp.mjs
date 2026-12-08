// What each card fact means, shown in the "i" box next to its label (Oded's decision A2, 2026-12-08: a key line above
// the cards plus an "i" box on every label, opened by hover, tap or keyboard). One entry per label per page; the Finder
// component fails the build if a card shows a label with no entry here. Plain definitions only: no vendor claim, no
// compliance verdict.
export const DOT_KEY = {
  yes: 'yes, the service says it does or offers this',
  no: 'no, or it works against you',
  extra: 'partly, or with a catch',
  unknown: 'not stated on the pages we read',
  info: 'no mark: a plain fact, not a yes or no',
};
export const BAR_HELP = "The bar compares cost at the call number you picked. Full width is the highest estimate on this page; solid is this card's lowest estimate; stripes run up to its highest estimate.";

const TRIAL = 'Whether the service offers a free trial, and for how long.';
const BAA = 'Business Associate Agreement, a contract used under HIPAA. Shows whether the service\'s own pages mention one; we do not judge compliance.';

export const HELP = {
  'contractor-answering-service': {
    'Spam and short calls': 'Whether the service says robocalls, sales calls or very short calls stay off your bill, or says it bills them.',
    'Booking': 'Whether the service books jobs into your calendar, and whether it says it books estimates or site visits.',
    'Trade software': 'Which of seven contractor tools the service names: AccuLynx, JobNimbus, PestPac, FieldRoutes, GorillaDesk, LMN and Aspire.',
    'Trade pages': 'Which of the four trades (electricians, roofers, landscapers, pest control) have their own page among the service\'s own service or industry pages.',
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
    'Unused minutes carry over': 'Whether minutes you do not use in a quiet month roll into the next month.',
  },
  'legal-intake-service': {
    'Conflict checks': 'Whether the service says it screens new callers for conflicts of interest with your existing clients.',
    "Software makers' lists": 'Whether Clio, MyCase and Lawmatics list the service on their own integration pages, for the tools the service names.',
    'Spanish or other languages': 'Whether the service states it answers in Spanish or other languages.',
    'Legal focus': 'Whether the service says it works only with law firms, or that its staff are legal-trained.',
  },
  'plumbing-answering-service': {
    'Emergency dispatch': 'Whether the service\'s site describes sending urgent calls to your on-call plumber.',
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
