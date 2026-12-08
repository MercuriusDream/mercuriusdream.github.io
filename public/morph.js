// Page morphs. Every page on this origin loads this file in its head, with morph.css.
//
// The markup says what takes part:
//   data-morph="title"        a part of the page. It travels to the part with the same name on the other page.
//   data-morph-row            a link that opens a page on this origin, or a sibling site.
//   data-morph-part="title"   inside a row: a part only while its row is the one opening or closing.
//   data-morph-turn="180"     the way an arrow points, in degrees clockwise from right.
//   data-morph-across="title" on a row that opens a sibling site: the parts its page has too.
//
// The page being left writes a note: where its row is, and where each of its parts on screen sits.
// The page being shown reads the note, names its matching parts, and tells morph.css where the
// window starts or ends. A part that is off screen on either page stays out of it.
//
// A row may also open a sibling site: a site of mine one level down, like
// yukigumo.mercuriusdream.com. That is another origin, and the browser carries nothing across.
// The row's plane makes the trip by itself, and the row's title with it where the sibling's page
// has it too. See "Sibling sites" below.
//
// A morph starts when the next page has a frame to show, so the next page is made ready before
// its link is pressed. See "Ahead of the press" at the end.
(() => {
  const NOTE = 'morph';
  const EASE = 'cubic-bezier(0.2, 0, 0, 1)';
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let visit = 0;
  let running = null;
  let cut = null;

  const rect = r => [r.left, r.top, r.width, r.height];

  // How far a plane is from each edge of the screen, and how long it takes to cross that.
  // A larger change takes longer: the time grows with the distance the plane's edge travels.
  function reach([x, y, w, h]) {
    const inset = { top: y, right: innerWidth - x - w, bottom: innerHeight - y - h, left: x };
    const distance = Math.max(0, ...Object.values(inset));
    return { inset, duration: Math.round(Math.min(360, Math.max(180, 100 + 1.25 * distance ** 0.75))) };
  }

  const onScreen = ([x, y, w, h]) => w > 0 && h > 0 && x < innerWidth && x + w > 0 && y < innerHeight && y + h > 0;

  // Where a part sits, and where its ink starts. For text that is its first line, which may be
  // lower or shorter than the box around it. Two copies of a part are matched by their ink.
  function measure(el) {
    const box = rect(el.getBoundingClientRect());
    let ink = box;
    if (el instanceof HTMLElement && el.tagName !== 'IMG') {
      const range = document.createRange();
      range.selectNodeContents(el);
      const line = range.getClientRects()[0];
      if (line) ink = rect(line);
    }
    return { box, ink, turn: Number(el.dataset.morphTurn ?? 0) };
  }

  function rowFor(path) {
    return [...document.querySelectorAll('a[data-morph-row]')].find(
      a => a.origin === location.origin && a.pathname === path,
    );
  }

  // A row may sit in a group that is folded shut, as under did and wrote on the home page
  // (App.jsx). Shut, it is not drawn and measures nothing, and a page closing into it would close
  // into the corner of the screen. So its group opens first, at once, and says so to its button.
  function reveal(row) {
    const group = row?.closest('[hidden]');
    if (!group) return;
    group.hidden = false;
    document.querySelector(`[aria-controls="${group.id}"]`)?.setAttribute('aria-expanded', 'true');
  }

  function adopt(row) {
    for (const el of row.querySelectorAll('[data-morph-part]')) el.dataset.morph = el.dataset.morphPart;
  }

  function name(el) {
    el.style.setProperty('view-transition-name', el.dataset.morph);
    el.style.setProperty('view-transition-class', 'morph-part');
  }

  function clear() {
    for (const el of document.querySelectorAll('[data-morph]')) {
      el.style.removeProperty('view-transition-name');
      el.style.removeProperty('view-transition-class');
      if (!el.getAttribute('style')) el.removeAttribute('style');
      if (el.dataset.morphPart) delete el.dataset.morph;
    }
    for (const side of ['top', 'right', 'bottom', 'left', 'dur']) root.style.removeProperty(`--morph-${side}`);
    if (!root.getAttribute('style')) root.removeAttribute('style');
  }

  // The note lives for one change of page.
  function take() {
    try {
      const note = JSON.parse(sessionStorage.getItem(NOTE));
      sessionStorage.removeItem(NOTE);
      return note;
    } catch {
      return null;
    }
  }

  function leave(note) {
    try {
      sessionStorage.setItem(NOTE, JSON.stringify(note));
    } catch {}
  }

  // The old copy starts as it is and ends at the new copy's size and place. The new copy starts
  // at the old one's and ends as it is. Both move by the same rule, so they stay on top of each other.
  function travel(part, from, to, duration) {
    const k = to.ink[3] / from.ink[3];
    const fx = from.ink[0] - from.box[0];
    const fy = from.ink[1] - from.box[1];
    const tx = to.ink[0] - to.box[0];
    const ty = to.ink[1] - to.box[1];
    let turn = (to.turn - from.turn) % 360;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;

    const pose = (x, y, scale, [, , w, h], degrees) =>
      `translate(${x}px, ${y}px) scale(${scale}) translate(${w / 2}px, ${h / 2}px) rotate(${degrees}deg) translate(${-w / 2}px, ${-h / 2}px)`;
    const timing = { duration, easing: EASE, fill: 'both' };

    root.animate(
      { transform: [pose(0, 0, 1, from.box, 0), pose(tx - k * fx, ty - k * fy, k, from.box, turn)] },
      { ...timing, pseudoElement: `::view-transition-old(${part})` },
    );
    root.animate(
      { transform: [pose(fx - tx / k, fy - ty / k, 1 / k, to.box, -turn), pose(0, 0, 1, to.box, 0)] },
      { ...timing, pseudoElement: `::view-transition-new(${part})` },
    );
  }

  addEventListener('pageswap', event => {
    visit += 1;
    clear();
    take();
    const to = event.activation?.entry?.url;
    if (!event.viewTransition || !to || still.matches) return;

    const row = rowFor(new URL(to).pathname);
    if (row) adopt(row);

    const parts = {};
    for (const el of document.querySelectorAll('[data-morph]')) {
      const place = measure(el);
      if (!onScreen(place.box)) continue;
      name(el);
      parts[el.dataset.morph] = place;
    }

    leave({
      from: location.pathname,
      to: new URL(to).pathname,
      row: row ? rect(row.getBoundingClientRect()) : null,
      parts,
    });
  });

  addEventListener('pagereveal', event => {
    const mine = (visit += 1);
    clear();
    const note = take();
    if (note?.to === location.pathname && !note.row) reveal(rowFor(note.from));
    const transition = event.viewTransition;
    if (!transition) return;

    running = transition;
    const done = () => {
      if (running === transition) running = null;
      if (mine === visit) clear();
    };
    transition.finished.then(done, done);

    // From here on it is a morph. Without a note, or under reduced motion, the pages crossfade.
    if (!transition.types || !note || note.to !== location.pathname || still.matches) return;

    // The note has a row when the last page opened this one from it. If not, this page may hold
    // the row the last page came out of.
    let type = 'grow';
    let plane = note.row;
    if (!plane) {
      const row = rowFor(note.from);
      if (!row) return;
      adopt(row);
      plane = rect(row.getBoundingClientRect());
      type = 'collapse';
    }

    const { inset, duration } = reach(plane);
    for (const side in inset) root.style.setProperty(`--morph-${side}`, `${inset[side]}px`);
    root.style.setProperty('--morph-dur', `${duration}ms`);
    transition.types.add(type);

    const pairs = [];
    for (const el of document.querySelectorAll('[data-morph]')) {
      const from = note.parts[el.dataset.morph];
      const to = measure(el);
      if (!from || !onScreen(to.box)) continue;
      name(el);
      pairs.push([el.dataset.morph, from, to]);
    }

    transition.ready.then(
      () => pairs.forEach(pair => travel(...pair, duration)),
      () => {},
    );
  });

  // Nobody waits for a change of page. While one runs, the browser gives every press to the page as
  // a whole, not to what is under the pointer. So a press ends it at once, and its click is passed
  // on to whatever it landed on.
  addEventListener(
    'pointerdown',
    () => {
      if (!running) return;
      cut = running.finished;
      running.skipTransition();
    },
    true,
  );

  addEventListener(
    'click',
    event => {
      const ended = cut;
      cut = null;
      if (!ended || event.target !== root) return;
      const { clientX, clientY, ctrlKey, metaKey, shiftKey, altKey } = event;
      const pass = () => {
        const under = document.elementFromPoint(clientX, clientY);
        if (!under || under === root) return;
        under.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, clientX, clientY, ctrlKey, metaKey, shiftKey, altKey }),
        );
      };
      ended.then(pass, pass);
    },
    true,
  );

  // Sibling sites.
  //
  // Leaving for one, the row's plane grows over this page and turns the sibling's colour. The
  // sibling starts on that colour and brings its contents in. Coming back, this page starts under
  // that colour, and the plane collapses into the row it came from.
  //
  // The plane is html::before. It is drawn while data-veil holds the sibling's name, and morph.css
  // gives each sibling its colour. Under reduced motion it fades where it is.
  //
  // A sibling whose page is headed with the row's title takes the title across too, and it moves
  // as it does into a page on this origin: while the plane grows, from the row to the heading. That
  // heading's place is measured ahead of the press (see "Where a sibling puts the title" below).
  // Nothing on screen survives the change of origin, so where the title stopped goes in the
  // address: the page being left adds #title=x,y,size,weight to the address it opens, where x and
  // y are where the title's ink starts on screen. The page arriving draws its own title there, in
  // that size and weight, moves it the rest of the way if there is any, and then the title itself
  // takes over. Coming back, the sibling sends its heading the same way, and it travels into the
  // row while the plane closes. A fragment is the one part of an address that neither server nor
  // cache sees, and the page arriving takes it off the address at once. Without a measurement the
  // title waits over the plane and the sibling's page moves it. Under reduced motion it stays where
  // it is.
  const COVER = '::before';
  let covering = [];
  let going = null; // 'out' while the plane grows and the visit is under way, 'back' while it collapses
  let held = null; // while a title is carried: the copies over the plane, and the title they stand for

  // The title this page was opened with, if any.
  const TITLE = /^#title=(-?[\d.]+),(-?[\d.]+),([\d.]+),(\d+)$/;
  let carried = null;
  const sent = TITLE.exec(location.hash);
  if (sent) {
    history.replaceState(history.state, '', location.pathname + location.search);
    carried = { ink: [Number(sent[1]), Number(sent[2])], size: Number(sent[3]), weight: sent[4] };
  }

  // The sibling a url belongs to: "yukigumo" for yukigumo.mercuriusdream.com. Null for anything else.
  function sibling(url) {
    try {
      const { protocol, hostname } = new URL(url);
      const tail = `.${location.hostname}`;
      return protocol === location.protocol && hostname.endsWith(tail) ? hostname.slice(0, -tail.length) : null;
    } catch {
      return null;
    }
  }

  function lift() {
    for (const animation of covering) animation.cancel();
    covering = [];
    going = null;
    root.removeAttribute('data-veil');
    drop();
  }

  function cover(row, opening) {
    for (const animation of covering) animation.cancel();
    const target = { pseudoElement: COVER, fill: 'both' };
    const fade = { opacity: opening ? [0, 1] : [1, 0] };

    if (still.matches) {
      covering = [root.animate(fade, { ...target, duration: 160 })];
    } else {
      const { inset, duration } = reach(rect(row.getBoundingClientRect()));
      const radius = getComputedStyle(row).borderTopLeftRadius;
      const atRow = {
        clipPath: `inset(${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px round ${radius})`,
        backgroundColor: getComputedStyle(row, '::before').backgroundColor,
      };
      const atScreen = {
        clipPath: `inset(0px round ${radius})`,
        backgroundColor: getComputedStyle(root, COVER).backgroundColor,
      };
      covering = [
        root.animate(opening ? [atRow, atScreen] : [atScreen, atRow], { ...target, duration, easing: EASE }),
        // It takes the row's place at the start, and gives it back at the end.
        opening
          ? root.animate(fade, { ...target, duration: duration * 0.15 })
          : root.animate(fade, { ...target, duration: duration * 0.3, delay: duration * 0.7 }),
      ];
    }
    return Promise.all(covering.map(animation => animation.finished));
  }

  // The title arriving with this page, if it came with one, settles into the row as the plane
  // closes; lift() then gives the row its own title back.
  function uncover(title) {
    const name = root.dataset.veil;
    if (name === undefined || going === 'back') return;
    drop();
    const row = [...document.querySelectorAll('a[data-morph-row]')].find(a => sibling(a.href) === name);
    if (!row) return lift();
    reveal(row);
    going = 'back';
    try {
      cover(row, false).then(lift, () => {});
      if (title) land(row, title);
    } catch {
      lift();
    }
  }

  // The row's title, when the sibling it opens takes it across.
  function titleOf(row) {
    const across = (row.dataset.morphAcross ?? '').split(' ');
    return across.includes('title') ? row.querySelector('[data-morph-part="title"]') : null;
  }

  // The copies of a carried title are drawn on a layer of their own over the plane (.morph-title in
  // morph.css), and the title itself waits under it, unseen.
  function hold(title) {
    drop();
    const layer = document.createElement('div');
    layer.className = 'morph-title';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    title.style.visibility = 'hidden';
    held = { layer, title, moving: [] };
    return layer;
  }

  function drop() {
    if (!held) return;
    for (const animation of held.moving) animation.cancel();
    held.layer.remove();
    held.title.style.removeProperty('visibility');
    if (!held.title.getAttribute('style')) held.title.removeAttribute('style');
    held = null;
  }

  // A copy of the title, in the title's own type or in another size and weight, with its ink
  // starting at `at`. It scales from where its ink starts. A moving copy is drawn on whole pixels,
  // so its box is put on whole pixels and its letters are set off inside it by the rest: they then
  // fall where the title's own do, not a fraction of a pixel to the side.
  const TYPE = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-optical-sizing',
    'font-feature-settings', 'font-variation-settings', 'font-kerning', 'line-height', 'letter-spacing',
    'word-spacing', 'text-rendering', '-webkit-font-smoothing', 'color'];

  function draw(layer, title, at, type) {
    const style = getComputedStyle(title);
    const copy = document.createElement('span');
    copy.textContent = title.textContent;
    for (const property of TYPE) copy.style.setProperty(property, style.getPropertyValue(property));
    if (type) {
      copy.style.fontSize = `${type.size}px`;
      copy.style.fontWeight = type.weight;
    }
    layer.append(copy);
    const { box, ink } = measure(copy);
    const [x, y] = [at[0] - (ink[0] - box[0]), at[1] - (ink[1] - box[1])];
    const [left, top] = [x, y].map(n => Math.floor(n * devicePixelRatio) / devicePixelRatio);
    copy.style.left = `${left}px`;
    copy.style.top = `${top}px`;
    copy.style.padding = `${y - top}px 0 0 ${x - left}px`;
    copy.style.transformOrigin = `${at[0] - left}px ${at[1] - top}px`;
    return { copy, height: ink[3] };
  }

  // Leaving for a sibling: the address to open. When the sibling takes the title across, the title
  // travels over the growing plane to where the sibling's heading will be, and lands as the plane
  // fills the screen. Its place and type when it stops go with the address.
  function send(row) {
    const title = titleOf(row);
    if (!title || still.matches) return row.href;
    const { ink } = measure(title);
    if (!onScreen(ink)) return row.href;
    const style = getComputedStyle(title);
    const layer = hold(title);
    const old = draw(layer, title, ink);
    let stop = { ink, size: parseFloat(style.fontSize), weight: style.fontWeight };
    const heading = headings.get(row.href);
    if (heading?.view === view()) {
      fly(old, draw(layer, title, heading.ink, heading), ink, heading.ink, reach(rect(row.getBoundingClientRect())).duration);
      stop = heading;
    }
    // The numbers go as they are: a place rounded by even a hundredth of a pixel can set the
    // letters on another fraction of a pixel there.
    const url = new URL(row.href);
    url.hash = `title=${stop.ink[0]},${stop.ink[1]},${stop.size},${stop.weight}`;
    return url.href;
  }

  // Where a sibling puts the title. Its page is laid out once, unseen and without its scripts, in a
  // frame the size of this window, and its heading measured there: where its ink starts, and its
  // size and weight. A page whose heading is not one line is left alone. The frame goes as soon as
  // the heading is measured, and a window of another size is measured again.
  const headings = new Map();
  const view = () => `${innerWidth}x${innerHeight}`;

  async function measureHeading(page, markup, base) {
    if (headings.get(page)?.view === view()) return;
    for (const script of markup.querySelectorAll('script')) script.remove();
    const at = markup.createElement('base');
    at.href = base;
    markup.head.prepend(at);
    const frame = document.createElement('iframe');
    frame.className = 'morph-measure';
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.width = `${innerWidth}px`;
    frame.style.height = `${innerHeight}px`;
    const loaded = new Promise(done => frame.addEventListener('load', done, { once: true }));
    frame.srcdoc = `<!doctype html>${markup.documentElement.outerHTML}`;
    const size = view();
    document.body.append(frame);
    try {
      await loaded;
      const doc = frame.contentDocument;
      const heading = doc.querySelector('h1');
      if (!heading) return;
      // Laid out once so its fonts are asked for, then measured in them.
      heading.getBoundingClientRect();
      await doc.fonts.ready;
      const range = doc.createRange();
      range.selectNodeContents(heading);
      const lines = range.getClientRects();
      const style = frame.contentWindow.getComputedStyle(heading);
      if (lines.length === 1 && size === view()) {
        headings.set(page, { view: size, ink: [lines[0].left, lines[0].top], size: parseFloat(style.fontSize), weight: style.fontWeight });
      }
    } finally {
      frame.remove();
    }
  }

  // Arriving from a sibling with its title: it starts where the sibling's page left it, in that
  // page's size and weight, and travels into the row's title as the plane closes into the row. Two
  // copies make the trip, one in each page's type. They move by the same rule, so they stay one
  // title, and the sibling's type gives way to this page's on the way, as a shared part does in a
  // morph between two pages here. A title with nowhere on screen to go fades where it is.
  function land(row, from) {
    const title = titleOf(row);
    if (!title || still.matches) return;
    const to = measure(title).ink;
    const layer = hold(title);
    const old = draw(layer, title, from.ink, from);
    if (!onScreen(to)) {
      held.moving.push(old.copy.animate({ opacity: [1, 0] }, { duration: 90, easing: 'linear', fill: 'both' }));
      return;
    }
    fly(old, draw(layer, title, to), from.ink, to, reach(rect(row.getBoundingClientRect())).duration);
  }

  // Two copies of the title on one trip, from one place to another, over the plane's time and on
  // its curve. The old copy grows or shrinks to the new one's size as it fades, and the new one
  // from the old one's size as it comes in, as the two pictures of a part do in a morph here.
  function fly(old, own, from, to, duration) {
    const k = own.height / old.height;
    const [x, y] = [to[0] - from[0], to[1] - from[1]];
    const timing = { duration, easing: EASE, fill: 'both' };
    held.moving.push(
      old.copy.animate({ transform: ['none', `translate(${x}px, ${y}px) scale(${k})`], opacity: [1, 0] }, timing),
      own.copy.animate({ transform: [`translate(${-x}px, ${-y}px) scale(${1 / k})`, 'none'], opacity: [0, 1] }, timing),
    );
  }

  addEventListener('click', event => {
    const row = event.target.closest?.('a[data-morph-row]');
    const name = row && sibling(row.href);
    if (!name || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (going === 'out') return;
    going = 'out';
    root.dataset.veil = name;
    const href = send(row);
    const go = () => {
      location.assign(href);
      // If the visit is cancelled, the page comes back.
      setTimeout(uncover, 3000);
    };
    try {
      cover(row, true).then(go, () => {});
    } catch {
      go();
    }
  });

  // Arriving from a sibling, the page starts under the sibling's colour. The plane collapses as
  // soon as its row is on the page, which is the first frame: it does not wait for the scripts.
  // A title that came along starts on the same frame.
  const from = sibling(document.referrer);
  if (from && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
    root.dataset.veil = from;
    const arrive = () => {
      const parsed = [...document.querySelectorAll('a[data-morph-row]')].some(a => sibling(a.href) === from);
      if (parsed || document.readyState !== 'loading') uncover(carried);
      else requestAnimationFrame(arrive);
    };
    requestAnimationFrame(arrive);
  }

  // The browser's back button restores this page as it was left: covered.
  addEventListener('pageshow', event => {
    if (event.persisted) uncover();
  });

  // Ahead of the press.
  //
  // A morph cannot start before the next page has a frame to show. If that page still has to be
  // fetched, the press waits for the network and the morph comes late. So every page a link here
  // opens with a morph is made ready beforehand: once when this page has settled, and again when
  // the pointer or the focus reaches the link, because what was fetched goes stale in minutes.
  //
  // Ready is two things. A page on this origin is drawn ahead of time where the browser does that
  // (speculation rules), and the press swaps it in whole. And for every page, sibling sites
  // included, the page and what its first frame waits for are fetched into the cache: its
  // stylesheets, its scripts, and what it preloads.
  const FIRST_FRAME = 'link[rel~="stylesheet"][href], link[rel~="preload"][href], link[rel~="modulepreload"][href], script[src]';
  const AGAIN_AFTER = 5000;
  const readied = new Map();
  let ahead = null;

  // The page a link opens with a morph. Null for every other link.
  function opens(a) {
    if (!(a instanceof HTMLAnchorElement) || a.target === '_blank' || a.hasAttribute('download')) return null;
    if (a.origin === location.origin) return a.pathname === location.pathname ? null : a.origin + a.pathname;
    return a.matches('[data-morph-row]') && sibling(a.href) !== null ? a.href : null;
  }

  async function ready(page) {
    if (navigator.connection?.saveData || Date.now() - readied.get(page) < AGAIN_AFTER) return;
    readied.set(page, Date.now());
    try {
      const response = await fetch(page);
      if (!response.ok) return;
      const markup = new DOMParser().parseFromString(await response.text(), 'text/html');
      for (const el of markup.querySelectorAll(FIRST_FRAME)) {
        if (el.media && !matchMedia(el.media).matches) continue;
        const url = new URL(el.getAttribute('href') ?? el.getAttribute('src'), response.url);
        fetch(url, { mode: 'no-cors' }).catch(() => {});
      }
      const row = [...document.querySelectorAll('a[data-morph-row]')].find(a => a.href === page);
      if (row && titleOf(row) && sibling(page) !== null) await measureHeading(page, markup, response.url);
    } catch {}
  }

  function drawAhead(pages) {
    ahead?.remove();
    ahead = null;
    if (!pages.length || !HTMLScriptElement.supports?.('speculationrules')) return;
    ahead = document.createElement('script');
    ahead.type = 'speculationrules';
    ahead.textContent = JSON.stringify({ prerender: [{ source: 'list', urls: pages }] });
    document.head.append(ahead);
  }

  function readyAll() {
    const pages = [...new Set([...document.links].map(opens).filter(Boolean))];
    drawAhead(pages.filter(page => new URL(page).origin === location.origin));
    pages.forEach(ready);
  }

  // After this page's own loading, and after its own morph or its plane's collapse, so that
  // nothing here competes with them. A page that is itself only drawn ahead, or sits in a tab
  // nobody is looking at, has no frames: it waits here until it is shown.
  async function settled() {
    if (document.readyState !== 'complete') await new Promise(done => addEventListener('load', done, { once: true }));
    await new Promise(requestAnimationFrame);
    await running?.finished.catch(() => {});
    await Promise.allSettled(covering.map(animation => animation.finished));
    await new Promise(done => (window.requestIdleCallback ?? setTimeout)(done));
  }

  settled().then(readyAll);

  function nearing(event) {
    const page = opens(event.target.closest?.('a[href]'));
    if (page) ready(page);
  }

  addEventListener('pointerover', nearing, { passive: true });
  addEventListener('focusin', nearing);

  // The browser's back button restores this page with what it had made ready, however long ago.
  addEventListener('pageshow', event => {
    if (event.persisted) settled().then(readyAll);
  });
  // Leaving for another site.
  //
  // A link to another site asks first, on every page here: its dialog grows out of the plane that
  // was pressed, the way a page here grows out of its row, and folds back into it when dismissed.
  // Its own link opens the site in a new tab, so the browser sees the press it is and this page
  // stays where it was, a film on it still playing. Rows, pages here and mail open as they always
  // did, and so does a press with a modifier key or another button: that already asks for a tab.
  //
  // fold() is shared with the home page, whose did and wrote groups grow out of their buttons the
  // same way (App.jsx): it is window.morph.fold.

  // A plane between where it rests and another one's place: one movement on the compositor, timed
  // as reach() times a page's plane, by how far its edges travel. The plane (the element's
  // ::before) moves rather than clips, so its contents wait until it is nearly round them, and
  // leave at once. Under reduced motion it fades where it is. --leave-dur is how long it took,
  // for whatever comes and goes with it.
  function fold(el, at, opening) {
    if (still.matches) {
      el.style.setProperty('--leave-dur', '160ms');
      return [el.animate({ opacity: opening ? [0, 1] : [1, 0] }, { duration: 160, fill: 'both' })];
    }
    const to = el.getBoundingClientRect();
    const from = at.getBoundingClientRect();
    const travel = Math.max(...['left', 'top', 'right', 'bottom'].map(side => Math.abs(from[side] - to[side])));
    const duration = Math.round(Math.min(360, Math.max(180, 100 + 1.25 * travel ** 0.75)));
    const atFrom = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
    const plane = { pseudoElement: '::before', fill: 'both' };
    el.style.setProperty('--leave-dur', `${duration}ms`);
    return [
      el.animate({ transform: opening ? [atFrom, 'none'] : ['none', atFrom] }, { ...plane, duration, easing: EASE }),
      opening
        ? el.animate({ opacity: [0, 1] }, { ...plane, duration: duration * 0.15 })
        : el.animate({ opacity: [1, 0] }, { ...plane, duration: duration * 0.3, delay: duration * 0.7 }),
      // In once the plane is nearly round them, so they never stand outside it; out within the
      // first frames, before the plane has left them.
      opening
        ? el.firstElementChild.animate({ opacity: [0, 0, 1, 1], offset: [0, 0.55, 0.85, 1] }, { duration, fill: 'both' })
        : el.firstElementChild.animate({ opacity: [1, 0] }, { duration: duration * 0.1, fill: 'both' }),
    ];
  }

  window.morph = { fold };

  function away(a) {
    if (!(a instanceof HTMLAnchorElement) || a.hasAttribute('download') || a.matches('[data-morph-row]')) return false;
    return /^https?:$/.test(a.protocol) && a.origin !== location.origin;
  }

  // What the dialog shows of an address below its host: nothing, when the address is only the host;
  // else the address without https://, and with escapes like %20 read back.
  function shown(url) {
    if (url.pathname === '/' && !url.search && !url.hash) return '';
    const text = url.href.replace(/^https:\/\//, '');
    try {
      return decodeURI(text);
    } catch {
      return text;
    }
  }

  let asking = null;

  function dialog() {
    if (asking) return asking;
    const el = document.createElement('dialog');
    el.className = 'leave';
    el.tabIndex = -1;
    el.setAttribute('aria-labelledby', 'leave-title');
    el.setAttribute('aria-describedby', 'leave-url');
    el.innerHTML =
      '<div class="leave-body"><p class="leave-title" id="leave-title"></p><p class="leave-url" id="leave-url"></p>' +
      '<div class="leave-actions"><a class="leave-button" target="_blank" rel="noopener noreferrer">Open</a>' +
      '<button class="leave-button leave-quiet" type="button">Cancel</button></div></div>';
    const [go, stay] = el.querySelectorAll('.leave-button');
    asking = { el, go, link: null, moving: [], pressed: false };

    const shut = () => {
      if (!el.open || 'shut' in el.dataset) return;
      el.dataset.shut = '';
      for (const animation of asking.moving) animation.cancel();
      asking.moving = fold(el, asking.link, false);
      Promise.all(asking.moving.map(animation => animation.finished)).then(() => el.close(), () => {});
    };

    go.addEventListener('click', shut);
    stay.addEventListener('click', shut);
    el.addEventListener('cancel', event => {
      event.preventDefault();
      shut();
    });
    // The fog dismisses it, but only for a press that began and ended there, and not for the second
    // half of a double click on the link that opened it, nor for a drag out of the address.
    el.addEventListener('pointerdown', event => (asking.pressed = event.target === el));
    el.addEventListener('click', event => {
      if (event.target === el && asking.pressed && event.detail < 2) shut();
    });
    // However it closed, it opens next time from nothing.
    el.addEventListener('close', () => {
      for (const animation of asking.moving) animation.cancel();
      asking.moving = [];
      delete el.dataset.shut;
      el.removeAttribute('style');
      delete root.dataset.leaving;
    });
    document.body.append(el);
    return asking;
  }

  addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!away(link) || asking?.el.contains(link) || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const { el, go } = dialog();
    if (el.open) return;
    const url = new URL(link.href);
    el.querySelector('.leave-title').textContent = `Open ${url.host.replace(/^www\./, '')}?`;
    const below = el.querySelector('.leave-url');
    below.textContent = shown(url);
    below.hidden = !below.textContent;
    go.href = url.href;
    asking.link = link;
    // The page holds still under it; a page that scrolls keeps its scrollbar's room.
    root.dataset.leaving = root.scrollHeight > root.clientHeight ? 'gutter' : '';
    // Opened from the keyboard (a click with no presses behind it), Open takes the focus, ready for
    // Enter. Opened by a pointer, the dialog itself does, so no ring is drawn round Open for a press
    // that never came from the keys; Tab reaches Open from there.
    const keys = event.detail === 0;
    el.toggleAttribute('autofocus', !keys);
    go.toggleAttribute('autofocus', keys);
    el.showModal();
    (keys ? go : el).focus();
    asking.moving = fold(el, link, true);
  });
})();
