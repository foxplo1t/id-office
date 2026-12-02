"""Writes the site's HTML pages from one shared header/footer.

Run from the project root:  python tools/build_pages.py
Text in the pages is the English fallback; js/i18n.js holds both languages.
"""
import hashlib
import json
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / 'site'


# Every script and stylesheet gets ?v=<hash of its contents>, so a browser fetches a changed file at once
# instead of serving its cached copy. Modules importing each other ('./tower.js') are remapped through the
# import map to the same versioned URLs. Re-run this script after editing anything in site/js or site/css.
def _v(rel):
    return hashlib.sha1((SITE / rel).read_bytes()).hexdigest()[:10]


MODULES = sorted(p.name for p in (SITE / 'js').glob('*.js'))
IMPORT_MAP = json.dumps({'imports': {
    'three': './vendor/three/three.module.min.js',
    'three/addons/': './vendor/three/addons/',
    **{f'./js/{m}': f'./js/{m}?v={_v("js/" + m)}' for m in MODULES},
}}, indent=None)


def versioned(html):
    return re.sub(r'(src|href)="((?:js|css|vendor|assets/fonts)/[^"?]+\.(?:js|css))"',
                  lambda m: f'{m.group(1)}="{m.group(2)}?v={_v(m.group(2))}"', html)

ARROW = '<svg class="arrow" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 4v8H4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>'
ARROW_R = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 7h12M8 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>'

NAV = [('index.html', 'nav.home', 'Home'), ('about.html', 'nav.about', 'About'), ('projects.html', 'nav.projects', 'Projects'),
       ('services.html', 'nav.services', 'Services'), ('contact.html', 'nav.contact', 'Contact')]


def head(title_key, title, desc, extra=''):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#eeece7">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<link rel="preload" href="assets/fonts/OpenSans-300-800-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="assets/fonts/fonts.css">
<link rel="stylesheet" href="css/site.css">
<script type="importmap">{IMPORT_MAP}</script>
<script>/* logo trial: ?logo=1 starts the logo green and turns it to the outline on hover, ?logo=0 switches back; remembered per browser */try{{var q=new URLSearchParams(location.search).get('logo');if(q==='1')localStorage.setItem('id-logo','inv');if(q==='0')localStorage.removeItem('id-logo');if(localStorage.getItem('id-logo')==='inv')document.documentElement.classList.add('logo-inv')}}catch(e){{}}</script>
{extra}</head>
'''


def header(current):
    links = '\n      '.join(
        f'<a href="{href}" data-i18n="{key}"{" aria-current=\"page\"" if href == current else ""}>{label}</a>' for href, key, label in NAV)
    return f'''<header class="header">
  <a class="logo" href="index.html" aria-label="id office: Architectural design. Building construction. Home">
    <svg viewBox="0 0 390 100" aria-hidden="true" focusable="false">
      <rect class="logo__fill" x="2.5" y="2.5" width="95" height="95"/>
      <path class="logo__box" d="M2.5 2.5H97.5V97.5H2.5Z" pathLength="1"/>
      <path class="logo__stroke" d="M37 42.5V69.4" pathLength="1"/>
      <path class="logo__stroke" d="M67.5 26.8V69.4H53.8a5 5 0 0 1-5-5V45.6a5 5 0 0 1 5-5H67.5" pathLength="1"/>
      <rect class="logo__dot" x="33.9" y="25.8" width="6.2" height="6.8" rx="2"/>
      <g class="logo__type"><text x="113" y="40" textLength="272" lengthAdjust="spacingAndGlyphs"><tspan class="logo__ink">ARCHITECTURAL </tspan><tspan>DESIGN.</tspan></text><text x="113" y="75" textLength="272" lengthAdjust="spacingAndGlyphs"><tspan class="logo__ink">BUILDING </tspan><tspan>CONSTRUCTION.</tspan></text></g>
    </svg>
  </a>
  <div class="header__right">
    <nav class="nav" aria-label="Main">
      {links}
    </nav>
    <div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="true">EN</button><span aria-hidden="true">|</span><button type="button" data-lang="el" aria-pressed="false">GR</button></div>
    <button class="menu-btn" type="button" aria-expanded="false" data-i18n="nav.menu">Menu</button>
  </div>
</header>
<div class="menu">
  <nav aria-label="Main">
    {links}
  </nav>
  <div class="menu__foot">
    <div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="true">EN</button><span aria-hidden="true">|</span><button type="button" data-lang="el" aria-pressed="false">GR</button></div>
    <a href="tel:+302106898165">+30 210 689 8165</a>
    <a href="mailto:intzi@idoffice.eu">intzi@idoffice.eu</a>
  </div>
