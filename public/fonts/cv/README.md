# Fonts for rendering CV PDFs

The CVs name system fonts (Arial, Georgia, Trebuchet MS). Servers such as Vercel lack them, so `/cv/render/:id` loads these stand-ins there under the same names. Nothing else uses them.

| CV font | Stand-in | Text width against the original |
| --- | --- | --- |
| Arial | Arimo | Identical, including Cyrillic and Greek |
| Georgia | Gelasio; Tinos for Cyrillic and Greek | Latin within 0.1%; Cyrillic and Greek 7 to 17% narrower |
| Trebuchet MS | Fira Sans | Regular identical, italic 2% and bold 4 to 7% narrower |
| Georgian, Armenian | Noto Sans | Georgian about 7% wider, Armenian within 1% |

Widths were compared with macOS fonts. Files come from Fontsource; each font's licence (SIL OFL 1.1) is beside it.
