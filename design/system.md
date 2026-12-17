# Fulbo design system

Source: `frontend/src/index.css`.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `--primary` | `#0b2818` | Application background | `frontend/src/index.css` |
| `--secondary` | `#ffffff` | Primary foreground | `frontend/src/index.css` |
| `--text-soft` | `#d7e3dc` | Supporting text | `frontend/src/index.css` |
| `--line` | `#1f4a32` | Borders and dividers | `frontend/src/index.css` |

## Typography

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| body | `Source Sans 3, sans-serif` | Body and controls | `frontend/src/index.css` |
| headings | `Space Grotesk, sans-serif` | `h1`, `h2`, `h3` | `frontend/src/index.css` |

## Spacing

No spacing tokens are declared. Existing forms use responsive `clamp()` spacing. Source: `frontend/src/pages/tournaments/form/FormPage.module.css`.

## Radius

No global radius tokens are declared. Tournament forms use 13–24px rounded controls and cards. Source: `frontend/src/pages/tournaments/form/FormPage.module.css`.

## Shadows

No global token is declared. Tournament cards use a soft dark elevation shadow. Source: `frontend/src/pages/tournaments/form/FormPage.module.css`.

## Motion

No global motion token is declared. Tournament forms use a 0.55s entrance and a 0.2s hover transition; all new movement must remain nonessential. Source: `frontend/src/pages/tournaments/form/FormPage.module.css`.

## Component rules

- Use the dark green surface with white primary and soft green-gray supporting text.
- Use `Space Grotesk` for headings and `Source Sans 3` for controls and body text.
- Show a visible gold-toned focus ring on interactive controls, matching the tournament form.
- Keep the work task and its action in the initial viewport; preserve clear loading, empty, and error states.