</div>
'''


FOOTER = '''<footer class="footer">
  <div class="wrap">
    <div class="footer__grid">
      <div>
        <h2 data-i18n="footer.find">Find us</h2>
        <p data-i18n="contact.address">63 Marathonos Av. &amp; 1 Papanikoli str.<br>Gerakas 153 44</p>
      </div>
      <ul>
        <li>T <a href="tel:+302106898165">+30 210 689 8165</a></li>
        <li>T2 <a href="tel:+302106825295">+30 210 682 5295</a></li>
        <li><a href="mailto:intzi@idoffice.eu">intzi@idoffice.eu</a></li>
      </ul>
      <div>
        <h2 data-i18n="footer.follow">Follow us</h2>
        <ul>
          <li><a href="https://www.facebook.com/id.architects" target="_blank" rel="noopener">Facebook</a></li>
          <li><a href="https://www.instagram.com/id.architects/" target="_blank" rel="noopener">Instagram</a></li>
        </ul>
      </div>
      <img class="footer__mark" src="assets/brand/id-mark.svg" alt="" width="64" height="64">
    </div>
    <div class="footer__bottom"><span>© 2001–<span class="year">2026</span> <span data-i18n="footer.rights">id [iNNOVATIVE dESIGN]</span></span><span>Gerakas, Athens</span></div>
  </div>
</footer>
'''


def page(filename, title_key, title, desc, body_class, main, scripts, footer=True, extra_head=''):
    html = head(title_key, title, desc, extra_head)
    html += f'<body class="{body_class}" data-title="{title_key}">\n'
    html += header(filename)
    html += main
    if footer:
        html += FOOTER
    html += scripts
    html += '</body>\n</html>\n'
    (SITE / filename).write_text(versioned(html), encoding='utf-8')
    print('wrote', filename)


LENIS = '<script src="vendor/lenis.min.js"></script>\n'

# ---------------------------------------------------------------- Home
page('index.html', 'meta.home', 'id office · Architectural design. Building construction.',
     'id [iNNOVATIVE dESIGN]: engineers and interior space architects in Gerakas, Athens, since 2001. Study, building permissions and construction.',
     'home', '''<main class="stage" id="stage">
  <canvas aria-hidden="true"></canvas>
  <h1 class="sr-only">id office: architectural design, building construction</h1>
  <nav class="sr-only" aria-label="Projects" id="sr-projects"></nav>
  <noscript><p class="nogl">This page needs JavaScript. <a href="projects.html">See all projects</a>.</p></noscript>
</main>
<div class="view-toggle" aria-label="View">
  <a href="index.html" aria-current="page" data-i18n="home.view.spiral">Spiral</a><i aria-hidden="true"></i><a href="projects.html" data-i18n="home.view.list">List</a>
</div>
<div class="intro-words" aria-hidden="true"></div>
<a class="pill" href="projects.html" id="pill" hidden>
  <span class="pill__thumb"><img alt="" width="40" height="40"></span>
  <span class="pill__text"><span class="pill__title"></span><span class="pill__cat"></span></span>
</a>
<div class="floor" aria-hidden="true"><span data-i18n="home.floor">Floor</span><b id="floor-n">0</b><span id="floor-total">/ 47</span></div>
<p class="hint" id="hint"><svg viewBox="0 0 12 18" aria-hidden="true"><rect x=".6" y=".6" width="10.8" height="16.8" rx="5.4" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6 4v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span data-i18n="home.hint">Scroll to go up</span></p>
''', '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/home.js"></script>\n', footer=False)

# ---------------------------------------------------------------- Projects
page('projects.html', 'meta.projects', 'Projects · id office', 'Residences, commercial spaces, offices, interior design, renovations and constructions by id office since 2001.',
     'projects-page', f'''<main class="page" style="padding-top: var(--header)">
  <div class="wrap">
    <div class="projects-head">
      <h1 class="page-title" data-i18n="projects.title">Projects</h1>
      <div class="filters" id="filters" role="group" aria-label="Filter projects"></div>
    </div>
    <div class="grid" id="grid"></div>
  </div>
