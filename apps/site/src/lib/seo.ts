// Розмітка для Google та ШІ-пошуку (JSON-LD, schema.org) — для головної, магазину й сторінки товару.
// Перевірка: https://search.google.com/test/rich-results та https://validator.schema.org/
import { SITE_URL, business, geo, links, map } from '../config/site';
import type { Plant, StatusId } from './data';
import type { FaqItem } from '../data/faq';

const id = (name: string) => `${SITE_URL}/#${name}`;
const abs = (path: string) => new URL(path, SITE_URL).href;

const availability: Record<StatusId, string> = {
  in_stock: 'https://schema.org/InStock',
  low: 'https://schema.org/LimitedAvailability',
  preorder: 'https://schema.org/PreOrder',
};

interface Options {
  description: string;
  image: string; // абсолютна адреса фото (Open Graph)
  products: Plant[];
  faq: FaqItem[];
}

export function homeJsonLd({ description, image, products, faq }: Options) {
  const sameAs = [links.instagram, links.facebook].filter((l) => l.startsWith('http'));
  const { manager, owner } = business.phones;

  const store = {
    '@type': 'GardenStore', // підтип LocalBusiness
    '@id': id('business'),
    name: business.name,
    description,
    url: `${SITE_URL}/`,
    logo: abs('/logo/yaremiia-logo.svg'),
    image,
    telephone: manager.tel,
    email: business.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: business.postal.streetAddress,
      addressLocality: business.postal.addressLocality,
      addressRegion: business.postal.addressRegion, // район — у видимій адресі на сторінці
      addressCountry: business.postal.addressCountry,
    },
    geo: { '@type': 'GeoCoordinates', latitude: geo.lat, longitude: geo.lng },
    hasMap: map.route,
    // Дні тижня ще уточнюються — поки щодня.
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
        opens: '08:00',
        closes: '23:59',
      },
    ],
    priceRange: '₴',
    currenciesAccepted: 'UAH',
    // paymentAccepted — додати, коли власник уточнить способи оплати (не вигадуємо).
    areaServed: [
      {
        // безкоштовна доставка в радіусі 10 км
        '@type': 'GeoCircle',
        geoMidpoint: { '@type': 'GeoCoordinates', latitude: geo.lat, longitude: geo.lng },
        geoRadius: 10000,
      },
      { '@type': 'Country', name: 'Україна' }, // поштою: Нова пошта, Укрпошта
    ],
    contactPoint: [
      { '@type': 'ContactPoint', telephone: manager.tel, contactType: 'sales', availableLanguage: 'uk' },
      { '@type': 'ContactPoint', telephone: owner.tel, contactType: 'customer service', availableLanguage: 'uk' },
    ],
    parentOrganization: { '@id': id('organization') },
    ...(sameAs.length ? { sameAs } : {}),
  };

  const organization = {
    '@type': 'Organization',
    '@id': id('organization'),
    name: business.name,
    url: `${SITE_URL}/`,
    logo: abs('/logo/yaremiia-logo.svg'),
    email: business.email,
    telephone: manager.tel,
    ...(sameAs.length ? { sameAs } : {}),
  };

  const website = {
    '@type': 'WebSite',
    '@id': id('website'),
    name: business.name,
    url: `${SITE_URL}/`,
    inLanguage: 'uk',
    publisher: { '@id': id('organization') },
  };

  // «Популярне зараз» — лише товари з реальною ціною.
  const priced = products.filter((p) => p.priceFrom != null);
  const itemList = priced.length
    ? {
        '@type': 'ItemList',
        '@id': id('popular'),
        name: 'Популярне зараз',
        itemListElement: priced.map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'Product',
            name: p.name,
            ...(p.shortDescription ? { description: p.shortDescription } : {}),
            ...(p.photo ? { image: abs(p.photo.src800) } : {}),
            category: p.categoryName,
            brand: { '@id': id('organization') },
            offers: {
              // «від … грн» — найменша ціна серед розмірів
              '@type': 'AggregateOffer',
              lowPrice: p.priceFrom,
              priceCurrency: 'UAH',
              availability: availability[p.status],
              seller: { '@id': id('business') },
            },
          },
        })),
      }
    : null;

  const faqPage = faq.length
    ? {
        '@type': 'FAQPage',
        '@id': id('faq'),
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      }
    : null;

  return {
    '@context': 'https://schema.org',
    '@graph': [store, organization, website, itemList, faqPage].filter(Boolean),
  };
}

