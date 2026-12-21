# High Achievers: brand and logo

**Name:** High Achievers. In headlines, the A is the italic serif accent: High *A*chievers (`brand.accentName`).
**Tagline:** Economics, Business & Accounting for top grades.
**Everything brand-wide** (name, tagline, description, legal notice) lives in `src/config/brand.ts`.

## The logo: a folded-paper summit

A sky-blue paper peak with a white folded snow cap and a glass highlight, a mint foothill
behind it, a coral ridge in front, and a sunshine-yellow star above the top.

### Why this concept

Three concepts were drawn and judged at 16, 32, 64 and 240 px:

| Concept | Large | Small (favicon) | Verdict |
|---|---|---|---|
| A. Folded "HA" monogram | Bold and colourful | Turns into stripes at 16–32 px; letters stop reading | Rejected |
| B. Paper plane over a staircase | Charming story | Plane and steps merge into a blob at 32 px; reads as "travel" | Rejected |
| **C. Low-poly summit + star** | Papercraft facets, glass sheen, all four brand colours | Still a clear peak and star at 16 px | **Chosen** |

The summit says "high" and "achieve" without letters, so it works next to any wordmark and
on its own as an app icon. It is built from the same flat folded facets as the homepage's
paper planet, so the logo and the site feel like one world. The star gives it a single
bright focal point and something to animate.

## Files

| Version | File | Use |
|---|---|---|
| Logomark, colour | `public/brand/mark.svg` | App icon, social avatars |
| Logomark, one colour (navy / white) | `public/brand/mark-mono.svg`, `mark-white.svg` | Print, stamps, photos |
| Wordmark (light / dark / one colour / white) | `public/brand/wordmark*.svg` | Where the mark is already shown |
| Horizontal lockup (light / dark / mono / white) | `public/brand/logo-horizontal*.svg` | Documents, emails, partner pages |
| Stacked lockup (light / dark / mono / white) | `public/brand/logo-stacked*.svg` | Square spaces, posters |
| Favicon | `src/app/icon.svg`, `src/app/favicon.ico` (16/32/48), `public/icons/favicon-16/32.png` | Browser tabs |
| Apple touch icon | `src/app/apple-icon.png` (180) | iOS home screen |
| PWA icons | `public/icons/icon-192.png`, `icon-512.png`, `maskable-512.png`, `src/app/manifest.ts` | Android / installed app |
| Share image | `src/app/opengraph-image.png`, `twitter-image.png` (1200×630) + `.alt.txt` | Links shared on WhatsApp, LinkedIn, X… |

"Dark" files have white text for navy backgrounds; the colour mark works on both. The
wordmark in the files is outlined (no font needed). On the site it is live text
(`<Wordmark>`), so it stays crisp and selectable.

**Regenerate** after changing the mark (pieces are in `src/components/marketing/logo.tsx`
and `scripts/brand/gen-logo.cjs`, keep them in step):

```
npm i --no-save opentype.js @fontsource/fredoka @fontsource/instrument-serif
node scripts/brand/gen-logo.cjs . && node scripts/brand/render-icons.cjs "$PWD"
```

## On the site

| Where | Component |
|---|---|
| Site header, footer, auth pages, consent page, dashboard sidebar | `<Logo>` (horizontal) |
| First-visit loader | `<LogoMark>` + name, animated |
| Anything else | `<LogoMark tone="mono">` takes `currentColor` |

## Motion

- **Loader intro (~1.5 s):** the paper pieces fly in from all sides, spinning, and land with
  a springy fold (centre pieces first); the star pops on at 0.7 s; the two words slide up at
  0.8 s. Then the loader splits open as before.
- **Header hover / tap (≈560 ms):** the summit squashes and springs back like pressed card,
  the foothills follow 70 ms later, the star hops and turns a quarter.
- Transform and opacity only. With reduced motion the loader doesn't play (as before) and
  the hover is off.

## Rules

- Keep clear space of half the mark's height around any lockup.
- Smallest sizes: mark 16 px, horizontal lockup 120 px wide.
- Don't recolour individual facets, rotate the mark, or put the colour mark on busy photos
  (use the white one-colour version).
