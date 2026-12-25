// Pages for the services this shop really offers. Each has its own content; a
// page about a kind of card (`needs`) is kept out of search results until
// enough cards in the catalogue are tagged that way, so it is never an empty
// promise. Existing addresses are unchanged.

const P = (p) => Object.freeze(p);
export const SERVICE_PAGES = Object.freeze([
  P({
    slug: 'wedding-cards-in-gondia', group: 'wedding', label: 'Wedding cards in Gondia', blurb: 'See, compare and shortlist cards by number and price.',
    title: 'Wedding Cards in Gondia: Designs and Prices', h1: 'Wedding cards in Gondia',
    description: 'Compare wedding cards by price per card, shortlist them with your family and see samples at our Gondia showroom. Wording in Hindi, Marathi and English.',
    lead: 'Every card in our catalogue has a number and a price per card. Shortlist the ones you like, share the list with your family, and see the samples at our showroom in Krishnapura Ward.',
    filter: { category: 'wedding-cards' }, showPrices: true,
    sections: [
      { h: 'How to choose', items: ['Start with your budget per card. Printing, design and packing are added on top, and the estimate on each card shows them separately.', 'Count invitations, not guests. One card usually goes to one household. Add a few extra for late additions and keepsakes.', 'Decide how many functions to print. More functions may need an extra insert, which changes the price.', 'Pick two or three cards before you visit, so the time at the showroom goes into comparing paper and print.'] },
      { h: 'What to bring to the showroom', items: ['Names of the couple and both families, spelt the way you want them printed', 'Date, time and full address of each function', 'The number of cards you need', 'The date you need them in hand'] },
    ],
    faqs: [
      { q: 'Can I see samples before I order?', a: 'Yes. Visit the showroom from Monday to Saturday, 10 am to 8 pm. If you send us your shortlist first, we can keep those samples ready.' },
      { q: 'Can I ask for a card I saw somewhere else?', a: 'Yes. Send us a photo or the number printed on the card and we will tell you if we can get it.' },
    ],
    related: ['wedding-card-printing-gondia', 'budget-wedding-cards', 'premium-wedding-cards'],
  }),
  P({
    slug: 'wedding-card-printing-gondia', group: 'wedding', label: 'Wedding invitation printing', blurb: 'Wording, proof, printing and packing, step by step.',
    title: 'Wedding Card Printing in Gondia', h1: 'Wedding invitation printing in Gondia',
    description: 'Wedding invitation printing in Gondia with a proof before we print. Send your wording in Hindi, Marathi or English and get a quotation on WhatsApp.',
    lead: 'We set your wording, send you a proof, and print only after you approve it. Traditional and modern invitation styles, with names, dates and venues in the language your family prefers.',
    filter: { category: 'wedding-cards' },
    sections: [
      { h: 'From wording to finished cards', steps: ['Choose a card by its number, here or at the showroom.', 'Send the wording: names, families, functions, dates, times and addresses.', 'We send a proof. Check every spelling, date and phone number.', 'Approve it, and we print, fold and pack the cards.'] },
      { h: 'Check these on the proof', items: ['Spelling of every name, in the script it is printed in', 'The day of the week matches the date', 'Venue address and any landmark guests will look for', 'RSVP names and phone numbers', 'The order in which family elders are listed'] },
      { h: 'Finishes to ask about', items: ['Textured papers and special finishes', 'Laser-cut invitations', 'Printed envelopes and guest names'] },
    ],
    faqs: [
      { q: 'Can I order personalised wedding invitations in Gondia?', a: 'Yes. Send us your wedding details, the card number and the quantity for the printing options.' },
      { q: 'Do you offer premium or laser-cut cards?', a: 'Yes. Availability, price and time depend on the design and quantity, so please confirm before ordering.' },
      { q: 'Where is the printing shop?', a: 'Krishnapura Ward, in front of Santoshi Mata Mandir, Gondia, Maharashtra 441601.' },
    ],
    related: ['marathi-wedding-cards', 'hindi-wedding-cards', 'wedding-invitation-pdf'],
  }),
  P({
    slug: 'marathi-wedding-cards', group: 'wedding', label: 'Marathi wedding cards', blurb: 'Lagna patrika wording and what to include.',
    title: 'Marathi Wedding Cards (Lagna Patrika) with Wording', h1: 'Marathi wedding cards', lang: 'mr', titleNative: 'लग्नपत्रिका',
    description: 'Marathi wedding card printing in Gondia. What a lagna patrika usually includes, words for each function, and how we check your Marathi wording before printing.',
    lead: 'A lagna patrika has its own order and its own words. Send us your text in Marathi, or give us the details and we will set them out for you to check.',
    filter: { category: 'wedding-cards', language: 'marathi' }, fallback: { category: 'wedding-cards' },
    sections: [
      { h: 'What a lagna patrika usually includes', items: ['An opening line to Shri Ganesh or your kuldaivat', 'The couple, with चि. (Chi.) before the groom’s name and चि. सौ. कां. before the bride’s', 'Parents and grandparents of both sides', 'Muhurt: date, day and exact time', 'Lagna sthal: the venue with a landmark', 'Names of family members inviting the guests'] },
      { h: 'Words for the functions', terms: [['साखरपुडा', 'Sakharpuda, engagement'], ['हळद', 'Halad, haldi ceremony'], ['मेहंदी', 'Mehendi'], ['सीमांत पूजन', 'Seemant pujan, welcoming the groom’s side'], ['विवाह', 'Vivah, the wedding'], ['स्वागत समारंभ', 'Swagat samarambh, reception']] },
      { h: 'Sending us Marathi text', items: ['Type it in Unicode (the normal phone keyboard) and send it on WhatsApp. It prints exactly as typed.', 'A clear photo of handwritten text also works. We type it and send it back for checking.', 'Joint letters such as क्ष, ज्ञ, श्र and रु are worth a second look on the proof.'] },
    ],
    faqs: [
      { q: 'Can one card have both Marathi and English?', a: 'Yes. Many families print Marathi on one insert and English on the other. Tell us how many of each you need.' },
      { q: 'Can any card be printed in Marathi?', a: 'Yes, as long as the wording fits the insert. If it is long we will suggest an extra insert or a larger card.' },
    ],
    related: ['hindi-wedding-cards', 'wedding-card-printing-gondia', 'wedding-invitation-pdf'],
  }),
  P({
    slug: 'hindi-wedding-cards', group: 'wedding', label: 'Hindi wedding cards', blurb: 'Shubh vivah wording and what to include.',
    title: 'Hindi Wedding Cards with Wording Ideas', h1: 'Hindi wedding cards', lang: 'hi', titleNative: 'शुभ विवाह निमंत्रण',
    description: 'Hindi wedding card printing in Gondia. What to include in a Hindi invitation, words for each function, and a proof to check before printing.',
    lead: 'Send your wording in Hindi, or give us the names, dates and functions and we will set the invitation out for you to check.',
    filter: { category: 'wedding-cards', language: 'hindi' }, fallback: { category: 'wedding-cards' },
    sections: [
      { h: 'What a Hindi invitation usually includes', items: ['An opening shlok or a line to Shri Ganesh', 'The couple, with चि. before the groom’s name and आयु. or सौ. कां. before the bride’s', 'Names of parents and grandparents', 'Each function with its date, day and time', 'The venue with a landmark', 'दर्शनाभिलाषी and उत्तरापेक्षी: who is inviting, and who to call'] },
      { h: 'Words for the functions', terms: [['सगाई', 'Sagai, engagement'], ['हल्दी', 'Haldi'], ['मेहंदी', 'Mehendi'], ['महिला संगीत', 'Mahila sangeet'], ['बारात प्रस्थान', 'Baraat prasthan, the procession leaves'], ['पाणिग्रहण संस्कार', 'Panigrahan sanskar, the wedding'], ['प्रीतिभोज', 'Pritibhoj, reception dinner'], ['विदाई', 'Vidai']] },
      { h: 'Sending us Hindi text', items: ['Type it on your phone’s Hindi keyboard and send it on WhatsApp.', 'If you have an old card you like, send a photo and tell us what to change.', 'Check matras and half letters on the proof. Those are the mistakes people miss.'] },
    ],
    faqs: [
      { q: 'Can the card have Hindi and English together?', a: 'Yes. You can use one language per insert, or print names in both.' },
      { q: 'Can you write the wording for us?', a: 'Give us the details and the style you like, and we will set out a draft for you to correct.' },
    ],
    related: ['marathi-wedding-cards', 'wedding-card-printing-gondia', 'digital-wedding-invitations'],
  }),
  P({
    slug: 'budget-wedding-cards', group: 'wedding', label: 'Budget wedding cards', blurb: 'Cards under ₹10 each, before printing.',
    title: 'Budget Wedding Cards Under ₹10', h1: 'Budget wedding cards', description: 'Wedding cards under ₹10 each before printing. Simple ways to keep the total down on a large quantity, with an instant estimate for each card.',
    lead: 'These cards cost less than ₹10 each before printing. Open any of them to see the full estimate for your quantity.',
    filter: { category: 'wedding-cards', max: '10', sort: 'price_low' }, needs: 3,
    sections: [
      { h: 'Ways to keep the total down', items: ['Print everything on one insert instead of two or three.', 'Order once. A second small batch costs more per card because design and setting up are charged again.', 'Send a PDF invitation on WhatsApp to distant guests and print cards for close family.', 'Skip envelope printing and write guest names by hand.'] },
      { h: 'Where not to cut', items: ['The proof. A wrong date on 500 cards costs far more than an extra day.', 'A few spare cards. Reprinting ten later is expensive.'] },
    ],
    faqs: [{ q: 'Does the price include printing?', a: 'No. The price shown is for the card. The estimate adds design, printing and packing for your quantity.' }],
    related: ['wedding-cards-in-gondia', 'wedding-invitation-pdf', 'premium-wedding-cards'],
  }),
  P({
    slug: 'premium-wedding-cards', group: 'wedding', label: 'Premium wedding cards', blurb: 'Cards from ₹35 each, before printing.',
    title: 'Premium Wedding Cards', h1: 'Premium wedding cards', description: 'Premium wedding cards from ₹35 each before printing, with extra inserts and special finishes. Compare them here and see samples in Gondia.',
    lead: 'Heavier boards, more inserts and special finishes. These cards start at ₹35 each before printing, and are best judged in the hand.',
    filter: { category: 'wedding-cards', min: '35', sort: 'price_low' }, needs: 3,
    sections: [
      { h: 'What makes a card cost more', items: ['Board thickness and special papers', 'Laser cutting and foil', 'The number of inserts', 'Boxes, tassels, seals and other parts added by hand'] },
      { h: 'Before you decide', items: ['See the sample. Texture and weight do not show in photos.', 'Ask about time. Handwork takes longer than plain printing.', 'Think about posting. Boxes and thick cards need stronger covers and cost more to send.'] },
    ],
    faqs: [{ q: 'Can I mix premium and simple cards?', a: 'Yes. Many families choose a premium card for close relatives and a simpler one, in the same colours, for everyone else.' }],
    related: ['laser-cut-wedding-cards', 'acrylic-wedding-cards', 'wedding-cards-in-gondia'],
  }),
  P({
    slug: 'laser-cut-wedding-cards', group: 'wedding', label: 'Laser-cut wedding cards', blurb: 'Fine cut-work covers and gates.',
    title: 'Laser Cut Wedding Cards', h1: 'Laser-cut wedding cards', description: 'Laser-cut wedding cards from SANJU SK Digital, Gondia. How cut-work cards are made, what to check on a sample, and how to ask for a quotation.',
    lead: 'A laser cuts the pattern through the board, so light and the colour behind it show through.',
    filter: { category: 'wedding-cards', laserCut: '1' }, needs: 3,
    sections: [
      { h: 'What to check on a sample', items: ['Fine parts should not bend when you open and close the card.', 'Look at the edges. Light papers can show a faint brown line from the heat.', 'The wording goes on the insert, not on the cut cover, so check there is room for it.'] },
      { h: 'Good to know', items: ['Cut covers are delicate in the post. Use a stiff envelope.', 'Names or initials can sometimes be cut into the cover. Ask us with your quantity.'] },
    ],
    faqs: [{ q: 'Is there a smallest quantity?', a: 'It depends on the design. Tell us the card number and quantity and we will confirm.' }],
    related: ['premium-wedding-cards', 'acrylic-wedding-cards', 'wedding-card-printing-gondia'],
  }),
  P({
    slug: 'acrylic-wedding-cards', group: 'wedding', label: 'Acrylic wedding cards', blurb: 'Clear and coloured acrylic invitations.',
    title: 'Acrylic Wedding Cards', h1: 'Acrylic wedding cards', description: 'Acrylic wedding invitations from SANJU SK Digital, Gondia. When acrylic suits an invitation, what to prepare and how to ask for a quotation.',
    lead: 'Acrylic invitations are kept, not thrown away. Families usually choose them for close relatives and special guests.',
    filter: { category: 'wedding-cards', acrylic: '1' }, needs: 3,
    sections: [{ h: 'Before you choose acrylic', items: ['Keep the wording short. Clear sheets read best with fewer lines.', 'Acrylic is heavier than paper, so ask about packing if you are posting them.', 'Dark lettering is easier to read than pale lettering on a clear sheet.'] }],
    faqs: [{ q: 'Can I order a small number?', a: 'Tell us how many you need and we will confirm what is possible and the price.' }],
    related: ['premium-wedding-cards', 'laser-cut-wedding-cards', '3d-led-sign-boards-gondia'],
  }),
  P({
    slug: 'hindu-wedding-cards', group: 'wedding', label: 'Hindu wedding cards', blurb: 'Ganesh, kalash and mandap motifs.',
    title: 'Hindu Wedding Cards', h1: 'Hindu wedding cards', description: 'Hindu wedding cards with traditional motifs, wording in Hindi, Marathi or English, and a proof before printing. SANJU SK Digital, Gondia.',
    lead: 'Cards with motifs such as Ganesh, kalash and mandap, with space for each function and the names of both families.',
    filter: { category: 'wedding-cards', tradition: 'hindu' }, needs: 3,
    sections: [{ h: 'Plan the inserts', items: ['Main insert: the couple, both families, muhurt and venue', 'Second insert: haldi, mehendi, sangeet and reception with their own times', 'Third insert, if needed: a map or directions for guests from out of town'] }],
    faqs: [{ q: 'Can you add our kuldaivat’s name or picture?', a: 'Yes. Send us the name, or a clear picture, and we will show it to you on the proof.' }],
    related: ['marathi-wedding-cards', 'hindi-wedding-cards', 'wedding-cards-in-gondia'],
  }),
  P({
    slug: 'digital-wedding-invitations', group: 'digital', label: 'Digital wedding invitations', blurb: 'An invitation website with your details, opened from a link.', designs: '/invitations',
    title: 'Digital Wedding Invitations', h1: 'Digital wedding invitations', description: 'Digital wedding invitations by SK Digital: share a link with your names, functions, venue and photos. Preview the designs and make one your own.',
    lead: 'An invitation your guests open on their phones. Share one link with the names, functions, venue and your photos.',
    sections: [
      { h: 'How it works', steps: ['Choose a design and preview it.', 'Add your names, functions, venue and photos.', 'Send the link to your guests.'] },
      { h: 'Good to know', items: ['Guests do not need to install anything.', 'Features differ from design to design. Check the preview before choosing.', 'You can order printed cards from the same shop.'] },
    ],
    faqs: [{ q: 'Can my guests open it on their phones?', a: 'Yes. The invitations are made for phones first.' }, { q: 'Can I also order printed cards?', a: 'Yes. Many families send the link to everyone and print cards for close family.' }],
    related: ['wedding-invitation-pdf', 'wedding-card-printing-gondia', 'wedding-cards-in-gondia'],
  }),
  P({
    slug: 'wedding-invitation-pdf', group: 'digital', label: 'Wedding invitation PDF', blurb: 'A PDF with your wording, ready to forward on WhatsApp.', designs: '/wedding-pdfs',
    title: 'Wedding Invitation PDF for WhatsApp', h1: 'Wedding invitation PDF', description: 'A wedding invitation as a PDF you can forward on WhatsApp. What to include, how it differs from an invitation website, and how to order.',
    lead: 'One file with your wording, easy to forward and easy to print at home. It looks the same on every phone.',
    sections: [
      { h: 'PDF or invitation website?', items: ['A PDF works without internet once it is downloaded, and older relatives already know how to open one.', 'An invitation website can show maps and photos, and you can correct it after sending.', 'A PDF cannot be changed after you send it, so check the dates twice.'] },
      { h: 'What to send us', items: ['Names, functions, dates, times and addresses', 'The language or languages you want', 'A photo, if you want one in it'] },
    ],
    faqs: [{ q: 'Can the PDF match my printed card?', a: 'Tell us your card number when you order and we will tell you how close we can match the colours and style.' }],
    related: ['digital-wedding-invitations', 'marathi-wedding-cards', 'wedding-card-printing-gondia'],
  }),
  P({
    slug: 'visiting-card-printing-gondia', group: 'other', label: 'Visiting cards', blurb: 'Single or double sided, with your logo and QR code.',
    title: 'Visiting Card Printing in Gondia', h1: 'Visiting card printing in Gondia', description: 'Visiting and business card printing in Gondia. Send your logo and contact details, choose a finish, and approve the layout before printing.',
    lead: 'A visiting card should say who you are and how to reach you at a glance. Send us your details and we will show you the layout before printing.',
    filter: { category: 'visiting-cards' },
    sections: [
      { h: 'What to send', items: ['Business name, your name and what you do', 'Phone, address, email and website', 'Your logo as a PDF, or the largest picture you have', 'The quantity and the date you need them'] },
      { h: 'Layout tips', items: ['One phone number is easier to call than three.', 'Leave space around the logo.', 'A QR code should open WhatsApp or your location, and be at least 2 cm wide.'] },
    ],
    faqs: [{ q: 'Can you design the card for me?', a: 'Yes. Share your logo and details, or a card you like, and we will prepare a layout for you to approve.' }],
    related: ['corporate-gifting-gondia', 'flex-banner-printing-gondia'],
  }),
  P({
    slug: 'flex-banner-printing-gondia', group: 'other', label: 'Flex and banners', blurb: 'Banners, hoardings, backdrops and standees.', icon: '/images/services/flex-banners.svg',
    title: 'Flex Banner Printing in Gondia', h1: 'Flex printing in Gondia', description: 'Flex banners, hoardings, event backdrops, standees and vinyl printing in Gondia. How to send artwork that prints sharp, and how to get a quotation.',
    lead: 'Flex banners, hoardings, standees, vinyl and event backdrops, from one welcome banner to a full set for your shop.',
    sections: [
      { h: 'What we print', items: ['Frontlit and backlit flex', 'Indoor and outdoor banners, hoardings and event backdrops', 'Vinyl and sticker graphics', 'Roll-up stands and promotional standees'] },
      { h: 'Sending artwork', items: ['Send the finished width and height in feet.', 'A PDF or the original design file is best. A WhatsApp photo of a banner is usually too small.', 'Keep words short. A banner on the road is read in a few seconds.', 'Tell us how it will be fixed, so we can allow for eyelets or a frame.'] },
    ],
    faqs: [{ q: 'What file should I send for a large banner?', a: 'Send the final size and a high-resolution PDF or design file. We check text size, bleed and picture quality before printing.' }, { q: 'Can it be ready quickly?', a: 'Tell us your deadline, size and quantity. We confirm a time with the quotation, depending on stock and finishing.' }],
    related: ['3d-led-sign-boards-gondia', 'visiting-card-printing-gondia'],
  }),
  P({
    slug: '3d-led-sign-boards-gondia', group: 'other', label: 'Acrylic and LED sign boards', blurb: 'Channel letters and lit boards for shops and offices.', icon: '/images/services/led-signage.svg',
    title: 'Acrylic Sign Boards and LED Letters in Gondia', h1: 'Acrylic sign boards in Gondia', description: 'Acrylic sign boards, 3D LED channel letters and lit shop signs in Gondia. What to measure, which type to choose, and how to get a quotation.',
    lead: 'Raised acrylic letters, LED channel letters and lit boards for shops, showrooms and offices. Send a photo of your shopfront and its width, and we will suggest what fits.',
    sections: [
      { h: 'Which type suits you', items: ['Acrylic letters without light: neat for offices and well-lit streets', 'LED channel letters: each letter glows, easy to see at night', 'Halo lighting: light falls on the wall behind the letters', 'ACP or panel backing: covers an uneven wall and hides wiring'] },
      { h: 'What to measure', items: ['Width and height of the space, in feet', 'Height of the board from the ground', 'Distance to the nearest electrical point', 'A photo from across the road, in daylight'] },
    ],
    faqs: [{ q: 'What is the difference between acrylic letters and LED channel letters?', a: 'Acrylic letters can be used without light. LED channel letters have lights inside and need wiring.' }, { q: 'Do you install the board?', a: 'Share the location and photos. We will tell you what fitting help is available and include it in the quotation.' }],
    related: ['flex-banner-printing-gondia', 'visiting-card-printing-gondia'],
  }),
  P({
    slug: 'custom-trophies-awards-gondia', group: 'other', label: 'Trophies and mementos', blurb: 'Awards with names and logos for schools and offices.', icon: '/images/services/trophies.svg',
    title: 'Custom Trophies and Awards in Gondia', h1: 'Custom trophies and awards in Gondia', description: 'Trophies, acrylic mementos and recognition awards in Gondia with names and logos, for schools, sports events and companies.',
    lead: 'Trophies, acrylic mementos and awards with the event name, your logo and each winner’s name.',
    sections: [
      { h: 'What you can order', items: ['Acrylic and crystal-look awards', 'Wooden and metal-look mementos and plaques', 'Single pieces or a full set for a ceremony'] },
      { h: 'To avoid mistakes', items: ['Send winners’ names as a typed list, not a photo of handwriting.', 'Send the logo as a PDF or a large picture.', 'Allow time to check the layout. Engraving cannot be corrected.'] },
    ],
    faqs: [{ q: 'Can each trophy have a different name?', a: 'Yes. Send the list of names with the event title and the material you prefer.' }],
    related: ['corporate-gifting-gondia', '3d-led-sign-boards-gondia'],
  }),
  P({
    slug: 'corporate-gifting-gondia', group: 'other', label: 'Corporate gifts and branding', blurb: 'Branded gifts, paper bags, labels and stationery.',
    title: 'Corporate Gifts and Custom Printing in Gondia', h1: 'Corporate gifts and custom printing in Gondia', description: 'Corporate gifts, branded paper bags, labels, stationery and promotional printing in Gondia. Share your brand, quantity and date for a quotation.',
    lead: 'Gifts and printed items that carry your brand, for customers, employees and events.',
    sections: [{ h: 'What we can help with', items: ['Personalised gifts, trophies and acrylic awards', 'Printed paper bags, product labels and stickers', 'Brochures, visiting cards, banners and stationery'] }, { h: 'For a useful quotation, tell us', items: ['Your budget for each gift', 'How many, and whether each needs a name', 'The date of the event'] }],
    faqs: [{ q: 'Are prices and quantities fixed?', a: 'They depend on the product, quantity and personalisation. Ask us for a current quotation.' }],
    related: ['custom-trophies-awards-gondia', 'visiting-card-printing-gondia'],
  }),
]);
const BY_SLUG = new Map(SERVICE_PAGES.map((p) => [p.slug, p]));
export const servicePage = (slug) => BY_SLUG.get(slug) || null;
export const SERVICE_SLUGS = Object.freeze(SERVICE_PAGES.map((p) => p.slug));

/** Old /categories/… addresses, still in search results, to where that content lives now. */
export const CATEGORY_REDIRECTS = Object.freeze({
  'wedding-cards': '/shop/wedding-cards', wedding: '/shop/wedding-cards', 'visiting-cards': '/visiting-card-printing-gondia', 'visiting-card': '/visiting-card-printing-gondia', trophies: '/custom-trophies-awards-gondia', trophy: '/custom-trophies-awards-gondia',
  mementos: '/custom-trophies-awards-gondia', memento: '/custom-trophies-awards-gondia', birthday: '/shop/other-printing', envelopes: '/shop/other-printing', 'id-cards': '/shop/other-printing', icard: '/shop/other-printing', cutouts: '/flex-banner-printing-gondia', cutout: '/flex-banner-printing-gondia', 'name-plates': '/3d-led-sign-boards-gondia',
});

/** May search engines list this page now? */
export function isIndexable(page, countFor) { return !page.needs || countFor(page.filter) >= page.needs; }