</main>
''', LENIS + '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/projects.js"></script>\n')

# ---------------------------------------------------------------- Single project
page('project.html', 'meta.projects', 'Project · id office', 'A project by id office.',
     'project-page', f'''<main class="page">
  <div class="wrap">
    <a class="back" href="projects.html">{ARROW_R}<span data-i18n="project.back">All projects</span></a>
    <div class="p-head">
      <h1 class="page-title" id="p-title"></h1>
      <div class="p-head__meta"><span id="p-cat"></span><span id="p-count"></span></div>
    </div>
    <figure class="p-cover" id="p-cover" style="margin-inline:0"></figure>
    <div class="p-gallery" id="p-gallery"></div>
    <div id="p-before"></div>
    <a class="p-next" id="p-next" href="projects.html">
      <div><span class="p-next__label" data-i18n="project.next">Next project</span><span class="p-next__title"></span></div>
      <div class="p-next__img"><img alt="" loading="lazy"></div>
    </a>
  </div>
</main>
<div class="lightbox" id="lightbox" hidden role="dialog" aria-modal="true" aria-label="Photo">
  <img alt="">
  <button class="lightbox__prev" type="button" aria-label="Previous photo">{ARROW_R}</button>
  <button class="lightbox__next" type="button" aria-label="Next photo">{ARROW_R}</button>
  <button class="lightbox__close" type="button" data-i18n="nav.close">Close</button>
  <span class="lightbox__count"></span>
</div>
''', LENIS + '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/project.js"></script>\n')

# ---------------------------------------------------------------- About
page('about.html', 'meta.about', 'About · id office', 'Since 2001, id [iNNOVATIVE dESIGN] has consisted of experienced engineers and interior space architects.',
     'about-page', '''<main class="page">
  <div class="wrap">
    <h1 class="page-title enter" data-i18n="about.title">About</h1>
    <div class="about-grid">
      <p class="lead enter enter-2" data-i18n="about.lead">Since 2001, when it was founded, id [iNNOVATIVE dESIGN] has consisted of experienced engineers and interior space architects.</p>
      <div class="body enter enter-3">
        <p data-i18n="about.p1">It deals mainly with study &amp; design, building permissions and construction of miscellaneous forms and styles of architectural projects. It delivers complete solutions with absolute consistency and concordance to the needs of its clients.</p>
        <p data-i18n="about.p2">The team’s main goal is design quality, perfection in construction and compliance with the deadlines and given budget.</p>
        <p><a class="link-under" href="projects.html" data-i18n="about.more">See the projects</a></p>
      </div>
    </div>
    <figure class="about-figure">
      <img src="assets/img/project-in-vari/F-00-cover.webp" alt="Project in Vari at dusk" loading="lazy" decoding="async" width="960" height="526">
      <img src="assets/img/house-in-ekali-2/IMG_6803-1-cover.webp" srcset="assets/img/house-in-ekali-2/IMG_6803-1-cover-1200.webp 1200w, assets/img/house-in-ekali-2/IMG_6803-1-cover.webp 1600w" sizes="(max-width: 640px) 100vw, 40vw" alt="House in Ekali" loading="lazy" decoding="async" width="1600" height="1200">
    </figure>
    <section class="clients" aria-labelledby="clients-title">
      <h2 class="h2" id="clients-title" data-i18n="about.clients">They trust id office</h2>
      <ul id="clients"></ul>
    </section>
  </div>
</main>
''', LENIS + '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/about.js"></script>\n')

# ---------------------------------------------------------------- Services
svc = ''
for i in range(1, 5):
    svc += f'''      <article class="service">
        <span class="service__n" aria-hidden="true">{i}.</span>
        <div>
          <h2 class="h2" data-i18n="s{i}.t"></h2>
          <p class="service__q" data-i18n="s{i}.q"></p>
          <p class="service__a" data-i18n="s{i}.a"></p>
        </div>
        <div><dl data-list="s{i}.d"></dl><p class="service__note" data-i18n="s{i}.note" data-optional></p></div>
      </article>
'''
page('services.html', 'meta.services', 'Services · id office', 'Project study, construction, renovation and interior architecture, supervision and project management.',
     'services-page', f'''<main class="page">
  <div class="wrap">
    <h1 class="page-title enter" data-i18n="services.title">What we do</h1>
    <p class="page-sub enter enter-2" data-i18n="services.sub">id architecture services</p>
    <div class="services">
{svc}    </div>
    <div class="services-cta">
      <p class="h2" data-i18n="services.cta">How about working together… as one?</p>
      <a class="btn" href="contact.html"><span data-i18n="nav.contact">Contact</span>{ARROW}</a>
    </div>
  </div>
