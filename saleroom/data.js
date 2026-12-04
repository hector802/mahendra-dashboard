/* Gavel & Lot — mock data (fictional houses, auctions and lots).
   Deterministic: same seed -> same catalogue. Dates are relative to an epoch
   supplied by app.js so the demo always looks current. */
(function (root) {
  'use strict';

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function between(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }

  var LADDER = [[100, 5], [200, 10], [500, 20], [1000, 50], [2000, 100], [5000, 200],
    [10000, 500], [20000, 1000], [50000, 2000], [100000, 5000], [Infinity, 10000]];
  function inc(v) { for (var i = 0; i < LADDER.length; i++) if (v < LADDER[i][0]) return LADDER[i][1]; return 10000; }
  function floorLadder(v) { var s = inc(v); return Math.max(5, Math.floor(v / s) * s); }
  function stepUp(v, n) { for (var i = 0; i < n; i++) v += inc(v); return v; }
  function niceEst(v) {
    var m = v < 100 ? 10 : v < 1000 ? 50 : v < 5000 ? 100 : v < 20000 ? 500 : v < 100000 ? 1000 : 5000;
    return Math.max(m, Math.round(v / m) * m);
  }

  var CATEGORIES = [
    { slug: 'fine-art', name: 'Fine Art', hue: 24, range: [200, 40000], blurb: 'Paintings, drawings and prints from old masters to contemporary.' },
    { slug: 'jewellery-watches', name: 'Jewellery & Watches', hue: 330, range: [150, 25000], blurb: 'Rings, brooches, wristwatches and pocket watches.' },
    { slug: 'antiques-furniture', name: 'Antiques & Furniture', hue: 32, range: [150, 15000], blurb: 'Period furniture, clocks, silver and decorative objects.' },
    { slug: 'collectables', name: 'Collectables', hue: 200, range: [40, 3000], blurb: 'Toys, stamps, posters, sporting and ephemera.' },
    { slug: 'coins-medals', name: 'Coins & Medals', hue: 45, range: [40, 6000], blurb: 'Ancient to modern coins, banknotes and medals.' },
    { slug: 'wine-spirits', name: 'Wine & Spirits', hue: 350, range: [80, 4000], blurb: 'Fine wine, vintage port, whisky and cognac.' },
    { slug: 'classic-cars', name: 'Classic Cars', hue: 210, range: [6000, 150000], blurb: 'Vintage, classic and collectors’ motor cars.' },
    { slug: 'asian-art', name: 'Asian Art', hue: 160, range: [200, 60000], blurb: 'Ceramics, bronzes, jade and works of art from Asia.' },
    { slug: 'militaria', name: 'Militaria', hue: 90, range: [80, 8000], blurb: 'Medals, edged weapons, uniforms and militaria.' },
    { slug: 'books-manuscripts', name: 'Books & Manuscripts', hue: 270, range: [100, 20000], blurb: 'Rare books, maps, manuscripts and archives.' }
  ];

  var HOUSES = [
    { id: 'ashcombe-vale', name: 'Ashcombe & Vale', city: 'Bath', country: 'United Kingdom', address: '14 Orchard Street, Bath BA1 1LE', founded: 1887, bp: 25, specialties: ['fine-art', 'classic-cars', 'antiques-furniture'] },
    { id: 'holloway-pryce', name: 'Holloway Pryce', city: 'London', country: 'United Kingdom', address: '9 Wharf Row, London SE1 2QP', founded: 1921, bp: 26, specialties: ['fine-art', 'collectables'] },
    { id: 'mercer-lindqvist', name: 'Mercer Lindqvist', city: 'Edinburgh', country: 'United Kingdom', address: '3 Canongate Close, Edinburgh EH8 8AA', founded: 1904, bp: 24, specialties: ['jewellery-watches', 'antiques-furniture'] },
    { id: 'thornbury-rooms', name: 'The Thornbury Rooms', city: 'York', country: 'United Kingdom', address: 'Foss Mill, Walmgate, York YO1 9TX', founded: 1952, bp: 22, specialties: ['antiques-furniture', 'militaria', 'collectables'] },
    { id: 'delaroche-fabre', name: 'Maison Delaroche-Fabre', city: 'Lyon', country: 'France', address: '27 quai Saint-Vincent, 69001 Lyon', founded: 1898, bp: 27, specialties: ['antiques-furniture', 'asian-art'] },
    { id: 'kestrel-finch', name: 'Kestrel & Finch', city: 'Dublin', country: 'Ireland', address: '61 Baggot Lane, Dublin D02', founded: 1968, bp: 25, specialties: ['jewellery-watches'] },
    { id: 'van-der-haar', name: 'Van der Haar Veilingen', city: 'Utrecht', country: 'Netherlands', address: 'Oudegracht 210, 3511 NR Utrecht', founded: 1911, bp: 28, specialties: ['asian-art', 'fine-art'] },
    { id: 'brandt-sohne', name: 'Brandt & Söhne Kunstauktionen', city: 'Munich', country: 'Germany', address: 'Lindenhof 8, 80331 München', founded: 1879, bp: 26, specialties: ['fine-art', 'coins-medals'] },
    { id: 'calloway', name: 'Calloway Gallery Auctions', city: 'Boston', country: 'United States', address: '400 Harbor Mill Rd, Boston MA', founded: 1976, bp: 25, specialties: ['classic-cars', 'militaria'] },
    { id: 'wexmoor', name: 'Wexmoor Saleroom', city: 'Norwich', country: 'United Kingdom', address: 'The Old Corn Hall, Norwich NR2 1AB', founded: 1935, bp: 21, specialties: ['coins-medals', 'collectables'] },
    { id: 'harrowgate-lisle', name: 'Harrowgate & Lisle', city: 'Cheltenham', country: 'United Kingdom', address: '22 Promenade Mews, Cheltenham GL50 1NN', founded: 1949, bp: 24, specialties: ['books-manuscripts', 'fine-art'] },
    { id: 'saint-aubin', name: 'Saint-Aubin Ventes', city: 'Bordeaux', country: 'France', address: '5 cours des Chartrons, 33000 Bordeaux', founded: 1990, bp: 23, specialties: ['wine-spirits'] }
  ];
  HOUSES.forEach(function (h) {
    h.about = h.name + ' has held public sales in ' + h.city + ' since ' + h.founded + '. A family-run saleroom with specialist departments in ' +
      h.specialties.map(function (s) { return CATEGORIES.filter(function (c) { return c.slug === s; })[0].name; }).join(', ') +
      ', it offers free valuations, live and timed online bidding, and a full shipping service.';
    h.phone = '+00 ' + (1000 + (h.founded * 7) % 9000) + ' ' + (100000 + (h.founded * 131) % 900000);
  });

  // kind: live (live now), timed (open, ends later), upcoming (live, future), past
  var AUCTIONS = [
    { id: 'a01', house: 'holloway-pryce', title: 'Fine Pictures & Works on Paper', cats: ['fine-art'], format: 'live', kind: 'live', startMin: -35, liveStartIdx: 4 },
    { id: 'a02', house: 'thornbury-rooms', title: 'Country House Sale: Antiques, Furniture & Collectables', cats: ['antiques-furniture', 'collectables', 'books-manuscripts'], format: 'live', kind: 'live', startMin: -20, liveStartIdx: 2 },
    { id: 'a03', house: 'wexmoor', title: 'Coins, Medals & Banknotes (Timed)', cats: ['coins-medals', 'militaria'], format: 'timed', kind: 'timed', startDays: -4, endMin: 8 },
    { id: 'a04', house: 'kestrel-finch', title: 'Jewellery & Watches', cats: ['jewellery-watches'], format: 'timed', kind: 'timed', startDays: -5, endDays: 1, hour: 19 },
    { id: 'a05', house: 'van-der-haar', title: 'Asian Art & Ceramics', cats: ['asian-art'], format: 'timed', kind: 'timed', startDays: -3, endDays: 2, hour: 18 },
    { id: 'a06', house: 'calloway', title: 'Militaria, Arms & Armour', cats: ['militaria'], format: 'timed', kind: 'timed', startDays: -2, endDays: 3, hour: 20 },
    { id: 'a07', house: 'saint-aubin', title: 'Fine Wine & Rare Spirits', cats: ['wine-spirits'], format: 'timed', kind: 'timed', startDays: -6, endDays: 4, hour: 17 },
    { id: 'a08', house: 'harrowgate-lisle', title: 'Books, Maps & Manuscripts', cats: ['books-manuscripts'], format: 'timed', kind: 'timed', startDays: -1, endDays: 6, hour: 19 },
    { id: 'a09', house: 'ashcombe-vale', title: 'Classic & Vintage Motor Cars', cats: ['classic-cars'], format: 'live', kind: 'upcoming', startDays: 2, hour: 11 },
    { id: 'a10', house: 'delaroche-fabre', title: 'Arts Décoratifs & Asian Works of Art', cats: ['antiques-furniture', 'asian-art'], format: 'live', kind: 'upcoming', startDays: 3, hour: 14 },
    { id: 'a11', house: 'brandt-sohne', title: 'Modern & Contemporary Art', cats: ['fine-art'], format: 'live', kind: 'upcoming', startDays: 5, hour: 15 },
    { id: 'a12', house: 'mercer-lindqvist', title: 'Silver, Jewellery & Objects of Vertu', cats: ['jewellery-watches', 'antiques-furniture'], format: 'live', kind: 'upcoming', startDays: 7, hour: 10 },
    { id: 'a13', house: 'holloway-pryce', title: 'Collectors’ Sale: Toys, Stamps & Ephemera', cats: ['collectables'], format: 'live', kind: 'upcoming', startDays: 9, hour: 10 },
    { id: 'a14', house: 'thornbury-rooms', title: 'Medals & Militaria', cats: ['militaria', 'coins-medals'], format: 'live', kind: 'upcoming', startDays: 12, hour: 10 },
    { id: 'a15', house: 'ashcombe-vale', title: 'Old Master & British Pictures', cats: ['fine-art'], format: 'live', kind: 'past', startDays: -3, hour: 11 },
    { id: 'a16', house: 'kestrel-finch', title: 'Watches & Pocket Watches (Timed)', cats: ['jewellery-watches'], format: 'timed', kind: 'past', startDays: -5, hour: 19 },
    { id: 'a17', house: 'van-der-haar', title: 'Chinese & Japanese Ceramics', cats: ['asian-art'], format: 'live', kind: 'past', startDays: -8, hour: 13 },
    { id: 'a18', house: 'saint-aubin', title: 'Cellar Clearance (Timed)', cats: ['wine-spirits'], format: 'timed', kind: 'past', startDays: -12, hour: 18 },
    { id: 'a19', house: 'calloway', title: 'American & European Classic Cars', cats: ['classic-cars'], format: 'live', kind: 'past', startDays: -18, hour: 12 },
    { id: 'a20', house: 'brandt-sohne', title: 'Coins of Europe', cats: ['coins-medals'], format: 'live', kind: 'past', startDays: -25, hour: 10 }
  ];

  var GEN = {
    'fine-art': function (r) {
      var artist = pick(r, ['Edmund Harcourt-Lowe (1842-1910)', 'Isobel Marchetti (b.1961)', 'English School, 19th century', 'Theodor Vranken (1795-1859)', 'Clara Fenwick RA (1888-1960)', 'Jules Moreau-Lantier (1871-1934)', 'Circle of Pieter van Oudenrijn', 'Margit Solberg (1902-1977)', 'Anselm Kray (b.1948)', 'Scottish School, early 20th century']);
      var subj = pick(r, ['Fishing boats off a rocky coast', 'Portrait of a lady in a blue silk dress', 'Still life with lemons and a pewter jug', 'Cattle watering at dusk', 'A Venetian capriccio', 'Abstract composition in ochre and grey', 'Wooded river landscape with figures', 'The harbour at low tide', 'Winter skaters on a frozen canal', 'Study of a reclining nude', 'Moorland after rain', 'Interior with a sleeping cat']);
      var med = pick(r, ['oil on canvas', 'watercolour heightened with white', 'oil on panel', 'gouache on paper', 'charcoal and pastel', 'lithograph, signed and numbered in pencil']);
      var w = between(r, 20, 120), h = between(r, 15, 90);
      return { title: artist + ', “' + subj + '”, ' + med, desc: subj + '. ' + med.charAt(0).toUpperCase() + med.slice(1) + ', ' + h + ' x ' + w + ' cm, ' + pick(r, ['signed lower left', 'signed and dated lower right', 'unsigned', 'bears a monogram']) + ', ' + pick(r, ['in a carved giltwood frame', 'in an ebonised frame', 'unframed', 'glazed and mounted']) + '.' };
    },
    'jewellery-watches': function (r) {
      var t = pick(r, ['An Art Deco platinum, diamond and sapphire ring', 'A Victorian 15ct gold and seed pearl mourning brooch', 'A gentleman’s stainless steel automatic chronograph wristwatch, Halvorsen Genève', 'An 18ct white gold diamond line bracelet', 'A pair of Edwardian pearl and diamond drop earrings', 'A lady’s 9ct gold cocktail watch, Montclair', 'A cultured pearl necklace with a diamond-set clasp', 'A Georgian foiled-back garnet rivière necklace', 'An 18ct gold open-face pocket watch, Kessler & Rhys, London', 'An emerald and diamond cluster ring', 'A Belle Époque diamond bow brooch', 'A gentleman’s 18ct gold dress watch, Valtier']);
      return { title: t, desc: t + '. ' + pick(r, ['Total diamond weight approximately ' + (r() * 3 + 0.3).toFixed(2) + ' carats.', 'Gross weight ' + between(r, 4, 80) + 'g.', 'Case diameter ' + between(r, 30, 44) + 'mm.', 'Ring size ' + pick(r, ['K', 'M', 'N½', 'P', 'R']) + '.']) + ' ' + pick(r, ['With fitted case.', 'With original box and papers.', 'No box.', 'Hallmarked.']) };
    },
    'antiques-furniture': function (r) {
      var t = pick(r, ['A George III mahogany bowfront chest of drawers', 'A Regency rosewood and brass-inlaid sofa table', 'A Victorian burr walnut Davenport', 'A pair of Louis XV style giltwood fauteuils', 'A Queen Anne walnut bureau', 'An oak refectory table, 17th century and later', 'A William IV mahogany library bookcase', 'A French ormolu and marble mantel clock', 'A George II silver salver, London', 'A Victorian brass-bound campaign chest', 'A set of six Hepplewhite style dining chairs', 'An Edwardian satinwood display cabinet']);
      return { title: t, desc: t + ', ' + pick(r, ['with original brass handles', 'on turned legs', 'the top with a moulded edge', 'with later alterations', 'with a fine old patina']) + '. ' + between(r, 60, 220) + 'cm wide.' };
    },
    'collectables': function (r) {
      var t = pick(r, ['A group of 1950s tinplate clockwork toys', 'A Victorian penny black stamp, four clear margins', 'An original 1962 film poster, “The Silver Harbour”', 'A boxed O gauge locomotive, Brackenridge Models', 'A pair of brass ship’s binnacle lamps', 'A signed cup final programme, 1966', 'A mohair teddy bear with growler, circa 1910', 'An album of Edwardian picture postcards', 'A Victorian dolls’ house with furnishings', 'A collection of vintage fountain pens', 'A 1930s enamel advertising sign', 'A cased set of lead soldiers, circa 1920']);
      return { title: t, desc: t + '. ' + pick(r, ['From a private collection.', 'Fresh to the market.', 'Some wear consistent with age and play.', 'Original box present.']) };
    },
    'coins-medals': function (r) {
      var t = pick(r, ['Victoria, gold sovereign, 1887, Jubilee head', 'George III, silver crown, 1819', 'Elizabeth I, silver sixpence, 1567', 'Hadrian, silver denarius, Rome mint', 'A cased 1953 proof set', 'Spain, 8 reales “piece of eight”, 1781', 'Edward VII, half sovereign, 1902', 'Charles II, silver halfcrown, 1676', 'A Victorian Long Service and Good Conduct medal', 'George V, gold five pounds, 1911 proof', 'A run of Bank of England £5 notes, 1950s', 'Anglo-Saxon silver penny, moneyer Godric']);
      return { title: t, desc: t + '. ' + pick(r, ['Good very fine.', 'Extremely fine, light toning.', 'About uncirculated.', 'Fine, edge knock.', 'Nearly extremely fine.']) + ' Provenance: an old English collection.' };
    },
    'wine-spirits': function (r) {
      var y = between(r, 1966, 2016);
      var t = pick(r, ['Château Lavergne-Dumas ' + y + ', Pauillac, 12 bottles (OWC)', 'Domaine des Sablons ' + y + ', Gevrey-Chambertin, 6 bottles', 'Glen Arrin 25 year old single malt whisky, 70cl', 'Quinta do Vale Escuro ' + y + ' Vintage Port, 6 bottles', 'Maison Corbel XO Grande Champagne Cognac', 'Champagne Ravelle-Aubry ' + y + ' Brut, 3 magnums', 'Château Belair-Sauvin ' + y + ', Saint-Émilion, 12 bottles', 'Bodega Altamira Gran Reserva ' + y + ', Rioja, 12 bottles', 'Loch Carron Distillery 1979, cask strength', 'Domaine Vireux ' + y + ', Meursault 1er Cru, 6 bottles']);
      return { title: t, desc: t + '. ' + pick(r, ['Levels into neck.', 'Base of neck, labels bin-soiled.', 'Stored in a temperature-controlled cellar since release.', 'Original wooden case.']) + ' Under bond options available.' };
    },
    'classic-cars': function (r) {
      var y = between(r, 1928, 1978);
      var t = y + ' ' + pick(r, ['Carrow Sprint 1600 roadster', 'Albion Mercury saloon', 'Veloce GT coupé', 'Halden open tourer', 'Marlowe V8 convertible', 'Bristow 2-litre sports', 'Ardent Spider', 'Kingsley Monarch estate', 'Rowan Imperial limousine', 'Fenwick Sabre fastback']);
      return { title: t, desc: t + '. ' + pick(r, ['Matching numbers.', 'Restored in 2014 with extensive invoices.', 'Barn find, requires recommissioning.', 'Two owners from new.']) + ' Odometer reading ' + between(r, 12, 140) + ',000 miles. V5C present.' };
    },
    'asian-art': function (r) {
      var t = pick(r, ['A Chinese blue and white porcelain ginger jar, Kangxi period', 'A Japanese bronze vase, Meiji period', 'A pair of Chinese famille rose plates, Qianlong', 'A Japanese Satsuma earthenware koro', 'A Chinese carved pale celadon jade pendant', 'A Tibetan gilt-bronze figure of Buddha', 'A Japanese gold lacquer four-case inro, Edo period', 'A Chinese celadon-glazed bowl, Song style', 'A Chinese cloisonné enamel censer', 'A Japanese woodblock print, ukiyo-e', 'A Korean white-glazed moon jar', 'A Chinese huanghuali brush pot']);
      return { title: t, desc: t + ', ' + between(r, 8, 45) + 'cm high. ' + pick(r, ['Provenance: a Dutch private collection, acquired 1960s.', 'With a fitted wood stand.', 'Six-character mark to base.', 'Old collection label to base.']) };
    },
    'militaria': function (r) {
      var t = pick(r, ['A British 1796 pattern light cavalry sabre', 'A First World War medal trio to Pte. T. Hargreaves', 'A Victorian officer’s helmet plate', 'A Second World War pilot’s flying jacket', 'A pair of percussion duelling pistols, circa 1830', 'A Napoleonic-era naval dirk', 'A brass trench art shell case', 'A collection of regimental cap badges', 'A Georgian officer’s gorget', 'A cased military campaign telescope']);
      return { title: t, desc: t + '. ' + pick(r, ['With research notes.', 'Some service wear.', 'From an old regimental collection.', 'Offered in good order.']) };
    },
    'books-manuscripts': function (r) {
      var t = pick(r, ['Austen (Jane), Emma, first edition, 1816, 3 vols', 'A Book of Hours leaf on vellum, 15th century', 'Speed (John), hand-coloured county map of Yorkshire, 1610', 'A Victorian manuscript recipe book', 'Darwin (Charles), On the Origin of Species, 1860, second edition', 'An archive of First World War letters', 'Tolkien (J.R.R.), The Hobbit, 1951, second edition', 'Dickens (Charles), Great Expectations, 1861', 'A Georgian estate survey on vellum, 1772', 'Blaeu (Joan), atlas plate of the Low Countries']);
      return { title: t, desc: t + '. ' + pick(r, ['Original cloth, spine slightly faded.', 'Later half calf.', 'Some foxing to preliminaries.', 'Unusually clean copy.']) };
    }
  };

  var CONDITIONS = ['Good overall condition consistent with age. Minor surface wear; no restoration visible under UV.',
    'Light scratches and rubbing commensurate with use. Please refer to images and request further photographs if required.',
    'Some old restoration evident. Structurally sound. Sold as seen; colours brighter than images suggest.',
    'Excellent condition. Slight discolouration in places. Not examined out of frame/case.',
    'Wear to edges and corners; small losses. Overall a pleasing example.'];

  function dateAt(epoch, days, hour, min) {
    var d = new Date(epoch);
    d.setDate(d.getDate() + days);
    d.setHours(hour, min || 0, 0, 0);
    return d.getTime();
  }

  function build(epoch) {
    var M = 60000;
    var auctions = AUCTIONS.map(function (s) {
      var a = Object.assign({}, s);
      if (s.startMin != null) a.startsAt = epoch + s.startMin * M;
      else if (s.kind === 'timed') a.startsAt = dateAt(epoch, s.startDays, 9);
      else a.startsAt = dateAt(epoch, s.startDays, s.hour || 10);
      if (s.kind === 'timed') a.endsAt = s.endMin != null ? epoch + s.endMin * M : dateAt(epoch, s.endDays, s.hour);
      if (s.kind === 'past' && s.format === 'timed') a.endsAt = a.startsAt;
      a.premium = HOUSES.filter(function (h) { return h.id === s.house; })[0].bp;
      return a;
    });

    var lots = [], n = 0;
    auctions.forEach(function (a, ai) {
      var r = rng(1000 + ai * 7919);
      var count = 15;
      a.lotIds = [];
      for (var i = 0; i < count; i++) {
        n++;
        var cat = a.cats[i % a.cats.length];
        if (a.cats.length > 1 && r() < 0.25) cat = pick(r, a.cats);
        var c = CATEGORIES.filter(function (x) { return x.slug === cat; })[0];
        var g = GEN[cat](r);
        var low = niceEst(Math.exp(Math.log(c.range[0]) + r() * (Math.log(c.range[1]) - Math.log(c.range[0]))));
        var high = niceEst(low * (1.4 + r() * 0.4));
        if (high <= low) high = low + niceEst(low * 0.5);
        var reserve = r() < 0.2 ? 0 : niceEst(low * (0.7 + r() * 0.3));
        var start = floorLadder(Math.max(5, low * 0.5));
        var baseCount = r() < 0.3 ? 0 : between(r, 1, 9);
        var baseCur = baseCount ? stepUp(start, baseCount - 1) : 0;
        var factor = Math.exp((r() - 0.35) * 1.6);
        var hammer = floorLadder(low * factor);
        var lot = {
          id: 'L' + String(n).padStart(4, '0'), auctionId: a.id, index: i, lotNo: i + 1, cat: cat,
          title: g.title, desc: g.desc, condition: pick(r, CONDITIONS),
          low: low, high: high, reserve: reserve, start: start,
          baseCount: baseCount, baseCur: baseCur, baseLeader: baseCount ? 'c:Bidder ' + between(r, 1000, 9999) : null,
          ceiling: floorLadder(low * (0.9 + r() * 1.1)),
          liveTarget: floorLadder(low * (0.55 + r() * 1.3)),
          hammer: hammer, sold: hammer >= reserve, pastBids: between(r, 1, 22),
          seed: Math.floor(r() * 1e9)
        };
        if (a.format === 'timed') lot.endsAt = a.endsAt + i * M;
        lots.push(lot);
        a.lotIds.push(lot.id);
      }
      a.terms = 'Buyer’s premium of ' + a.premium + '% (plus VAT at 20% on the premium) is payable on the hammer price. ' +
        'Payment is due within 3 working days of the sale by bank transfer or card. Lots must be collected within 10 working days; storage charges apply thereafter. ' +
        'All lots are sold as seen; condition reports are offered as a guide only. Bids placed in the final two minutes of a timed lot extend its closing time by two minutes.';
    });
    return { houses: HOUSES, auctions: auctions, lots: lots, categories: CATEGORIES };
  }

  root.GL_DATA = { build: build, inc: inc, floorLadder: floorLadder, LADDER: LADDER, rng: rng };
})(window);
