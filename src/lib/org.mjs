// The publisher in structured data: one source for the home page and the About page (same @id on both).
export const SITE = 'https://pickupfinch.com/';
export const ORGANIZATION = {
  '@type': 'Organization',
  '@id': `${SITE}#organization`,
  name: 'PickupFinch',
  url: SITE,
  logo: `${SITE}icon-192.png`,
  email: 'hello@pickupfinch.com',
  description: 'Comparisons of answering services, virtual receptionists and AI receptionists for US small businesses, built from prices and terms published on each vendor\'s own website.',
  parentOrganization: { '@type': 'Organization', name: 'W2M Limited', address: { '@type': 'PostalAddress', addressCountry: 'HK' } },
};