/* ───── Магазин (/shop/...) ───── */

interface ShopOptions {
  path: string; // канонічний шлях сторінки
  title: string;
  description: string;
  crumbs: { name: string; href: string }[];
  /** Товари цієї сторінки (у порядку показу). У список потрапляють лише ті, що мають ціну. */
  products: Plant[];
}

export function shopJsonLd({ path, title, description, crumbs, products }: ShopOptions) {
  const url = abs(path);
  const priced = products.filter((p) => p.priceFrom != null);
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: abs(c.href),
    })),
  };
  const itemList = priced.length
    ? {
        '@type': 'ItemList',
        '@id': `${url}#items`,
        numberOfItems: priced.length,
        itemListElement: priced.map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          item: {
            '@type': 'Product',
            name: p.name,
            ...(p.shortDescription ? { description: p.shortDescription } : {}),
            ...(p.photo ? { image: abs(p.photo.src800) } : {}),
            category: p.categoryName,
            brand: { '@id': id('organization') },
            offers: {
              '@type': 'AggregateOffer',
              lowPrice: p.priceFrom,
              priceCurrency: 'UAH',
              availability: availability[p.status],
              seller: { '@id': id('business') },
            },
          },
        })),
      }
    : null;
  const page = {
    '@type': 'CollectionPage',
    '@id': `${url}#page`,
    url,
    name: title,
    description,
    inLanguage: 'uk',
    isPartOf: { '@id': id('website') },
    publisher: { '@id': id('organization') },
    breadcrumb: { '@id': `${url}#breadcrumb` },
    ...(itemList ? { mainEntity: { '@id': `${url}#items` } } : {}),
  };
  return { '@context': 'https://schema.org', '@graph': [page, breadcrumb, itemList].filter(Boolean) };
}

/* ───── Сторінка товару (/tovar/<slug>) ───── */

interface ProductOptions {
  plant: Plant;
  path: string;
  title: string;
  description: string;
  crumbs: { name: string; href: string }[];
}

/**
 * Product + BreadcrumbList. Пропозиція — лише з реальними цінами: один розмір з ціною — Offer,
 * кілька — AggregateOffer. Без цін (передзамовлення «Ціна навесні») — без offers.
 * Відгуків і рейтингу немає — не вигадуємо. Продавець — GardenStore з головної (@id).
 */
export function productJsonLd({ plant: p, path, title, description, crumbs }: ProductOptions) {
  const url = abs(path);
  const prices = p.sizes.map((s) => s.price).filter((x): x is number => x != null);
  const seller = { '@id': id('business') };
  const offers = !prices.length
    ? null
    : prices.length === 1
      ? {
          '@type': 'Offer',
          url,
          price: prices[0],
          priceCurrency: 'UAH',
          availability: availability[p.status],
          seller,
        }
      : {
          '@type': 'AggregateOffer',
          url,
          lowPrice: Math.min(...prices),
          highPrice: Math.max(...prices),
          offerCount: prices.length,
          priceCurrency: 'UAH',
          availability: availability[p.status],
          seller,
        };
  const product = {
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.name,
    url,
    sku: p.slug,
    category: p.categoryName,
    description: p.shortDescription || description,
    ...(p.photos.length ? { image: p.photos.map((ph) => abs(ph.src1600)) } : {}),
    ...(offers ? { offers } : {}),
  };
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.href) })),
  };
  const page = {
    '@type': 'ItemPage',
    '@id': `${url}#page`,
    url,
    name: title,
    description,
    inLanguage: 'uk',
    isPartOf: { '@id': id('website') },
    breadcrumb: { '@id': `${url}#breadcrumb` },
    mainEntity: { '@id': `${url}#product` },
  };
  return { '@context': 'https://schema.org', '@graph': [page, product, breadcrumb] };
}
