// "What's new": an Updates button in the header (next to Price changes) opens the list of changes per version.
// It also opens by itself once after the app updates. Add the new version at the top of RELEASES when releasing.
(function () {
  // Only what changes on the laptops: SalesKit Server changes, and changes to which sheets the data comes from, are
  // not listed here.
  // A version with nothing for the laptops gets no entry (the window then does not open by itself for it).
  const RELEASES = [
    {
      version: '1.0.57',
      date: 'December 8, 2026',
      changes: [
        'Reco Table: "Stock as of" now shows the time the stock file was last updated too (for example Dec 8, 2026, 11:00 PM), since the stock is updated every hour.',
        'New LAPTOP DSI tab (Ctrl+7): laptop inventory (the latest stock file) and sellout (the DB sheet) per branch and per laptop, with DSI, the days the stock lasts at the current sales pace. Pick the sellout dates (7 days, 30 days, this month, last month or any dates) and filter by item, branch, brand, CPU, GPU and segmentation. Click a branch to see only its laptops; click a column to sort.'
      ]
    },
    {
      version: '1.0.56',
      date: 'December 8, 2026',
      changes: [
        'Pricing Matrix: the Bundle box now lists what the bundle gives free (from SET OF BUNDLE2 in the price matrix), each item with its worth, under the bundle code (for example BUND1000) and above the Total worth.'
      ]
    },
    {
      version: '1.0.55',
      date: 'December 2, 2026',
      changes: [
        'Pricing Matrix: a new Prices choice next to Sort shows the prices with and without bundle (as before), with bundle only, or no bundle only (for accessories: with a laptop or regular). The big cash price, sorting by price, Compare, Copy prices and Add to Quotation follow it. Your choice is kept on this laptop.'
      ]
    },
    {
      version: '1.0.54',
      date: 'December 2, 2026',
      changes: [
        'Reco Table: the Exceed / Meet / Budget lists now really list every laptop, with or without stock. The laptops in stock come first; the others follow, greyed, under a "No stock" heading and can still be picked or searched (for example the Lenovo Legion 5 83JJ0011PH). This was meant to work since 1.0.29, but the part that adds them was left out of the installed app.',
        'Reco Table: a laptop picked from the "No stock" list shows a grey "No stock at <branch>" note under it, instead of the red "Not a Reco Table pick" note.'
      ]
    },
    {
      version: '1.0.53',
      date: 'December 2, 2026',
      changes: [
        'Pricing Matrix: the promo title is now easy to see. It shows large in the new Promo box at the top right, with the promo dates under it (and "Ended" or "Ends in …" when it applies).',
        'Reco Table: searching the Exceed / Meet / Budget lists finds a laptop by any words of its name or SKU, in any order (for example "legion 83jj" or "legion 5 rtx4060"). Laptops without stock, listed under "No stock" at the bottom, are found the same way.'
      ]
    },
    {
      version: '1.0.52',
      date: 'December 1, 2026',
      changes: [
        'Flyers: the branch\'s Facebook page QR code can now go at the top right of the flyer with the new Facebook page QR code switch under Contact details (off each time Sales Tools opens; turn it on to use it), beside the store name and address, with "Scan to follow us on Facebook" under it. It is the same FB QR the Quotation uses (Branch FB/QR tab). For a branch without one, the switch is greyed out and the logo stays full width.',
        'Quotation: the header now shows the branch\'s own logo from the LOGO sheet, the same one the flyer uses. A branch without one keeps the Gigahertz logo.'
      ]
    },
    {
      version: '1.0.51',
      date: 'November 27, 2026',
      changes: [
        'Pricing Matrix: the "With a promo only" and "Vendor promo" switches are removed. The list always shows every product, and the Vendor promo (STAFF ONLY) box is always shown. Vendor promos are still never copied.',
        'Banner: in fullscreen on taller screens, Layouts 2 and 3 of the slideshow no longer cut off at the bottom. The blue side now reaches the bottom, so the monthly price and the price codes stay readable on it.'
      ]
    },
    {
      version: '1.0.50',
      date: 'November 27, 2026',
      changes: [
        'Quotation: the specs of each laptop can now be edited right on the quotation. Click the yellow specs box to change a line, press Enter to add one, or delete one you do not need. The changes stay with that quotation and in History. "Sheet specs" puts back the specs from the price list.'
      ]
    },
    {
      version: '1.0.49',
      date: 'November 27, 2026',
      changes: [
        'Laptop SKU: branch laptops whose SKU was typed in (not picked from the list) are asked again once, to pick the correct SKU from the list. HO and ALL BRANCHES laptops keep theirs.',
        'Header: the laptop SKU shows up to its part number (LAP-ASUS K3605VC-RP493W …). Click it to see the whole SKU, and again to shorten it. Price changes, Updates, zoom and OSD / SMT stay on the right.',
        'Scrolling: the mouse wheel no longer gets stuck on the Banner, Flyers, Quotation and Pricing Matrix tabs (opening one after scrolling down made the page scroll twice), and scrolling no longer jumps or animates by itself.',
        'Quotation: every field you can type in (customer name, date, contact no., valid until, price, quantity, freebie and remarks) now shows as a light yellow box with a dashed line, so it is easy to tell apart from fixed text. The yellow does not appear on the printed, PDF or image quotation.'
      ]
    },
    {
      version: '1.0.48',
      date: 'November 26, 2026',
      changes: [
        'Quotation (head office accounts): add your e-signature in Branch details (E-SIGNATURE): Draw it with the mouse, touchpad or a pen, or Upload a picture of it (a white background is made see-through). It is saved at once (a new one replaces the old) and shows over your name on the quotation, the PDF and the print.',
        'Quotation e-signature: an uploaded picture keeps only the signature (paper edges, shadows and specks are cut away), and it is a bit bigger and closer to the name. Size and Closer to name sliders under it adjust it per branch (Reset goes back). Branch accounts have no e-signature on their quotations.',
        'Quotation: the Viber and FB page QR codes and the branch logo are no longer at the bottom of the quotation, and the note above now points to the Viber number and email under the name.',
        'Quotation: a Remarks box under TOTAL for notes to the customer. It is kept with the quotation (also in History), printed and in the PDF, and left out when empty.',
        'Pricing Matrix: the LOWEST tag beside the monthly amounts is removed.',
        'Pricing Matrix: the BUNDLE box shows the bundle’s name: its BUNDLE CODE in the price matrix (e.g. BUND739), or the promo’s name (e.g. MIX & MATCH PROMO) when there is no code. Also in Copy prices.',
        'Quotation and Pricing Matrix: Accessories is now called Attachment / Peripherals / Accessories.',
        'Quotation: desktops, mobiles and accessories show their key selling points from the NON-LAPTOP KSP sheet in the Specs column (each with its title in bold and its description). A product not in that sheet keeps its specs as before. Needs SalesKit Server 1.0.62.',
        'Quotation: a Clear button beside New removes all products from the quotation at once (after asking). The customer, dates and remarks stay.',
        'Quotation: no more quotation number on the quotation, the PDF file name or History. Customer Name and Date share the first line, Contact No. and Valid until the second.'
      ]
    },
    {
      version: '1.0.47',
      date: 'November 25, 2026',
      changes: [
        'Scheduled checks: Wi-Fi is turned on once for all the checks that are due (banner and desktop first, then the app tests) and turned off right after them, even while someone is using the laptop. Before, it went off between the checks and stayed on after the app tests.'
      ]
    },
    {
      version: '1.0.46',
      date: 'November 25, 2026',
      changes: [
        'Scheduled app tests start at the check time even while someone is using the laptop, right after the banner and desktop check. Using the laptop no longer stops them; Stop test on the card still does.'
      ]
    },
    {
      version: '1.0.45',
      date: 'November 25, 2026',
      changes: [
        'Scheduled checks: the header shows this laptop’s check set by head office, next to your name: when it is ("Daily check today 1:45 PM"), while it runs, and whether it was done today. Point at it for the details.',
        'Scheduled checks: when Windows does not connect to Wi-Fi by itself after the check turned it on, Sales Tools tries the laptop’s saved Wi-Fi networks.'
      ]
    },
    {
      version: '1.0.44',
      date: 'November 25, 2026',
      changes: [
        'Scheduled checks: the banner and desktop are checked as soon as the check time starts, even while someone uses the laptop; only the app tests wait until nobody has used it for a while. A check whose time is changed during the day runs again at the new time.'
      ]
    },
    {
      version: '1.0.43',
      date: 'November 25, 2026',
      changes: [
        'Laptop SKU: only a SKU from SalesKit’s list can be saved. Search by SKU, brand or model and pick it; a SKU typed that is not in the list can no longer be used.',
        'Pricing Matrix: the Show incentives switch is now called Vendor promo, and so are the STAFF ONLY box and the row in Compare. They are still never copied.',
        'Scheduled checks: at the times head office sets, Sales Tools checks the banner on screen and the desktop, and tests the apps while nobody is using the laptop. Wi-Fi is turned on for the check when it is off, and off again afterwards. Using the laptop during an app test stops it; it is tried again later.'
      ]
    },
    {
      version: '1.0.42',
      date: 'November 25, 2026',
      changes: [
        'Quotation: the quotation number now uses your own branch (e.g. MEGA-…). A new quotation no longer keeps another branch’s number, and changing the branch gives it a new number and that branch’s prices.'
      ]
    },
    {
      version: '1.0.41',
      date: 'November 24, 2026',
      changes: [
        'Add to Quotation: a button on the Reco Table (under each laptop’s price), the Sales Kit (in each laptop’s column header), the Banner and the Pricing Matrix adds that laptop to your quotation and opens the Quotation tab. The promo shown there goes along; in the Pricing Matrix, click any price to quote that payment term (or Ctrl+Q). Adding the same laptop again adds one more to its quantity.',
        'Quotation number and Valid until: each quotation gets its own number (branch, date and count, e.g. MEGAP-261124-01). Valid until is 7 days from today, or the end of the earliest promo on the quotation if that is sooner; type another date to change it.',
        'Quotation History: every quotation you download or print is kept on this laptop. Open one to change or send it again, or Copy as new to start from it with a new number and today’s date.',
        'Quotation: each laptop shows the stock at your branch (on screen only), and installment terms print the amount a month (e.g. PHP 13,249.92 a month for 12 months).',
        'Quotation: when a price in the price matrix changes after a laptop was added, the line says so with a button to use the new price. A price you typed yourself stays until you press it.',
        'Reco Table SMT: when a branch’s Exceed, Meet or Budget laptop has no stock there, the card starts on its first alternative in stock (then a laptop other branches pick for that segment) instead of whatever laptop the branch has the most of. The badge says which: Reco Table Selection, Alternative (with the laptop that has no stock), or pick of other branches.',
        'Laptop pictures: the Sales Kit and the presentation now always show them without their white background, also when the picture was still being cleaned up as they appeared. Each picture is cleaned once, so switching laptops back and forth is quicker.',
        'The PRICING MATRIX tab is marked as under development while it is being tested, like the Quotation: check prices against the price matrix before quoting them, and send your feedback.',
        'Pricing Matrix: Branch stock for each laptop, and Compare to put up to 3 products side by side (all payment terms, freebies, promo dates, stock and specs, with the lowest price in each row marked).'
      ]
    },
    {
      version: '1.0.40',
      date: 'November 23, 2026',
      changes: [
        'New PRICING MATRIX tab (Ctrl+6): every laptop, desktop, accessory and mobile with all its payment terms side by side (no bundle and with bundle, or regular and with a laptop), the monthly amount and the lowest one, its promos, bundle freebies and their worth, the promo dates (with "Ends in 3 days"), and the vendor freebies to claim. Search by model, part number or promo, and Copy prices to paste them in a chat.',
        'Pricing Matrix: the salesman incentive shows in its own STAFF ONLY box. It is never copied, and Show incentives hides it.',
        'Reco Table: "Stock as of" under LOCATION shows the date of the branch stock (amber when it is older than yesterday).',
        'Reco Table: the lines between the picture, the name and price, and the specs stay level on all three laptops when a long name takes two lines.'
      ]
    },
    {
      version: '1.0.39',
      date: 'November 23, 2026',
      changes: [
        'Quotation products: besides laptops, add desktops, cellphones, tablets and accessories (mouse, monitor, headset …) with the search box. An accessory has its price with a laptop or its regular price, and every product has its payment terms.',
        'Quotation: laptops that continue on the next page can be changed again (price, quantity, discount, promo, payment term and remove).',
        'Quotation: check payments and bank transfers show your branch’s own BDO account name and number.'
      ]
    },
    {
      version: '1.0.38',
      date: 'November 20, 2026',
      changes: [
        'Banner: ageing laptops now show a CLEARANCE SALE banner with their discounted cash price, the price before, how much the customer saves, their specs and their freebies with pictures. Download saves it as a picture.',
        'Quotation payment terms: each laptop has Promo, Bundle and Payment term choices (Cash, 3, 6, 9, 12, 18 and 24 months, Home Credit). The price fills in for your choice, with bundle the freebie shows what it is worth, and the quotation names the banks for that term.',
        'Quotation position: type the position shown after the name under the signature (e.g. Branch Personnel) in Branch details. Blank shows Branch Manager.',
        'The QUOTATION tab is marked as under development while it is being tested: check prices before giving a quotation, and send your feedback.'
      ]
    },
    {
      version: '1.0.37',
      date: 'November 20, 2026',
      changes: [
        'New QUOTATION tab (Ctrl+5): the company quotation form, ready to save as PDF or print. The customer name comes from the Reco Table; add laptops with the search box or the Reco Table buttons, and each one fills in its specs, cash price and freebie. You can change the price, quantity and freebie before saving.',
        'Quotation discounts: type a discount under a laptop’s price or beside TOTAL, as an amount (2000) or a percent (5%). The quotation shows the regular price crossed out, the discount, and the price to pay.',
        'Quotation pages: a long quotation shows as separate A4 pages, broken exactly as in the PDF, so you can see how many pages it will be.',
        'Reco Table: changes to the recommended laptops and stock now show within about a minute, like price changes. The laptops you picked stay, and a presentation is not interrupted.'
      ]
    },
    {
      version: '1.0.36',
      date: 'November 13, 2026',
      changes: [
        'App test: head office can now cancel a test that is running. The app open at that moment closes, the rest are skipped, and the card in the corner says "Stopped by head office".',
        'App test: head office can now see which apps are on this laptop’s desktop, to check that only the allowed apps are there.'
      ]
    },
    {
      version: '1.0.34',
      date: 'November 10, 2026',
      changes: [
        'Laptop SKU: when you sign in with a branch account, SalesKit asks once which laptop this is. Search for its SKU and press Save. To change it later, click "Change" next to your name at the top.'
      ]
    },
    {
      version: '1.0.32',
      date: 'November 10, 2026',
      changes: [
        'App test: the laptop now finds the demo files by itself, for example in an APPLICATION DEMO folder on any drive, so they no longer have to be on the desktop.'
      ]
    },
    {
      version: '1.0.30',
      date: 'November 10, 2026',
      changes: [
        'App test: the admin can now check that this laptop’s apps (like AutoCAD, Blender and Premiere Pro) open properly. While a test runs, a card in the corner says so and the apps open and close by themselves. Press Stop test if you need the laptop right away.'
      ]
    },
    {
      version: '1.0.29',
      date: 'November 9, 2026',
      changes: [
        'Reco Table: the Exceed / Meet / Budget lists now show every laptop, including laptops with no stock. Laptops in stock come first, and the rest are listed under "No stock". You can still pick them.'
      ]
    },
    {
      version: '1.0.28',
      date: 'November 9, 2026',
      changes: [
        'Banner: when a promo and its freebie have separate pictures, both are shown side by side.',
        'Banner: promo pictures are no longer cut off when Layout 2 or Layout 3 is downloaded.',
        'Banner: branch accounts now choose between All branches and their own branch.'
      ]
    },
    {
      version: '1.0.27',
      date: 'November 7, 2026',
      changes: [
        'Reco Table: with a branch chosen, the Exceed / Meet / Budget lists also show every laptop with stock at that branch, even if it is not in the Reco Table yet.',
        'Sales Kit: shows the laptops you picked on the Reco Table, even when the Sales Kit has no data for them yet.'
      ]
    },
    {
      version: '1.0.26',
      date: 'November 6, 2026',
      changes: [
        'Zoom: Ctrl+Plus / Ctrl+Minus (or Ctrl + mouse wheel, or − 100% + in the header) make everything bigger or smaller; Ctrl+0 goes back to 100%. SalesKit remembers it.'
      ]
    },
    {
      version: '1.0.25',
      date: 'November 5, 2026',
      changes: [
        'Reco Table: the list of recommended and alternative laptops shows each laptop’s part number under its name.',
        'Reco Table: the laptops you put on the Exceed / Meet / Budget cards stay when the data refreshes (they only change if they are no longer in stock).',
        'Presentation: the data no longer refreshes while you are presenting; it refreshes when you close the presentation.',
        'Presentation: each feature banner tab shows the laptop’s part number under its name.',
        'Reco Table: the Location "IF APPLICABLE" is now called ALL BRANCHES, and with it the Exceed / Meet / Budget lists show every laptop in stock at any branch, with its total stock.',
        'Reco Table: "Clear all" (or Ctrl+Shift+X, pressed twice) clears the customer name, applications and recommendation, and puts the default laptops back for the next customer.'
      ]
    },
    {
      version: '1.0.24',
      date: 'November 3, 2026',
      changes: [
        'Flyers: with a customer name, the customer’s segment is no longer repeated below the "Prepared for" section.',
        'Flyers: "Customer section only" (under Customer name) prints and downloads just the "Prepared for" section.',
        'Sign in: "Remember me on this laptop" signs you in by itself when SalesKit opens. Sign out forgets the password.',
        'SalesKit opens by itself when Windows starts (turn it off with "Open when Windows starts" on the sign-in page).'
      ]
    },
    {
      version: '1.0.23',
      date: 'November 3, 2026',
      changes: [
        'Reco Table: a Customer name box (Ctrl+Shift+N). The name shows at the top of the flyer.',
        'Flyers: with a customer name, the flyer starts with a "Prepared for" section: the customer’s segment, the three laptops from the Reco Table and their applications as logos.',
        'Flyers: the customer name can be typed or changed on the Flyers page too (Ctrl+Shift+N).',
        'Flyers: pick other applications for the flyer under Customer name; the segment and the Reco Table stay as they are.'
      ]
    },
    {
      version: '1.0.20',
      date: 'October 29, 2026',
      changes: [
        'Banner: Play slideshow (Ctrl+Shift+L) shows the banner for 40 seconds, then two other layouts for 20 seconds each, so store screens do not burn in. Pause goes back to the main banner.',
        'Banner: the Layout buttons (Main / 2 / 3, or Alt+3 / Alt+4 / Alt+5) show each layout by hand.',
        'Banner: promo pictures get a thin outline, so white lettering can be read; downloads keep it.',
        'Reco Table: the alternatives list is easier to read, with the recommended laptop marked by a star.',
        'Reco Table: a laptop’s picture no longer changes to the previous laptop’s picture.'
      ]
    },
    {
      version: '1.0.19',
      date: 'October 28, 2026',
      changes: [
        'Reco Table: each Exceed / Meet / Budget starts on the recommended laptop for your branch and segment, in SMT and OSD.',
        'Reco Table: click a laptop’s name on the result to see the recommended laptop and its alternatives with stock, and pick one.',
        'Reco Table (OSD): the Exceed / Meet / Budget lists show every laptop in stock; the recommended one is marked.',
        'Flyers: when a laptop has more than one promo, click the arrow after its SRP to pick the promo price; the checklist reminds you until you do.',
        'Flyers: Ctrl+Shift+C and Ctrl+Shift+L jump to Contact No. and Look for.'
      ]
    },
    {
      version: '1.0.18',
      date: 'October 27, 2026',
      changes: [
        'New Flyers tab (Ctrl+4): a printable flyer of your branch’s recommended laptops, with SRP and special cash discount. Download as PDF or PNG, or print.',
        'Keyboard shortcuts: press ? or click the keyboard button in the header to see the keys for each page.',
        'New keys: Ctrl+Shift+E / M / B open the Exceed / Meet / Budget lists; arrow keys and Enter choose an option in any list.',
        'Presentation: Esc closes an open feature banner first; B+1 / B+2 / B+3 view a laptop’s feature banner.'
      ]
    },
    {
      version: '1.0.17',
      date: 'October 27, 2026',
      changes: [
        'Features and Applications lists: 3 dots show which of the 3 laptops has a banner or data (green) or not (red), split into Recommended and Not recommended.',
        'Features: a new result ticks every recommended feature automatically.',
        'Applications: each value comes only from that laptop; an empty one shows "Not Applicable".',
        'Reco Table: when a laptop has more than one promo, click its price to see each promo and pick one; the price changes to match.'
      ]
    },
    {
      version: '1.0.16',
      date: 'October 23, 2026',
      changes: [
        'Applications: each app shows what it is and who it is best for, as tags.',
        'Applications: the benchmark details are grouped with spaces between them.',
        'Presentation: the application or feature name opens a list with checkboxes, the same as the Sales Kit dropdown.'
      ]
    },
    {
      version: '1.0.15',
      date: 'October 23, 2026',
      changes: [
        'Banner: Download button (or Ctrl+D) saves the banner on screen as a picture; logos keep their shape.',
        'Banner: Colour dropdown: the colour follows the segment, or pick another one (or the banner blue).',
        'Banner: hotkeys for every dropdown and button; hover over one to see its key.',
        'Banner: the price codes at the bottom are shown without commas and decimals.',
        'Reco Table: the display shows the full resolution, in bold, without ranking colours.',
        'Banner: pick a branch to list only the laptops in stock there, each with "N in stock".',
        'Banner: the banner colour follows the picked branch\'s segment.',
        'Banner: bigger promo pictures.',
        'Price changes are back: a summary card under the Price changes button, and the full list with a date filter.',
        'Prices load faster.',
        'Updates button: this list.'
      ]
    },
    {
      version: '1.0.14',
      date: 'October 22, 2026',
      changes: ['Price-change notices paused for maintenance.']
    },
    {
      version: '1.0.13',
      date: 'October 22, 2026',
      changes: [
        'New name: Gigahertz Sales Tools.',
        'New pricing source for the Banner, Reco Table and Sales Kit.',
        'Price changes: a notice when prices change, and a Price changes button with the last 30 days.',
        'Banner: cash price colour by segment (Productivity, Performance, Entry, AAA Gamers, Casual Gamers).',
        'Banner: steps on the left (Branch, Laptop); the promo title dropdown above the banner switches the promo, prices and price details.',
        'Part number under the laptop name on the Reco Table, Sales Kit and Banner list.',
        'Specs colours (Best / Better / Good) now follow the Storage, Memory and Display ranks too.',
        'Presentation: click the application or feature name to jump to another one.',
        'Hotkeys: Alt+1 / Alt+2 for the Sales Kit Applications / Features tabs, Ctrl+Shift+S for their selector.'
      ]
    },
    {
      version: '1.0.12',
      date: 'October 21, 2026',
      changes: [
        'Keyboard shortcuts: Ctrl+1 / Ctrl+2 / Ctrl+3 for the Reco Table, Sales Kit and Banner tabs, Ctrl+D to download, and more.',
        'Banner: branch promos with start and end dates, and a branch selector.',
        'Presentation: long rows shrink to fit the screen.'
      ]
    },
    {
      version: '1.0.11',
      date: 'October 15, 2026',
      changes: [
        'Branch accounts start on SMT with their branch; OSD (all locations) asks first.',
        'Banner: the promo picture follows each laptop\'s promo; ageing promos show the clearance banner.'
      ]
    }
  ];

  const SEEN_KEY = 'ghz_whats_new_seen';

  const style = document.createElement('style');
  style.textContent = `
    .updates-button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1.5px solid rgba(255, 255, 255, .55);
      border-radius: 999px;
      background: rgba(255, 255, 255, .1);
      color: #fff;
      font-weight: 700;
    }

    .updates-button:hover,
    .updates-button:focus-visible {
      border-color: #fff;
      background: rgba(255, 255, 255, .2);
      color: #fff;
    }

    .updates-backdrop {
      position: fixed;
      inset: 0;
      z-index: 3000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(15, 23, 42, .55);
    }

    .updates-dialog {
      display: flex;
      width: min(640px, 100%);
      max-height: min(720px, 100%);
      flex-direction: column;
      overflow: hidden;
      border-radius: 16px;
      background: #fff;
      box-shadow: 0 24px 60px rgba(15, 23, 42, .3);
      font-family: 'Outfit', sans-serif;
    }

    .updates-header {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 18px 22px;
      background: linear-gradient(135deg, #0012b3, #003ecb);
      color: #fff;
    }

    .updates-header .bi {
      font-size: 1.5rem;
    }

    .updates-header h2 {
      margin: 0;
      font-size: 1.3rem;
      font-weight: 800;
    }

    .updates-header p {
      margin: 2px 0 0;
      opacity: .85;
      font-size: .85rem;
    }

    .updates-status {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 22px;
      border-bottom: 1px solid #e2e8f0;
      background: #f4f8fd;
      color: #334155;
      font-size: .85rem;
      font-weight: 600;
    }

    .updates-status button {
      margin-left: auto;
      padding: 5px 14px;
      border: 0;
      border-radius: 999px;
      background: #003ecb;
      color: #fff;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    .updates-body {
      overflow: auto;
      padding: 6px 22px 16px;
    }

    .updates-release {
      padding: 14px 0 6px;
      border-bottom: 1px solid #eef2f8;
    }

    .updates-release:last-child {
      border-bottom: 0;
    }

    .updates-release h3 {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin: 0 0 6px;
      color: #0012b3;
      font-size: 1rem;
      font-weight: 800;
    }

    .updates-release h3 small {
      color: #64748b;
      font-size: .78rem;
      font-weight: 600;
    }

    .updates-release h3 .updates-current {
      padding: 1px 7px;
      border-radius: 999px;
      background: #dcfce7;
      color: #166534;
      font-size: .66rem;
      font-weight: 800;
      text-transform: uppercase;
    }

    .updates-release ul {
      margin: 0;
      padding-left: 20px;
      color: #1e293b;
      font-size: .88rem;
      line-height: 1.45;
    }

    .updates-release li {
      margin-bottom: 3px;
    }

    .updates-footer {
      display: flex;
      justify-content: flex-end;
      padding: 12px 22px;
      border-top: 1px solid #e2e8f0;
    }

    .updates-footer button {
      padding: 8px 26px;
      border: 0;
      border-radius: 999px;
      background: #003ecb;
      color: #fff;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  let backdrop = null;

  function close() {
    if (!backdrop) return;
    backdrop.remove();
    backdrop = null;
    document.removeEventListener('keydown', onKeydown, true);
  }

  function onKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  async function currentVersion() {
    try {
      return window.saleskit && typeof window.saleskit.getAppVersion === 'function' ? await window.saleskit.getAppVersion() : '';
    } catch {
      return '';
    }
  }

  // A newer version on its way (downloaded in the background), with "Install now" once it is ready.
  async function updateStatusLine() {
    let status = null;
    try {
      status = window.saleskit && typeof window.saleskit.getUpdateStatus === 'function' ? await window.saleskit.getUpdateStatus() : null;
    } catch {}
    if (!status || (status.state !== 'downloading' && status.state !== 'ready')) return null;
    const line = element('div', 'updates-status');
    line.innerHTML = '<i class="bi bi-cloud-arrow-down-fill" aria-hidden="true"></i>';
    if (status.state === 'downloading') {
      line.appendChild(element('span', '', `Version ${status.version} is downloading${status.percent ? ` (${Math.round(status.percent)}%)` : ''}. It installs when the app is closed or idle.`));
    } else {
      line.appendChild(element('span', '', `Version ${status.version} is ready to install.`));
      const install = element('button', '', 'Install now');
      install.type = 'button';
      install.addEventListener('click', () => window.saleskit.installUpdate());
      line.appendChild(install);
    }
    return line;
  }

  async function open() {
    close();
    const version = await currentVersion();
    backdrop = element('div', 'updates-backdrop');
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) close();
    });
    const dialog = element('div', 'updates-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'updatesTitle');

    const header = element('div', 'updates-header');
    header.innerHTML = '<i class="bi bi-stars" aria-hidden="true"></i>';
    const heading = element('div');
    const title = element('h2', '', "What's new");
    title.id = 'updatesTitle';
    heading.append(title, element('p', '', version ? `You are on version ${version}.` : 'Changes in each version of Gigahertz Sales Tools.'));
    header.appendChild(heading);

    const body = element('div', 'updates-body');
    RELEASES.forEach((release) => {
      const section = element('section', 'updates-release');
      const name = element('h3', '', `Version ${release.version}`);
      name.appendChild(element('small', '', release.date));
      if (release.version === version) name.appendChild(element('span', 'updates-current', 'Installed'));
      const list = element('ul');
      release.changes.forEach((change) => list.appendChild(element('li', '', change)));
      section.append(name, list);
      body.appendChild(section);
    });

    const footer = element('div', 'updates-footer');
    const ok = element('button', '', 'Close');
    ok.type = 'button';
    ok.addEventListener('click', close);
    footer.appendChild(ok);

    const status = await updateStatusLine();
    dialog.append(...[header, status, body, footer].filter(Boolean));
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKeydown, true);
    ok.focus();
    try {
      if (version) localStorage.setItem(SEEN_KEY, version);
    } catch {}
  }

  // The header: next to the Price changes button (price-notify.js), before OSD / SMT.
  function addButton() {
    const modes = document.querySelector('.header-bar .btn-group[aria-label="Recommendation mode"]');
    if (!modes) return;
    let wrap = modes.closest('.header-actions');
    if (!wrap) {
      wrap = element('div', 'header-actions');
      wrap.style.display = 'flex';
      wrap.style.alignItems = 'center';
      wrap.style.gap = '10px';
      modes.replaceWith(wrap);
      wrap.appendChild(modes);
    }
    const button = element('button', 'btn btn-sm updates-button');
    button.type = 'button';
    button.id = 'btnUpdates';
    button.title = "What's new in each version";
    button.innerHTML = '<i class="bi bi-stars" aria-hidden="true"></i><span>Updates</span>';
    button.addEventListener('click', open);
    wrap.insertBefore(button, modes);
  }

  // Opens by itself once after the app updates to a version listed here.
  async function showAfterUpdate() {
    const version = await currentVersion();
    if (!version || !RELEASES.some((release) => release.version === version)) return;
    let seen = null;
    try {
      seen = localStorage.getItem(SEEN_KEY);
    } catch {
      return;
    }
    // Also shown once on a laptop that has never opened it.
    if (seen === version) return;
    setTimeout(() => {
      if (!document.querySelector('.price-notice-backdrop')) open();
    }, 2500);
  }

  function setup() {
    addButton();
    showAfterUpdate();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
})();
