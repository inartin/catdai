import { normalizeLanguage } from './language.js';

const sourceCopy = {
  ro: {
    intro: 'Explorează anunțurile de vânzare și închiriere publicate în Monitorul Oficial al Republicii Moldova.',
    name: 'Monitorul Oficial',
    guideName: 'Monitorul Oficial',
    label: 'Sursă',
    description: 'Publicația Republicii Moldova în care apar legile, hotărârile și anunțurile publice. De aici provin anunțurile de licitație de pe CatDai.',
  },
  ru: {
    intro: 'Объявления о продаже и аренде недвижимости из Официального монитора Республики Молдова.',
    name: 'Официальный монитор',
    guideName: 'Официальный монитор Республики Молдова',
    label: 'Источник',
    description: 'Государственное издание, где публикуют законы, постановления и публичные объявления. Отсюда CatDai берёт объявления о торгах.',
  },
  en: {
    intro: 'Explore property sales and leases announced in the Official Gazette of the Republic of Moldova.',
    name: 'Official Gazette',
    guideName: 'Moldova’s Official Gazette (Monitorul Oficial)',
    label: 'Source',
    description: 'Moldova publishes laws, government decisions and public notices here. It’s the source of the auction notices on CatDai.',
  },
};

// Only the entitlement-checked auction endpoint sends this attribution to the browser.
export function getAuctionSource(lang) {
  return { ...sourceCopy[normalizeLanguage(lang)], url: 'https://monitorul.gov.md/', logo: '/brands/monitorul-oficial.svg' };
}
