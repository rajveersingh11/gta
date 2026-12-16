---
name: NCR FreightOS
description: A serious, operational freight dispatch and compliance workspace
colors:
  neutral-bg: "#f6f4f1"
  neutral-ink: "#24211f"
  primary: "#e85d3f"
  highlight: "#f4d06f"
  surface-dark: "#24211f"
  surface-panel: "#181614"
  success: "#059669"
  transit: "#0284c7"
  warning: "#d97706"
  danger: "#e11d48"
typography:
  display:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.625
  label-mono:
    fontFamily: "JetBrains Mono"
    fontSize: "0.625rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0"
  label-xs:
    fontFamily: "Plus Jakarta Sans"
    fontSize: "0.6875rem"
    fontWeight: 700
    lineHeight: 1.25
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: "12px 20px"
  button-primary-hover:
    backgroundColor: "#d14c30"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: "12px 20px"
  button-highlight:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.neutral-ink}"
    rounded: "{rounded.lg}"
    padding: "12px 20px"
  status-chip:
    backgroundColor: "#f5f5f4"
    textColor: "#44403c"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
---

# Design System: NCR FreightOS

## Overview

**Creative North Star: "The Operational Dispatch Desk"**

NCR FreightOS should feel like a dependable operations console: serious, legible, and grounded in freight paperwork, gate checks, payments, and vehicle status. Warm stone backgrounds keep the interface approachable, while charcoal structures and orange actions communicate urgency and control. Amber, green, sky, indigo, and teal are reserved for operational states rather than decorative color.

The system is functional rather than theatrical. Typography establishes hierarchy, borders separate data, and restrained corners keep dense workflows usable. The visual language must never imitate a generic SaaS dashboard or turn compliance language into decorative "technical" styling.

**Key Characteristics:**
- Charcoal dispatch chrome with warm stone workspace surfaces
- High-visibility orange actions and amber operational measurements
- Monospace reserved for codes, measurements, statuses, and financial data
- Dense, scanable layouts that preserve strong hierarchy
- Flat tonal separation, with restrained lifting only for prominent panels

## Colors

The palette combines warm neutral operations surfaces with charcoal navigation, burnt-orange actions, and amber highlights.

### Primary
- **Dispatch Orange** (`#e85d3f`): Primary calls to action and active navigation; it is the strongest recurring interactive accent.
- **Warm Amber** (`#f4d06f`): Highlights, metrics, focus cues, and key operational warnings.

### Neutral
- **Warm Workspace** (`#f6f4f1`): Main application background and quiet panel surfaces.
- **Charcoal Ink** (`#24211f`): Headlines, navigation chrome, dark panels, and primary foreground.
- **Deep Terminal** (`#181614`): Layered media panels and the deepest dark surfaces.

### State
- **Settled Green** (`#059669`): Successful, settled, complete, and healthy financial states.
- **Transit Sky** (`#0284c7`): Active in-transit state.
- **Warning Amber** (`#d97706`): Pending gates, incomplete KYC, and caution.
- **Risk Rose** (`#e11d48`): Negative margins and failed or rejected states.

**The State Color Rule.** State colors communicate meaning in badges and compact indicators; they should not be used as broad decorative fills.

## Typography

**Display / Body Font:** Plus Jakarta Sans, with system sans-serif fallbacks.

**Label-Mono Font:** JetBrains Mono, used for LR numbers, GSTIN/PAN values, measurements, financial values, badges, and operational labels.

### Hierarchy
- **Display** (Plus Jakarta Sans, 3rem at desktop, 1.875rem at mobile, 800 weight): Landing page and major outcome statements only.
- **Headline** (Plus Jakarta Sans, 1.25rem, 800 weight): Section titles and operational panel headers.
- **Title** (Plus Jakarta Sans, 1rem, 800 weight): Cards, data groups, and repeated workflow labels.
- **Body** (Plus Jakarta Sans, 0.875rem, 400 weight, 1.625 line-height): Descriptions and operational copy.
- **Label** (Plus Jakarta Sans, 0.75rem, 700 weight): Form labels and interface controls.
- **Label-Mono** (JetBrains Mono, 0.625rem, 700 weight): Codes, statuses, measurements, and compact metadata.

**The Tabular Measurement Rule.** Apply tabular numerals to all numeric and financial interfaces.

## Layout

Use a warm, full-width workspace with 16px to 24px page padding on mobile and 24px to 32px on desktop. Public pages use content containers up to 1280px; operational partner and client areas use tighter or role-specific maximum widths.

Dense workflows should preserve a clear reading sequence: navigation, summary, primary form or list, then supporting data. The admin portal uses a left sidebar that becomes horizontal on smaller screens. The partner portal uses header navigation on larger screens and a fixed four-column bottom navigation on mobile.

Responsive breakpoints follow Tailwind conventions, including 640px, 768px, 1024px, and 1280px.

**The Hierarchy Rule.** Put the action-relevant data before explanatory copy and keep supporting details visually quieter.

## Elevation & Depth

The primary depth strategy is tonal layering rather than large ambient shadows. Charcoal panels sit on warm neutral backgrounds, with borders used for containment and separation. One soft shadow is appropriate for a prominent media or quote panel; status shadows remain small and local.

No-shadow and single-border treatment is preferred for tables and operational cards. Borders should be stone-toned and rarely stronger than the content they contain.

## Shapes

Use modest corner radii. Compact controls use 6px to 8px radii, cards use 12px to 16px radii, and the largest marketing media panels may use 24px corners. Status indicators use fully rounded pills.

Most components use one full border, flat fills, and minimal clipping. Avoid one-sided decorative borders, hard offset shadows, glass decoration, and circular/geometric ornaments.

## Components

### Buttons
Primary actions use Dispatch Orange with white text and 12px by 20px padding. Amber calls actions to the freight or truck-owner context. Dark and outlined buttons appear when they need to sit against charcoal surfaces. Hover states darken the orange rather than add decorative effects.

### Status Badges
Use compact pill-shaped badges with a subtle border and JetBrains Mono labels. Keep icons limited to meaningful status changes such as settled, shielded, or in transit.

### Cards and Panels
Cards are operational containers, not repeated decoration. Use full borders and warm fills, or use charcoal panels for dark control surfaces. Avoid nested card grids where a single bordered section or table would scan better.

### Navigation
The admin sidebar, client header, partner header, and public navigation all use clear active states. Active items use Dispatch Orange; the amber highlight identifies the active icon or important role context.

### Forms
Forms use stone borders, 12px radii for prominent controls, clear labels, and dark form surfaces when the surrounding panel is charcoal. Preserve native browser behavior and provide visible focus states.

### Signatures
The 10-point KYC checklist, LR trip status, margin badges, and three-stage POD capture are signature operational components. Their visual priority should be completeness, timestamp, and action state rather than decorative presentation.

## Do's and Don'ts

### Do:
- **Do** use warm stone surfaces behind charcoal and orange operational chrome.
- **Do** reserve amber for actionable highlights, measurements, and operational emphasis.
- **Do** use JetBrains Mono for identifiers and tabular financial data.
- **Do** use compact borders and tonal separation for dense workflows.
- **Do** retain a strong 12px, 16px, 24px, and 32px spacing rhythm.

### Don't:
- **Don't** use gradients, glass, or decorative blur in the operational interface.
- **Don't** turn every section into a same-size card grid.
- **Don't** use monochrome greys as a substitute for semantic state colors.
- **Don't** use oversized monochrome web icons or decorative section numbers.
- **Don't** replace real freight, KYC, POD, or financial copy with generic SaaS marketing language.
