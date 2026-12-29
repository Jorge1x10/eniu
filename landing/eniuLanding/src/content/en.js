// Site content in English. Mirrors the shape of `es.js` exactly — if you add a
// key there, add it here too; the shape test in `content/content.test.js`
// fails otherwise.
//
// This is written as English copy, not as a translation of the Spanish: the
// headlines and the rhythm are chosen to land in English, so the two files
// read as siblings rather than as an original and its echo.
//
// Prices are in USD because the Stripe price behind them carries a USD
// currency option (price_1U8KMMQpR9prNqbY3Re90J6t: 129.00 MXN by default,
// 10.00 USD). Checkout picks the currency from the customer's location, so if
// that option is ever removed this page has to go back to MXN the same day —
// quoting a figure the checkout will not honour is the one thing to avoid.

export default {
  code: 'en',
  label: 'English',
  shortLabel: 'EN',

  paths: {
    home: '/en',
    onboarding: '/en/getting-started',
    support: '/en/support',
    terms: '/en/terms',
    privacy: '/en/privacy',
  },

  meta: {
    home: 'Eniu — Digital menu, orders and register for your restaurant',
    onboarding: 'Getting started with Eniu — How it works',
    support: 'Support — Eniu',
    terms: 'Terms and conditions — Eniu',
    privacy: 'Privacy notice — Eniu',
  },

  nav: {
    brandLabel: 'Eniu, home',
    openMenu: 'Open menu',
    mainNav: 'Main navigation',
    cta: 'Create my menu',
    links: [
      ['#beneficios', 'Benefits'],
      ['#como-funciona', 'How it works'],
      ['#pro', 'Eniu Pro'],
      ['#planes', 'Pricing'],
      ['onboarding', 'Getting started'],
    ],
    languageLabel: 'Language',
    switchTo: 'Leer en español',
  },

  hero: {
    eyebrow: 'Digital menu, orders and register for your restaurant',
    title: ['From the menu on the table ', 'to the end-of-day report.'],
    lead: 'Publish your QR menu for free. When you want to take orders, Eniu Pro carries them from the table to the kitchen, helps you take payment and hands you the day\'s cash report.',
    primaryCta: 'Create my free menu',
    secondaryCta: 'Meet Eniu Pro',
    noteStrong: 'No card required.',
    note: 'The menu is free; Pro is $23 USD a month.',
    visualLabel: 'A digital menu in Eniu and the kitchen ticket it sends',
    phone: {
      kicker: 'NEIGHBORHOOD KITCHEN',
      name: 'Casa Nopal',
      categories: ['Favorites', 'Starters', 'Mains'],
      dishes: [
        { name: 'Birria tacos', text: 'Onion, cilantro and house consommé.', price: '$145' },
        { name: 'Nopal salad', text: 'Fresh cheese, tomato and avocado.', price: '$110' },
      ],
    },
    ticket: {
      label: 'Kitchen ticket printed in the kitchen',
      business: 'CASA NOPAL',
      title: 'Kitchen ticket',
      table: 'Table 4',
      time: '1:42 PM',
      items: [
        ['2', 'Birria tacos'],
        ['1', 'Nopal salad'],
        ['2', 'Hibiscus water'],
      ],
      note: 'No onion on the tacos',
      station: 'Hot line',
      footer: 'Ordered from the table QR',
    },
  },

  trust: {
    label: 'Key benefits',
    items: [
      'QR menu',
      'Orders from the table',
      'Tickets in the kitchen',
      'Payments with tips',
      'End-of-day cash report',
      'No app to download',
    ],
  },

  features: {
    eyebrow: 'Everything you need',
    title: ['Less back and forth.', 'More service.'],
    intro: 'Eniu brings together the essentials so your menu works for your business, every single day.',
    items: [
      { number: '01', title: 'A menu worth reading', text: 'Lay out categories, prices and photos in something your guests can actually navigate.' },
      { number: '02', title: 'Changes in seconds', text: 'Update dishes, availability or prices without reprinting a single sheet.' },
      { number: '03', title: 'Numbers you can use', text: 'Find out which dishes your guests linger on, and make better calls for your business.' },
    ],
  },

  steps: {
    eyebrow: 'Start today',
    title: ['From nothing to published in ', 'three steps.'],
    lead: 'No technical background needed. If you can use your phone, you can use Eniu.',
    primaryCta: 'Create my menu',
    secondaryCta: 'Read the full guide',
    items: [
      ['Set up your business', 'Sign up and add the essentials about your restaurant.'],
      ['Design your menu', 'Load your dishes and pick a template that looks like your brand.'],
      ['Share your QR code', 'Put it on tables, the counter and social. Changes show up instantly.'],
    ],
  },

  pro: {
    eyebrow: 'Eniu Pro',
    title: ['Your whole service, ', 'in one place.'],
    lead: 'For restaurants that already take orders. Guests order from their table, the kitchen gets the ticket, and you take payment and close the day without a notebook.',
    price: '23',
    unit: 'USD per month',
    priceNote: 'Includes everything in Essential.',
    cta: 'Get Pro',
    secondaryCta: 'Compare plans',
    stepsLabel: 'How an order travels with Eniu Pro',
    steps: [
      {
        key: 'order',
        title: 'Guests order',
        text: 'They scan their table\'s QR code, build their order and send it. Takeout and delivery orders come in too.',
        card: { heading: 'New order', meta: 'Table 4 · 1 min ago', lines: [['2', 'Birria tacos'], ['1', 'Nopal salad'], ['2', 'Hibiscus water']], total: '$470', action: 'Accept' },
      },
      {
        key: 'kitchen',
        title: 'The kitchen gets the ticket',
        text: 'It prints on your receipt printer, over Bluetooth or from the computer, or shows on screen. Each station sees only its part.',
        card: { heading: 'Preparing', meta: 'Hot line', lines: [['2', 'Birria tacos'], ['1', 'Nopal salad']], total: '', action: 'Ready' },
      },
      {
        key: 'payment',
        title: 'You take payment without mistakes',
        text: 'Cash, card or transfer, with tips and more than one method on the same bill.',
        card: { heading: 'Charge Table 4', meta: 'Bill closed', lines: [['Cash', '$300'], ['Card', '$170'], ['Tip', '$50']], total: '$520', action: 'Paid' },
      },
      {
        key: 'close',
        title: 'You close the day with your report',
        text: 'A cash report with money in, money out and the difference. Sales, orders and best sellers by day and by hour.',
        card: { heading: 'Today\'s report', meta: 'Register closed at 11:10 PM', lines: [['Sales', '$8,420'], ['Orders', '37'], ['Average ticket', '$228']], total: '', action: 'Print report' },
      },
    ],
    extrasTitle: 'Also in Pro',
    extras: [
      'New-order alerts in the app and the dashboard',
      'Tables with their own QR code and bill',
      'Kitchen tickets split by station',
      'Your own drivers for delivery orders',
    ],
    menuOnly: 'With Pro you can also use Eniu as a menu only: switch orders off whenever you like and back on from Settings.',
  },

  demo: {
    eyebrow: 'Try it without signing up',
    title: ['Edit this menu', 'the way you would in Eniu.'],
    intro: 'Change names, prices, categories and design. It is the same flow you will use in your dashboard, with the preview updating as you type.',
    editorLabel: 'Sample menu editor',
    tabs: [['menu', 'Menu'], ['productos', 'Dishes'], ['diseno', 'Design']],
    fields: {
      businessName: 'Business name',
      menuName: 'Menu name',
      description: 'Description',
      categories: 'Categories',
      addCategory: '+ Add category',
      categoryNameLabel: (name) => `Name of the ${name} category`,
      remove: (name) => `Delete ${name}`,
      counter: (count, limit) => `${count} of ${limit} dishes`,
      counterPlan: 'Basic plan',
      addProduct: '+ Add dish',
      atLimit: 'You have hit the Basic plan limit. ',
      atLimitLink: 'Essential makes it unlimited.',
      unnamed: 'Unnamed',
      noPrice: 'No price',
      available: 'Available',
      soldOut: 'Sold out',
      done: 'Done',
      edit: 'Edit',
      name: 'Name',
      price: 'Price (USD)',
      category: 'Category',
      noCategory: 'No category',
      photo: 'Photo',
      changePhoto: 'Change photo',
      template: 'Template',
      font: 'Font',
      colors: 'Colors',
      colorPicker: (label) => `${label} picker`,
      coverAndProducts: 'Cover and dishes',
      showCover: 'Show cover',
      showProductImages: 'Show dish photos',
      paidTag: 'Essential',
    },
    templates: {
      modern: { name: 'Modern', description: 'Visual cards and rounded navigation.' },
      minimal: { name: 'Minimal', description: 'Quick to read, clean rows, barely any shadow.' },
      elegant: { name: 'Elegant', description: 'Editorial layout with more room to breathe.' },
      bold: { name: 'Bold', description: 'Strong blocks and heavy borders.' },
    },
    colors: {
      background_color: 'Background color',
      primary_color: 'Primary color',
      accent_color: 'Accent color',
      text_color: 'Text color',
    },
    note: 'Changes show up instantly, exactly like in Eniu. This demo saves nothing.',
    reset: 'Reset demo',
    preview: {
      label: 'Preview of the sample menu',
      navLabel: 'Menu categories',
      all: 'All',
      other: 'Other',
      fallbackBusiness: 'Your business',
      fallbackMenu: 'Your menu',
      askPrice: 'Ask us',
      empty: 'Your dishes will show up here once you add them.',
      badge: 'Menu built with ENIU',
      caption: 'This is what your guests see when they scan the QR code.',
      cta: 'Create my free menu',
    },
    // The demo is the visitor's own menu, not Eniu's bill: an American
    // restaurateur prices dishes in dollars, so the sample does too.
    locale: 'en-US',
    currency: 'USD',
    seed: {
      businessName: 'Casa Nopal',
      menuName: 'House menu',
      menuDescription: 'Neighborhood cooking with seasonal ingredients.',
      newCategory: 'New category',
      newProduct: 'New dish',
      categories: ['Starters', 'Mains', 'Desserts'],
      products: [
        { name: 'Guacamole and totopos', description: 'Avocado, cilantro, serrano and lime.', price: '9' },
        { name: 'Tortilla soup', description: 'Tomato broth, pasilla chile and fresh cheese.', price: '11' },
        { name: 'Birria tacos', description: 'Onion, cilantro and house consommé.', price: '14' },
        { name: 'Green enchiladas', description: 'Chicken, cream and grated cheese.', price: '13' },
        { name: 'Vanilla flan', description: 'Grandma’s recipe, with caramel.', price: '7' },
        { name: 'Café de olla', description: 'Cinnamon and raw cane sugar.', price: '4' },
      ],
    },
  },

  pricing: {
    eyebrow: 'Plans and pricing',
    title: ['Start free.', 'Pay when your business ', 'needs it.'],
    intro: 'Three plans, no fine print. Basic publishes your menu today, Essential makes it yours and Pro adds orders, kitchen tickets and the register.',
    badge: 'For taking orders',
    currencyNote: 'Shown in USD. You are billed in your local currency where available. Cancel anytime.',
    footPrefix: 'Not sure what each plan covers? ',
    footLink: 'See how Eniu works, step by step',
    plans: [
      {
        key: 'free',
        tag: 'Basic plan',
        name: 'Free',
        price: '0',
        unit: 'USD\nto get started',
        pitch: 'Everything you need to publish your first digital menu and share it today.',
        features: [
          '1 business',
          '1 digital menu',
          'Up to 40 dishes',
          'A photo for every dish',
          'QR code and public link',
          '3 templates and 5 fonts',
          'Promotions to spotlight dishes',
          'Visits from the last 7 days',
        ],
        note: 'Your menu shows the “Menu made with ENIU” badge.',
        cta: 'Create my free menu',
        featured: false,
      },
      {
        key: 'essential',
        tag: 'Essential plan',
        name: 'Essential',
        price: '10',
        unit: 'USD\nper month',
        pitch: 'So your menu looks like your brand and you know what guests look at.',
        inherits: 'Everything in Basic, plus:',
        features: [
          'Up to 3 businesses',
          '5 menus per business',
          'Unlimited dishes',
          'Every template and font',
          'Cover, background and splash screen',
          'Full stats: most-viewed dishes and where guests come from',
          'No Eniu badge',
        ],
        note: 'Menu only: no orders or register.',
        cta: 'Get Essential',
        featured: false,
      },
      {
        key: 'pro',
        tag: 'Pro plan',
        name: 'Pro',
        price: '23',
        unit: 'USD\nper month',
        pitch: 'For restaurants that take orders and want their register in order.',
        inherits: 'Everything in Essential, plus:',
        features: [
          'Orders from the table, with a QR code per table',
          'Takeout and delivery orders',
          'Kitchen tickets printed or on screen, by station',
          'Register: payments, tips, cash moves and reports',
          'Order and sales stats',
          'New-order alerts',
        ],
        note: 'You can switch orders off and use it as a menu only.',
        cta: 'Get Pro',
        featured: true,
      },
    ],
  },

  social: {
    eyebrow: 'The Eniu community',
    title: ['Follow along and see ', 'what is coming.'],
    lead: 'We are setting up our channels: ideas for your menu, product news, and the businesses already using Eniu.',
    soon: 'Soon',
    soonTitle: 'We will share this profile very soon',
  },

  finalCta: {
    eyebrow: 'Your next table is already waiting',
    title: ['Make choosing part', 'of the experience.'],
    lead: 'Start with your free menu and add Eniu Pro when you want to take orders.',
    cta: 'Create my free menu',
  },

  footer: {
    blurb: 'Digital menu, orders and register for restaurants that want to grow. Publish your menu in minutes.',
    productTitle: 'Product',
    contactTitle: 'Contact',
    benefits: 'Benefits',
    howItWorks: 'How it works',
    pricing: 'Plans and pricing',
    onboarding: 'Getting started',
    support: 'Support and help',
    createMenu: 'Create my menu',
    rights: 'Eniu. Made in Mexico.',
    terms: 'Terms and conditions',
    privacy: 'Privacy notice',
  },

  onboarding: {
    eyebrow: 'Getting started',
    title: ['Your menu published, ', 'step by step.'],
    lead: 'Here is how Eniu works end to end: from creating your account to sharing your QR code and seeing what your guests order most.',
    primaryCta: 'Get started',
    secondaryCta: 'Compare plans',
    chips: [
      ['6', 'steps'],
      ['~12', 'minutes'],
      ['0', 'technical know-how'],
    ],
    guideEyebrow: 'The full guide',
    guideTitle: ['From idea to table', 'in six steps.'],
    faqEyebrow: 'Frequently asked questions',
    faqTitle: ['What almost everyone', 'asks first.'],
    finalEyebrow: 'Now you know how it works',
    finalTitle: ['All that is left', 'is your first menu.'],
    finalLead: 'Create your account and publish your menu today. The Basic plan is free.',
    finalCta: 'Create my free menu',
    steps: [
      {
        art: 'ob-1',
        title: 'Create your account',
        minutes: '1 min',
        text: 'Sign up with your email and a password. We do not ask for a card to get started: the Basic plan is free from day one.',
        points: ['Email and password', 'No credit card', 'Straight into the dashboard'],
      },
      {
        art: 'ob-2',
        title: 'Add your business',
        minutes: '2 min',
        text: 'Name your business and add what your guests will see: phone, WhatsApp, address, currency and time zone.',
        points: ['Name and description', 'Contact and location', 'Currency and hours'],
      },
      {
        art: 'ob-3',
        title: 'Build your menu',
        minutes: '5 min',
        text: 'Create the categories on your menu and add each dish with its photo, description and price. Reorder them whenever you like.',
        points: ['Categories your way', 'Dishes with photo and price', 'Mark something sold out in one tap'],
      },
      {
        art: 'ob-4',
        title: 'Make it yours',
        minutes: '3 min',
        text: 'Pick a template and a font, and on the Essential plan add a cover, your own background and a splash screen so it feels like your place.',
        points: ['Templates and fonts', 'Cover and background', 'Live preview'],
      },
      {
        art: 'ob-5',
        title: 'Publish and share your QR',
        minutes: '1 min',
        text: 'Publish the menu and get its public link and QR code. Print it for the tables or share it on social.',
        points: ['A stable public link', 'QR ready to print', 'Changes visible instantly'],
      },
      {
        art: 'ob-6',
        title: 'Measure and adjust',
        minutes: 'Ongoing',
        text: 'On the Essential plan you can see which dishes your guests look at most. Adjust prices, photos and order based on what they actually want.',
        points: ['Views of your menu', 'Most-viewed dishes', 'Decisions backed by data'],
      },
    ],
    faq: [
      ['Do I need to download anything?', 'No. Your guests open your menu in their browser when they scan the QR code, and you manage everything from the web dashboard or the Eniu app.'],
      ['Can I change my menu after printing the QR code?', 'Yes. The QR code always points to the same link, so you can change dishes, photos and prices as often as you like without reprinting anything.'],
      ['What happens if I change plans?', 'Your content stays exactly as it is. If you move to a smaller plan the paid features switch off, and they come back when you reactivate it. Leaving Pro switches orders off; your past cash reports stay.'],
      ['Can I have more than one business?', 'The Basic plan covers one business. Essential and Pro allow up to three, each with its own menus.'],
      ['Do I need Pro to have my menu?', 'No. The menu works on Basic and Essential. Pro is for taking orders, sending tickets to the kitchen and running the register.'],
    ],
  },

  support: {
    title: 'Support',
    lead: 'We run Eniu closely and we answer every email. If something is not working, or you cannot find how to do something, write to us and we will get back to you.',
    writeUs: 'Write to us',
    responseTime: 'Response time',
    responseTimeValue: 'One to two business days',
    languages: 'We answer in',
    languagesValue: 'English and Spanish, Mexico City time',
    answers: [
      {
        question: 'I want to delete my account',
        answer: 'You can do it yourself, without asking us. In the app, from Settings → Delete account. On the web dashboard, from Settings → Security. Your businesses, menus, dishes and photos are deleted, and published menus stop being available. If you have an active subscription it is cancelled before anything is deleted. This cannot be undone.',
      },
      {
        question: 'I forgot my password',
        answer: 'On the sign-in screen tap “Forgot your password?” and we will email a link to the address you signed up with. The link expires after fifteen minutes. If you signed in with Google or Apple there is no password to recover: use the same button you signed up with.',
      },
      {
        question: 'I changed my menu and still see the old one',
        answer: 'Changes publish instantly, but your guests’ browsers may hold on to the previous version for a few seconds. Reload the page. If the menu comes up empty or says it is unavailable, check that it is still published on the publication screen.',
      },
      {
        question: 'I changed plans and lost features',
        answer: 'When you move to a smaller plan, whatever it does not include switches off: from Essential, the cover, the background, the splash screen and the stats; from Pro, orders, tables and the register. Nothing is deleted, and your past cash reports stay. The moment you reactivate the plan, everything comes back the way you left it.',
      },
      {
        question: 'I want to cancel my subscription',
        answer: 'From the web dashboard, under Settings → Billing, you can open the payments portal and cancel there. You keep access until the end of the period you already paid for.',
      },
      {
        question: 'I found a menu that should not be published',
        answer: 'Write to us with the menu link and what is wrong with it. We take down illegal or fraudulent content and anything that infringes third-party rights, and we suspend accounts that publish it repeatedly.',
      },
    ],
    footPrefix: 'Just starting out? The full walkthrough is in ',
    footOnboarding: 'getting started',
    footMiddle: '. You can also read the ',
    footTerms: 'terms and conditions',
    footAnd: ' and the ',
    footPrivacy: 'privacy notice',
    footSuffix: '.',
  },

  measurement: {
    label: 'Ad measurement',
    notice: 'We use Meta cookies to learn which ads bring us visits.',
    more: 'What is sent',
    decline: 'Don’t measure me',
    accept: 'Got it',
    isOn: 'Measurement is on in this browser.',
    isOff: 'Measurement is off in this browser.',
    turnOff: 'Stop measuring my visits',
    turnOn: 'Allow measurement',
    notMeasured: 'We are not measuring your visit in this browser.',
  },

  legal: {
    updatedLabel: 'Last updated:',
    // Eniu opera desde México y sus documentos legales se redactaron en
    // español. La traducción se ofrece para que se entienda, no para
    // sustituirla: decirlo evita que alguien invoque un matiz de la versión
    // en inglés que el original no dice.
    referenceNotice:
      'This English text is provided for your convenience. The Spanish version is the binding one; if the two differ, the Spanish version prevails.',
  },
}