</main>
''', LENIS + '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/services.js"></script>\n')

# ---------------------------------------------------------------- Contact
# Same order as the original contact page: title, the green office band with the letter, the three ways in, the map.
MAPS = 'https://www.google.com/maps/search/?api=1&amp;query=Marathonos+63+Gerakas+15344'
LAT, LON = 38.0094, 23.8518
OSM = f'https://www.openstreetmap.org/export/embed.html?bbox={LON - 0.0042:.4f}%2C{LAT - 0.0021:.4f}%2C{LON + 0.0042:.4f}%2C{LAT + 0.0021:.4f}&amp;layer=mapnik'
page('contact.html', 'meta.contact', 'Contact · id office', '63 Marathonos Av. & 1 Papanikoli str., Gerakas 153 44. +30 210 689 8165, intzi@idoffice.eu',
     'contact-page', f'''<main class="page">
  <div class="wrap c-intro">
    <h1 class="page-title caps enter" data-i18n="contact.title">Let’s find a way together</h1>
    <p class="page-sub enter enter-2" data-i18n="contact.sub">The spirit you bring is more important than your budget. Fill some blanks and we’ll do the rest.</p>
  </div>

  <section class="c-band" aria-labelledby="letter-title">
    <div class="c-band__bg" aria-hidden="true"><img src="assets/img/office/office.webp" alt="" width="1600" height="849" decoding="async"></div>
    <div class="wrap c-band__inner">
      <h2 class="c-band__title caps" id="letter-title" data-i18n="form.title">How about working together… as one?</h2>
      <form class="letter" id="letter" novalidate>
        <p data-i18n="form.dear">Dear id team,</p>
        <p><span data-i18n="form.name">Hello, my name is</span>
          <span class="nw"><label class="blank"><span class="sr-only" data-i18n="form.name.ph">insert your name</span><input name="name" autocomplete="name" required data-i18n-ph="form.name.ph" placeholder="insert your name"></label>.</span></p>
        <p><span data-i18n="form.interest">I’m interested in</span>
          <span class="nw"><label class="blank"><span class="sr-only" data-i18n="form.interest.ph">message</span><input name="message" required data-i18n-ph="form.interest.ph" placeholder="message"></label>.</span></p>
        <p><span data-i18n="form.email">You can join me by email at</span>
          <label class="blank"><span class="sr-only" data-i18n="form.email.ph">email address</span><input name="email" type="email" autocomplete="email" required data-i18n-ph="form.email.ph" placeholder="email address"></label>
          <span data-i18n="form.phone">and/or call me at</span>
          <span class="nw"><label class="blank"><span class="sr-only" data-i18n="form.phone.ph">phone number</span><input name="phone" type="tel" autocomplete="tel" data-i18n-ph="form.phone.ph" placeholder="phone number"></label>.</span></p>
        <p data-i18n="form.thanks">Thank you.</p>
        <p class="letter__sign" aria-hidden="true"><span>—</span> <span class="letter__name"></span></p>
        <div class="letter__foot">
          <button class="send" type="submit"><span data-i18n="form.send">Send</span>{ARROW}</button>
          <p class="status" role="status" aria-live="polite"></p>
        </div>
      </form>
    </div>
  </section>

  <section class="wrap c-details" aria-label="Contact" data-i18n-label="nav.contact">
    <div class="c-row">
      <h2 class="c-row__k" data-i18n="contact.call">Call us</h2>
      <div class="c-row__v"><a class="c-link" href="tel:+302106898165"><span>+30 210 689 8165</span>{ARROW}</a><a class="c-link" href="tel:+302106825295"><span>+30 210 682 5295</span>{ARROW}</a></div>
    </div>
    <div class="c-row">
      <h2 class="c-row__k" data-i18n="contact.email">Email us</h2>
      <div class="c-row__v"><a class="c-link" href="mailto:intzi@idoffice.eu"><span>intzi@idoffice.eu</span>{ARROW}</a></div>
    </div>
    <div class="c-row">
      <h2 class="c-row__k" data-i18n="contact.visit">Pay us a visit</h2>
      <div class="c-row__v"><a class="c-link" href="{MAPS}" target="_blank" rel="noopener"><span data-i18n="contact.address">63 Marathonos Av. &amp; 1 Papanikoli str.<br>Gerakas 153 44</span>{ARROW}</a></div>
    </div>
  </section>

  <a class="c-map" href="{MAPS}" target="_blank" rel="noopener">
    <iframe src="{OSM}" title="Map of Gerakas around 63 Marathonos Av." loading="lazy" tabindex="-1" aria-hidden="true"></iframe>
    <span class="c-map__pin" aria-hidden="true"><img src="assets/brand/id-mark.svg" alt="" width="44" height="44"></span>
    <span class="c-map__cta"><span data-i18n="contact.map">Directions</span>{ARROW}</span>
  </a>
</main>
''', LENIS + '<script type="module" src="js/common.js"></script>\n<script type="module" src="js/contact.js"></script>\n')
